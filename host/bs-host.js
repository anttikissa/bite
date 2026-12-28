// bs-host.js — minimal standard-API micro-host for Bloodstream WASM modules.
// Zero dependencies, zero experimental APIs (no JSPI): uses WebAssembly.instantiateStreaming,
// ReadableStream, AbortController, <template>, EventSource, and a 15-opcode binary DOM flush.
const MAGIC = 0x504f5342; // "BSOP"
const TD = new TextDecoder("utf-8", { ignoreBOM: true });
const TE = new TextEncoder();

export async function mountModule(url, rootEl, opts = {}) {
  const preloadMap = opts.preload || new Map();
  const state = {
    url,
    root: rootEl,
    ex: null,
    handle: 0n,
    outPtr: 0,
    outCap: 0,
    tpls: [],
    nodes: [rootEl],
    evMap: new WeakMap(),
    aborts: new Map(),
    children: new Map(),
    destroyed: false,
    version: 0,
    bootMs: 0,
  };

  function ensureOut(need) {
    if (need <= state.outCap && state.outPtr) return;
    if (state.outPtr) state.ex.blood_free(state.outPtr, state.outCap);
    state.outCap = Math.max(4096, need);
    state.outPtr = state.ex.blood_alloc(state.outCap, 16) >>> 0;
  }

  function withIn(bytes, fn) {
    const n = bytes.length;
    const p = n ? (state.ex.blood_alloc(n, 16) >>> 0) : 0;
    if (n) new Uint8Array(state.ex.memory.buffer, p, n).set(bytes);
    try { return fn(p, n); } finally { if (p) state.ex.blood_free(p, n); }
  }

  function runBatch(call) {
    ensureOut(4096);
    let n = call(state.outPtr, state.outCap) >>> 0;
    if (!n) return;
    if (n > state.outCap) {
      ensureOut(n);
      n = state.ex.bs_flush(state.handle, state.outPtr, state.outCap) >>> 0;
    }
    if (n) applyOps(new Uint8Array(state.ex.memory.buffer, state.outPtr, n));
  }

  function startStream(reqId, reqUrl) {
    const ac = new AbortController();
    state.aborts.set(reqId, ac);
    const feed = (text, done, isErr) => {
      if (state.destroyed || state.aborts.get(reqId) !== ac) return;
      if (done || isErr) state.aborts.delete(reqId);
      const bytes = text ? TE.encode(text) : new Uint8Array(0);
      runBatch((op, oc) => withIn(bytes, (ip, il) =>
        state.ex.bs_async(state.handle, reqId, ip, il, done ? 1 : 0, isErr ? 1 : 0, op, oc)
      ));
    };

    // Consume zero-waterfall preloaded stream if already started in parallel with WASM compile!
    const pre = preloadMap.get(reqUrl);
    if (pre) {
      preloadMap.delete(reqUrl);
      pre.attach(feed, ac.signal);
      return;
    }

    (async () => {
      try {
        const res = await fetch(reqUrl, { signal: ac.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        const dec = new TextDecoder("utf-8", { ignoreBOM: true });
        for (;;) {
          const { value, done } = await reader.read();
          if (done) {
            const tail = dec.decode();
            feed(tail, true, false);
            break;
          }
          feed(dec.decode(value, { stream: true }), false, false);
        }
      } catch (e) {
        if (!ac.signal.aborted) feed(String(e.message || e), true, true);
      }
    })();
  }

  function applyOps(bytes) {
    if (bytes.byteLength < 12) return;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0, true) !== MAGIC) throw new Error("bs-host: bad BSOP magic");
    const opsLen = dv.getUint32(4, true);
    const strLen = dv.getUint32(8, true);
    const opsEnd = 12 + opsLen;
    const allStr = strLen ? TD.decode(bytes.subarray(opsEnd, opsEnd + strLen)) : "";
    let p = 12;
    const u = () => {
      let v = 0, s = 0, b;
      do { b = bytes[p++]; v |= (b & 127) << s; s += 7; } while (b & 128);
      return v >>> 0;
    };
    const str = () => { const o = u(), l = u(); return l ? allStr.slice(o, o + l) : ""; };
    const nodes = state.nodes;

    while (p < opsEnd) {
      switch (bytes[p++]) {
        case 1: { // DEF_TPL
          const tid = u(), html = str();
          const t = document.createElement("template");
          t.innerHTML = html;
          state.tpls[tid] = t;
          break;
        }
        case 2: { // MOUNT_TPL
          const pid = u(), tid = u(), base = u(), cnt = u();
          const frag = state.tpls[tid].content.cloneNode(true);
          const first = frag.firstElementChild;
          if (first && first.hasAttribute("data-bs")) {
            nodes[base + (first.getAttribute("data-bs") | 0)] = first;
          }
          const slots = frag.querySelectorAll("[data-bs]");
          for (let i = 0; i < slots.length; i++) {
            const el = slots[i];
            nodes[base + (el.getAttribute("data-bs") | 0)] = el;
          }
          nodes[pid].appendChild(frag);
          break;
        }
        case 3: { const n = nodes[u()], t = str(); if (n) n.textContent = t; break; }
        case 4: { const n = nodes[u()], k = str(), v = str(); if (n) n.setAttribute(k, v); break; }
        case 5: { const n = nodes[u()], k = str(), v = str(); if (n) n[k] = k === "checked" ? v === "1" : v; break; }
        case 6: { const n = nodes[u()], c = str(), on = bytes[p++]; if (n) n.classList.toggle(c, !!on); break; }
        case 7: { const n = nodes[u()], h = bytes[p++]; if (n) n.hidden = !!h; break; }
        case 8: { const id = u(), n = nodes[id]; if (n) { n.remove(); nodes[id] = null; } break; }
        case 9: { const n = nodes[u()]; if (n) n.textContent = ""; break; }
        case 10: { // O(1) SWAP
          const a = nodes[u()], b = nodes[u()];
          if (a && b && a.parentNode === b.parentNode) {
            const par = a.parentNode, nextA = a.nextSibling;
            if (nextA === b) par.insertBefore(b, a);
            else { par.insertBefore(a, b); par.insertBefore(b, nextA); }
          }
          break;
        }
        case 11: { // LISTEN
          const n = nodes[u()], ev = bytes[p++], hid = u(), arg = u();
          if (n) {
            let m = state.evMap.get(n);
            if (!m) { m = {}; state.evMap.set(n, m); }
            m[ev] = [hid, arg];
          }
          break;
        }
        case 12: { const rid = u(), u2 = str(); startStream(rid, u2); break; }
        case 13: { const rid = u(), ac = state.aborts.get(rid); if (ac) { state.aborts.delete(rid); ac.abort(); } break; }
        case 14: {
          const rid = u(), ms = u();
          setTimeout(() => { if (!state.destroyed) runBatch((op, oc) => state.ex.bs_async(state.handle, rid, 0, 0, 1, 0, op, oc)); }, ms);
          break;
        }
        case 15: { // LOAD_MODULE (on-demand instantiateStreaming!)
          const sid = u(), modUrl = str(), slot = nodes[sid];
          if (slot) {
            mountModule(modUrl, slot).then(child => state.children.set(modUrl, child));
          }
          break;
        }
      }
    }
  }

  function onDelegated(evKind, ev) {
    let cur = ev.target;
    while (cur && cur !== rootEl.parentNode) {
      const m = state.evMap.get(cur);
      if (m && m[evKind]) {
        if (evKind === 3) ev.preventDefault();
        const [hid, arg] = m[evKind];
        let val = "";
        if (evKind === 2 && cur.value !== undefined) val = cur.value;
        else if (evKind === 4) val = cur.type === "checkbox" ? (cur.checked ? "1" : "0") : (cur.value ?? "");
        const payload = val ? TE.encode(val) : new Uint8Array(0);
        const t0 = opts.onTiming ? performance.now() : 0;
        runBatch((op, oc) => withIn(payload, (ip, il) =>
          state.ex.bs_event(state.handle, hid, arg, ip, il, op, oc)
        ));
        if (opts.onTiming) {
          const syncMs = performance.now() - t0;
          requestAnimationFrame(() => opts.onTiming({ handler: hid, arg, syncMs, paintMs: performance.now() - t0 }));
        }
        return;
      }
      cur = cur.parentNode;
    }
  }

  const onClick = (e) => onDelegated(1, e);
  const onInput = (e) => onDelegated(2, e);
  const onSubmit = (e) => onDelegated(3, e);
  const onChange = (e) => onDelegated(4, e);
  rootEl.addEventListener("click", onClick);
  rootEl.addEventListener("input", onInput);
  rootEl.addEventListener("submit", onSubmit);
  rootEl.addEventListener("change", onChange);

  async function boot(wasmUrl, savedState = null) {
    const t0 = performance.now();
    const { instance } = await WebAssembly.instantiateStreaming(fetch(wasmUrl));
    const ex = instance.exports;
    if (typeof ex.__wasm_call_ctors === "function") ex.__wasm_call_ctors();
    state.ex = ex;
    state.outPtr = 0;
    state.outCap = 0;
    state.nodes = [rootEl];
    state.tpls = [];
    rootEl.textContent = "";
    state.handle = ex.bs_open();
    runBatch((op, oc) => ex.bs_init(state.handle, op, oc));
    if (savedState && savedState.length) {
      runBatch((op, oc) => withIn(savedState, (ip, il) => ex.bs_import_state(state.handle, ip, il, op, oc)));
    }
    state.bootMs = performance.now() - t0;
    state.version++;
  }

  await boot(url);

  return {
    state,
    exportState() {
      ensureOut(4096);
      let n = state.ex.bs_export_state(state.handle, state.outPtr, state.outCap) >>> 0;
      if (n > state.outCap) {
        ensureOut(n);
        n = state.ex.bs_export_state(state.handle, state.outPtr, state.outCap) >>> 0;
      }
      return new Uint8Array(state.ex.memory.buffer, state.outPtr, n).slice();
    },
    async hotReload(nextUrl) {
      const saved = this.exportState();
      for (const ac of state.aborts.values()) ac.abort();
      state.aborts.clear();
      state.ex.bs_close(state.handle);
      if (state.outPtr) state.ex.blood_free(state.outPtr, state.outCap);
      await boot(nextUrl, saved);
    },
    destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      for (const ac of state.aborts.values()) ac.abort();
      state.aborts.clear();
      for (const c of state.children.values()) c.destroy();
      state.children.clear();
      rootEl.removeEventListener("click", onClick);
      rootEl.removeEventListener("input", onInput);
      rootEl.removeEventListener("submit", onSubmit);
      rootEl.removeEventListener("change", onChange);
      if (state.ex && state.handle) state.ex.bs_close(state.handle);
      if (state.outPtr) state.ex.blood_free(state.outPtr, state.outCap);
      rootEl.textContent = "";
    },
  };
}

