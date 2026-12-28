// bs-host.js — minimal standard-API micro-host for Bloodstream WASM modules.
// Zero dependencies, zero experimental APIs (no JSPI): uses WebAssembly.instantiateStreaming,
// ReadableStream, AbortController, <template>, EventSource, and a compact binary DOM flush.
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
    scrollMap: new WeakMap(),
    aborts: new Map(),
    sseMap: new Map(),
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

  function emitEvent(hid, arg, payloadStr) {
    if (state.destroyed || !state.ex || !state.handle) return;
    const payload = payloadStr ? TE.encode(payloadStr) : new Uint8Array(0);
    const t0 = opts.onTiming ? performance.now() : 0;
    runBatch((op, oc) => withIn(payload, (ip, il) =>
      state.ex.bs_event(state.handle, hid, arg, ip, il, op, oc)
    ));
    if (opts.onTiming && hid !== 0) {
      const syncMs = performance.now() - t0;
      requestAnimationFrame(() => opts.onTiming({ handler: hid, arg, syncMs, paintMs: performance.now() - t0 }));
    }
  }

  function startStream(reqId, reqUrl, postBody = null) {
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

    if (postBody === null) {
      const pre = preloadMap.get(reqUrl);
      if (pre) {
        preloadMap.delete(reqUrl);
        pre.attach(feed, ac.signal);
        return;
      }
    }

    (async () => {
      try {
        const init = postBody === null
          ? { signal: ac.signal }
          : { method: "POST", headers: { "Content-Type": "text/plain; charset=utf-8" }, body: postBody, signal: ac.signal };
        const res = await fetch(reqUrl, init);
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

  function startSse(reqId, sseUrl) {
    const prev = state.sseMap.get(reqId);
    if (prev) prev.close();
    const es = new EventSource(sseUrl);
    state.sseMap.set(reqId, es);
    es.onmessage = (ev) => {
      if (state.destroyed || state.sseMap.get(reqId) !== es) return;
      const bytes = TE.encode(ev.data + "\n");
      runBatch((op, oc) => withIn(bytes, (ip, il) =>
        state.ex.bs_async(state.handle, reqId, ip, il, 0, 0, op, oc)
      ));
    };
  }

  function getScrollState(el) {
    let ss = state.scrollMap.get(el);
    if (!ss) {
      ss = { following: true, prog: 0, raf: 0, anchorEl: null, anchorTop: 0, hid: 0, arg: 0, bound: false };
      state.scrollMap.set(el, ss);
    }
    return ss;
  }

  function setScrollTopProg(el, ss, y) {
    ss.prog++;
    el.scrollTop = y;
    requestAnimationFrame(() => { if (ss.prog > 0) ss.prog--; });
  }

  function jumpToBottom(el, ss) {
    ss.following = true;
    const isTouch = "ontouchstart" in window;
    if (isTouch && el.scrollHeight - el.clientHeight - el.scrollTop > 100) {
      el.style.overflowY = "hidden";
      setScrollTopProg(el, ss, el.scrollHeight);
      requestAnimationFrame(() => { el.style.overflowY = ""; });
      return;
    }
    setScrollTopProg(el, ss, el.scrollHeight);
  }

  function findViewportAnchor(scroller) {
    const top = scroller.getBoundingClientRect().top;
    const body = scroller.firstElementChild || scroller;
    const kids = body.children;
    for (let i = 0; i < kids.length; i++) {
      const r = kids[i].getBoundingClientRect();
      if (r.height > 0 && r.bottom > top) return kids[i];
    }
    return kids[0] || null;
  }

  function bindScroll(el, hid, arg) {
    const ss = getScrollState(el);
    ss.hid = hid;
    ss.arg = arg;
    if (ss.bound) return;
    ss.bound = true;
    const onScroll = () => {
      if (state.destroyed) return;
      if (ss.prog > 0) return;
      const dist = el.scrollHeight - el.clientHeight - el.scrollTop;
      ss.following = dist <= 40;
      if (!ss.raf) {
        ss.raf = requestAnimationFrame(() => {
          ss.raf = 0;
          if (state.destroyed) return;
          const st = Math.round(el.scrollTop);
          const sh = Math.round(el.scrollHeight);
          const ch = Math.round(el.clientHeight);
          const fol = ss.following ? 1 : 0;
          emitEvent(ss.hid, ss.arg, `${st}|${sh}|${ch}|${fol}`);
        });
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(() => {
        if (!state.destroyed && ss.following) setScrollTopProg(el, ss, el.scrollHeight);
      });
      ro.observe(el);
      ss.ro = ro;
    }
  }

  function cloneTemplate(tid, base) {
    const frag = state.tpls[tid].content.cloneNode(true);
    const nodes = state.nodes;
    const first = frag.firstElementChild;
    if (first && first.hasAttribute("data-bs")) {
      nodes[base + (first.getAttribute("data-bs") | 0)] = first;
    }
    const slots = frag.querySelectorAll("[data-bs]");
    for (let i = 0; i < slots.length; i++) {
      const el = slots[i];
      nodes[base + (el.getAttribute("data-bs") | 0)] = el;
    }
    return frag;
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
          const pid = u(), tid = u(), base = u(), _cnt = u();
          const frag = cloneTemplate(tid, base);
          if (nodes[pid]) nodes[pid].appendChild(frag);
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
            if (ev === 5) {
              bindScroll(n, hid, arg);
            } else {
              let m = state.evMap.get(n);
              if (!m) { m = {}; state.evMap.set(n, m); }
              m[ev] = [hid, arg];
            }
          }
          break;
        }
        case 12: { const rid = u(), u2 = str(); startStream(rid, u2, null); break; }
        case 13: {
          const rid = u();
          const ac = state.aborts.get(rid);
          if (ac) { state.aborts.delete(rid); ac.abort(); }
          const es = state.sseMap.get(rid);
          if (es) { state.sseMap.delete(rid); es.close(); }
          break;
        }
        case 14: {
          const rid = u(), ms = u();
          setTimeout(() => { if (!state.destroyed) runBatch((op, oc) => state.ex.bs_async(state.handle, rid, 0, 0, 1, 0, op, oc)); }, ms);
          break;
        }
        case 15: { // LOAD_MODULE
          const sid = u(), modUrl = str(), slot = nodes[sid];
          if (slot) {
            mountModule(modUrl, slot).then(child => state.children.set(modUrl, child));
          }
          break;
        }
        case 16: { // MOUNT_BEFORE
          const pid = u(), bid = u(), tid = u(), base = u(), _cnt = u();
          const frag = cloneTemplate(tid, base);
          const par = nodes[pid], ref = bid ? nodes[bid] : null;
          if (par) {
            if (ref && ref.parentNode === par) par.insertBefore(frag, ref);
            else par.appendChild(frag);
          }
          break;
        }
        case 17: { // SCROLL_CTRL
          const sid = u(), mode = bytes[p++], aid = u();
          const el = nodes[sid];
          if (el) {
            const ss = getScrollState(el);
            if (mode === 1) { // SCROLL_BOTTOM (immediate, frame 1)
              jumpToBottom(el, ss);
            } else if (mode === 2) { // SCROLL_FOLLOW_BOTTOM (only if following)
              if (ss.following) setScrollTopProg(el, ss, el.scrollHeight);
            } else if (mode === 3) { // SCROLL_ANCHOR_SAVE
              const an = aid ? nodes[aid] : findViewportAnchor(el);
              ss.anchorEl = an && an.isConnected ? an : null;
              ss.anchorTop = ss.anchorEl ? ss.anchorEl.getBoundingClientRect().top : 0;
            } else if (mode === 4) { // SCROLL_ANCHOR_RESTORE
              const an = (aid ? nodes[aid] : null) || ss.anchorEl;
              if (an && an.isConnected) {
                const delta = an.getBoundingClientRect().top - ss.anchorTop;
                if (Math.abs(delta) > 0.25) {
                  setScrollTopProg(el, ss, el.scrollTop + delta);
                }
              }
              ss.anchorEl = null;
            } else if (mode === 5) { // SCROLL_UNFOLLOW
              ss.following = false;
            }
          }
          break;
        }
        case 18: { // POST_STREAM
          const rid = u(), u2 = str(), body = str();
          startStream(rid, u2, body);
          break;
        }
        case 19: { // FOCUS
          const n = nodes[u()];
          if (n && typeof n.focus === "function") n.focus();
          break;
        }
        case 20: { // SSE_OPEN
          const rid = u(), u2 = str();
          startSse(rid, u2);
          break;
        }
        case 21: { // SET_QUERY (preserves ?ex=...)
          const qs = str();
          if (typeof history !== "undefined") {
            const cur = new URL(location.href);
            const ex = cur.searchParams.get("ex");
            const next = new URLSearchParams(qs);
            if (ex && !next.has("ex")) next.set("ex", ex);
            cur.search = next.toString() ? "?" + next.toString() : "";
            history.replaceState(history.state, "", cur);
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
        emitEvent(hid, arg, val);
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
    } else if (typeof location !== "undefined" && location.search) {
      emitEvent(0, 0, location.search.slice(1));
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
      for (const es of state.sseMap.values()) es.close();
      state.sseMap.clear();
      state.ex.bs_close(state.handle);
      if (state.outPtr) state.ex.blood_free(state.outPtr, state.outCap);
      await boot(nextUrl, saved);
    },
    destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      for (const ac of state.aborts.values()) ac.abort();
      state.aborts.clear();
      for (const es of state.sseMap.values()) es.close();
      state.sseMap.clear();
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