// Zero-waterfall parallel data preloader: starts streaming HTTP body BEFORE WASM finishes compiling.
export function preloadStream(url) {
  const queue = [];
  let consumer = null;
  let finished = false;
  let errMsg = null;
  const ac = new AbortController();

  (async () => {
    try {
      const res = await fetch(url, { signal: ac.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder("utf-8", { ignoreBOM: true });
      for (;;) {
        const { value, done } = await reader.read();
        if (done) {
          const tail = dec.decode();
          if (consumer) consumer(tail, true, false);
          else { if (tail) queue.push(tail); finished = true; }
          break;
        }
        const chunk = dec.decode(value, { stream: true });
        if (consumer) consumer(chunk, false, false);
        else queue.push(chunk);
      }
    } catch (e) {
      if (!ac.signal.aborted) {
        errMsg = String(e.message || e);
        if (consumer) consumer(errMsg, true, true);
      }
    }
  })();

  return {
    attach(feed, signal) {
      if (signal) signal.addEventListener("abort", () => ac.abort(), { once: true });
      consumer = feed;
      for (const c of queue) feed(c, false, false);
      queue.length = 0;
      if (errMsg) feed(errMsg, true, true);
      else if (finished) feed("", true, false);
    },
  };
}

export function connectHmr(onReload) {
  const es = new EventSource("/__hmr");
  es.onmessage = (ev) => {
    const info = JSON.parse(ev.data);
    onReload(info);
  };
  return es;
}
