// host/bite.js — thin generic micro-host for Bite freestanding WASM modules.
// Zero dependencies, zero app-specific JS, zero experimental APIs.
const MAGIC = 0x504f5442; // "BTOP"
const FLAG_PREVENT_DEFAULT = 1;
const FLAG_STOP_PROPAGATION = 2;
const FLAG_NEED_QUERY = 4;
const MAX_QUERY_ROUNDS = 2;

const EV_NONE = 0;
const EV_INPUT = 1;
const EV_COMPOSITION_END = 2;
const EV_CHANGE = 3;
const EV_KEY = 4;
const EV_POINTER = 5;
const EV_SCROLL = 7;

const ASYNC_DATA = 1;
const ASYNC_DONE = 2;
const ASYNC_ERROR = 3;
const ASYNC_TIMER = 4;

const EMPTY_BYTES = new Uint8Array(0);

const RAW_TAGS = new Set(["textarea", "title", "style", "script"]);
const TD = new TextDecoder("utf-8", { ignoreBOM: true });
const TE = new TextEncoder();

// Pre-HTML-parser directive extractor: preserves attribute case, avoids <textarea> comment traps,
// builds a compiled walk-path table once per TemplateId (zero runtime querySelectorAll).
function compileTemplate(rawHtml) {
  const parts = rawHtml.split("\x01");
  const holeCount = parts.length - 1;
  const slots = new Array(holeCount);
  let out = "";
  let inTag = false;
  let tagQuote = "";
  let rawTextTag = "";
  let elemCount = 0;
  let curElemIdx = -1;
  let tagStartOut = -1;
  let curTagName = "";
  let tagIsClose = false;

  const ensureElemMarker = () => {
    if (curElemIdx >= 0) return curElemIdx;
    curElemIdx = elemCount++;
    const mark = ` data-bt-m="${curElemIdx}"`;
    const insertAt = tagStartOut + 1 + curTagName.length;
    out = out.slice(0, insertAt) + mark + out.slice(insertAt);
    return curElemIdx;
  };

  for (let p = 0; p < parts.length; p++) {
    const chunk = parts[p];
    // Scan static chunk to track HTML tag and raw-text element state.
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      if (rawTextTag) {
        out += ch;
        if (ch === ">") {
          const tail = out.slice(-rawTextTag.length - 3).toLowerCase();
          if (tail === `</${rawTextTag}>`) rawTextTag = "";
        }
        continue;
      }
      if (!inTag) {
        if (ch === "<" && i + 1 < chunk.length) {
          const next = chunk[i + 1];
          if ((next >= "a" && next <= "z") || (next >= "A" && next <= "Z") || next === "/") {
            inTag = true;
            tagQuote = "";
            curElemIdx = -1;
            tagStartOut = out.length;
            tagIsClose = next === "/";
            let j = i + (tagIsClose ? 2 : 1);
            while (j < chunk.length && /[A-Za-z0-9:-]/.test(chunk[j])) j++;
            curTagName = chunk.slice(i + (tagIsClose ? 2 : 1), j);
          }
        }
        out += ch;
      } else {
        if (tagQuote) {
          if (ch === tagQuote) tagQuote = "";
        } else if (ch === '"' || ch === "'") {
          tagQuote = ch;
        } else if (ch === ">") {
          inTag = false;
          const lower = curTagName.toLowerCase();
          const selfClose = out.endsWith("/");
          if (!tagIsClose && !selfClose && RAW_TAGS.has(lower)) {
            rawTextTag = lower;
          }
          curElemIdx = -1;
        }
        out += ch;
      }
    }

    if (p >= holeCount) break;

    // Classify hole `p` at the boundary between parts[p] and parts[p + 1].
    if (rawTextTag) {
      // Raw-text element (<textarea>, <title>): never emit an HTML comment; reuse existing marker if present.
      const idx = out.lastIndexOf("<" + rawTextTag);
      let eIdx = -1;
      if (idx >= 0) {
        const closeTag = out.indexOf(">", idx);
        const tagSlice = closeTag >= 0 ? out.slice(idx, closeTag) : out.slice(idx);
        const existing = /data-bt-m="(\d+)"/.exec(tagSlice);
        if (existing) {
          eIdx = existing[1] | 0;
        } else {
          eIdx = elemCount++;
          const nameEnd = idx + 1 + rawTextTag.length;
          out = out.slice(0, nameEnd) + ` data-bt-m="${eIdx}"` + out.slice(nameEnd);
        }
      }
      slots[p] = { kind: "rawtext", elem: eIdx, name: "" };
      continue;
    }

    if (!inTag) {
      slots[p] = { kind: "node", elem: -1, name: "" };
      out += `<!--bt:${p}-->`;
      continue;
    }

    // Inside an opening tag: check if preceded by `attrName=` (optionally quoted).
    const m = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(["']?)$/.exec(out);
    if (m) {
      const fullName = m[1];
      const q = m[2];
      // Strip `attrName=` + optional opening quote from `out`, and matching closing quote from next chunk.
      out = out.slice(0, out.length - m[0].length);
      if (q && parts[p + 1].startsWith(q)) {
        parts[p + 1] = parts[p + 1].slice(1);
        tagQuote = "";
      }
      const eIdx = ensureElemMarker();
      if (fullName.startsWith("on:")) {
        slots[p] = { kind: "ev", elem: eIdx, name: fullName.slice(3).toLowerCase() };
      } else if (fullName.startsWith("prop:")) {
        slots[p] = { kind: "prop", elem: eIdx, name: fullName.slice(5) };
      } else if (fullName.startsWith("class:")) {
        slots[p] = { kind: "cls", elem: eIdx, name: fullName.slice(6) };
      } else if (fullName.startsWith("style:")) {
        slots[p] = { kind: "style", elem: eIdx, name: fullName.slice(6) };
      } else {
        slots[p] = { kind: "attr", elem: eIdx, name: fullName };
      }
    } else {
      if (tagQuote) {
        throw new Error(`bite: partial interpolation inside quoted attribute — write attr=\${"..."} instead`);
      }
      // Bare element hole: `<textarea ${ref} ${beh}>`.
      const eIdx = ensureElemMarker();
      slots[p] = { kind: "el", elem: eIdx, name: "" };
    }
  }

  const tpl = document.createElement("template");
  tpl.innerHTML = out;

  // Compile integer walk paths once per TemplateId and strip temporary data-bt-m attributes.
  const elemPaths = new Array(elemCount);
  const nodePaths = new Array(holeCount);
  const path = [];
  const walk = (node) => {
    const kids = node.childNodes;
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      path.push(i);
      if (c.nodeType === 1) {
        const m = c.getAttribute("data-bt-m");
        if (m !== null) {
          elemPaths[m | 0] = path.slice();
          c.removeAttribute("data-bt-m");
        }
        if (c.childNodes.length) walk(c);
      } else if (c.nodeType === 8 && c.data.startsWith("bt:")) {
        nodePaths[c.data.slice(3) | 0] = path.slice();
      }
      path.pop();
    }
  };
  walk(tpl.content);

  const slotPaths = new Array(holeCount);
  for (let i = 0; i < holeCount; i++) {
    const s = slots[i];
    slotPaths[i] = s.kind === "node" ? nodePaths[i] : elemPaths[s.elem];
  }
  return { tpl, slots, slotPaths };
}

function walkPath(root, path) {
  let cur = root;
  for (let i = 0; i < path.length; i++) cur = cur.childNodes[path[i]];
  return cur;
}

// Compute exact viewport caret rect inside a <textarea>/<input> via a mirrored offscreen element.
function measureCaretRect(el) {
  const rect = el.getBoundingClientRect();
  if (el.tagName !== "TEXTAREA" && el.tagName !== "INPUT") {
    return [rect.left, rect.top, 2, Math.max(16, rect.height)];
  }
  const pos = el.selectionEnd ?? el.selectionStart ?? 0;
  const cs = getComputedStyle(el);
  const div = document.createElement("div");
  const props = [
    "boxSizing", "width", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
    "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
    "fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight",
    "textTransform", "textIndent", "tabSize", "whiteSpace", "wordWrap", "overflowWrap",
  ];
  div.style.position = "fixed";
  div.style.left = "-9999px";
  div.style.top = "0";
  div.style.visibility = "hidden";
  div.style.pointerEvents = "none";
  for (const k of props) div.style[k] = cs[k];
  div.style.whiteSpace = el.tagName === "INPUT" ? "pre" : "pre-wrap";
  div.style.overflow = "hidden";
  div.textContent = el.value.slice(0, pos);
  const span = document.createElement("span");
  span.textContent = el.value.slice(pos, pos + 1) || "\u200b";
  div.appendChild(span);
  document.body.appendChild(div);
  const dr = div.getBoundingClientRect();
  const sr = span.getBoundingClientRect();
  const x = rect.left + (sr.left - dr.left) - el.scrollLeft;
  const y = rect.top + (sr.top - dr.top) - el.scrollTop;
  const w = Math.max(2, sr.width);
  const h = Math.max(16, sr.height || parseFloat(cs.lineHeight) || 20);
  div.remove();
  return [x, y, w, h];
}

// Move DOM nodes preserving browser state: moveBefore when available, Safari fallback restoring focus/selection/scroll.
function moveNodesPreservingState(nodes, par, ref) {
  const active = document.activeElement;
  let saveFocus = null;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (active && (active === n || (n.contains && n.contains(active)))) {
      saveFocus = {
        el: active,
        s: typeof active.selectionStart === "number" ? active.selectionStart : null,
        e: typeof active.selectionEnd === "number" ? active.selectionEnd : null,
        d: active.selectionDirection || "none",
      };
      break;
    }
  }
  const useMoveBefore = typeof par.moveBefore === "function";
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (useMoveBefore) {
      try {
        par.moveBefore(n, ref);
        continue;
      } catch {}
    }
    par.insertBefore(n, ref);
  }
  if (saveFocus && document.activeElement !== saveFocus.el && typeof saveFocus.el.focus === "function") {
    saveFocus.el.focus({ preventScroll: true });
    if (saveFocus.s !== null && typeof saveFocus.el.setSelectionRange === "function") {
      try { saveFocus.el.setSelectionRange(saveFocus.s, saveFocus.e, saveFocus.d); } catch {}
    }
  }
}

export async function mountModule(url, rootEl, opts = {}) {
  let lastUrl = location.pathname + location.search + location.hash;

  const state = {
    url,
    root: rootEl,
    ex: null,
    handle: 0n,
    outPtr: 0,
    outCap: 0,
    tpls: [],
    insts: [null], // inst 0 is rootEl
    refs: new Map(),
    evMap: new WeakMap(), // Element -> Map<evName, { instId, slot, owner, gen }>
    aborts: new Map(),
    sources: new Map(),
    timers: new Map(),
    scrollPending: new Set(),
    scrollRaf: 0,
    lastSel: new WeakMap(),
    lastGoodSnap: null,
    destroyed: false,
    reloading: false,
    crashed: false,
    version: 0,
    bootMs: 0,
    noticeEl: null,
  };

  function showNotice(msg, isError = false) {
    if (opts.onNotice) { opts.onNotice(msg, isError); return; }
    if (!state.noticeEl) {
      const el = document.createElement("div");
      el.className = "BiteNotice";
      el.setAttribute("role", "status");
      Object.assign(el.style, {
        position: "fixed", right: "14px", bottom: "14px", zIndex: "9999",
        maxWidth: "420px", padding: "10px 14px", borderRadius: "10px",
        background: isError ? "#321820" : "#151a25",
        color: isError ? "#fda4af" : "#eef2fa",
        border: `1px solid ${isError ? "#692e3f" : "#4d6491"}`,
        font: "13px/1.45 system-ui, sans-serif", boxShadow: "0 10px 28px rgb(0 0 0 / 0.45)",
      });
      document.body.appendChild(el);
      state.noticeEl = el;
    }
    state.noticeEl.textContent = msg;
    state.noticeEl.hidden = false;
    clearTimeout(state.noticeEl.__t);
    state.noticeEl.__t = setTimeout(() => { if (state.noticeEl) state.noticeEl.hidden = true; }, 4500);
  }

  function showCrashBanner(err) {
    state.crashed = true;
    const msg = String(err && (err.stack || err.message) || err);
    if (opts.onCrash) opts.onCrash(msg);
    const wrap = document.createElement("section");
    wrap.className = "BiteCrash";
    wrap.setAttribute("role", "alert");
    Object.assign(wrap.style, {
      maxWidth: "640px", margin: "24px auto", padding: "18px", borderRadius: "12px",
      background: "#321820", color: "#fda4af", border: "1px solid #692e3f",
      font: "14px/1.5 system-ui, sans-serif",
    });
    const h = document.createElement("h2");
    h.textContent = "WASM module trapped";
    h.style.margin = "0 0 8px";
    const pre = document.createElement("pre");
    pre.textContent = msg;
    pre.style.cssText = "margin:0 0 12px;padding:10px;border-radius:8px;background:#1a0d12;color:#ffd4dc;overflow:auto;font:12.5px/1.45 ui-monospace,monospace;";
    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:10px;flex-wrap:wrap;";
    if (state.lastGoodSnap && state.lastGoodSnap.length) {
      const b1 = document.createElement("button");
      b1.type = "button";
      b1.textContent = "Restore last snapshot";
      b1.className = "Button";
      b1.onclick = () => { state.crashed = false; boot(state.url, state.lastGoodSnap); };
      row.appendChild(b1);
    }
    const b2 = document.createElement("button");
    b2.type = "button";
    b2.textContent = "Clean reset";
    b2.className = "Button ghost";
    b2.onclick = () => { state.crashed = false; state.lastGoodSnap = null; boot(state.url, null); };
    row.appendChild(b2);
    wrap.append(h, pre, row);
    rootEl.textContent = "";
    rootEl.appendChild(wrap);
  }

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

  function runBatch(call, domEv = null, queryRound = 0) {
    if (state.destroyed || state.crashed || !state.ex || !state.handle) return;
    try {
      ensureOut(4096);
      let n = call(state.outPtr, state.outCap) >>> 0;
      if (!n) return;
      if (n > state.outCap) {
        ensureOut(n);
        n = state.ex.bite_flush(state.handle, state.outPtr, state.outCap) >>> 0;
      }
      if (!n) return;
      const copy = new Uint8Array(state.ex.memory.buffer, state.outPtr, n).slice();
      const queries = applyOps(copy, domEv);
      if (queries.length && queryRound < MAX_QUERY_ROUNDS && typeof state.ex.bite_resume === "function") {
        const resBuf = runMeasureQueries(queries);
        runBatch((op, oc) => withIn(resBuf, (ip, il) =>
          state.ex.bite_resume(state.handle, ip, il, op, oc)
        ), domEv, queryRound + 1);
      }
    } catch (err) {
      showCrashBanner(err);
    }
  }

  function deliverAsync(reqId, kind, status, bytes) {
    if (state.destroyed || state.reloading || state.crashed || !state.ex || !state.handle) return;
    if (typeof state.ex.bite_async !== "function") return;
    const payload = bytes || EMPTY_BYTES;
    runBatch((op, oc) => withIn(payload, (ip, il) =>
      state.ex.bite_async(state.handle, reqId >>> 0, kind >>> 0, status >>> 0, ip, il, op, oc)
    ), null, 0);
  }

  function startFetch(rid, methodCode, url, body) {
    if (methodCode === 5) { // METHOD_SSE
      const prevEs = state.sources.get(rid);
      if (prevEs) prevEs.close();
      const es = new EventSource(url);
      state.sources.set(rid, es);
      es.onmessage = (ev) => {
        if (state.sources.get(rid) !== es) return;
        deliverAsync(rid, ASYNC_DATA, 200, TE.encode((ev.data || "") + "\n"));
      };
      es.onerror = () => {
        if (state.sources.get(rid) !== es) return;
        if (es.readyState === EventSource.CLOSED) {
          state.sources.delete(rid);
          deliverAsync(rid, ASYNC_ERROR, 0, TE.encode("SSE closed"));
        }
      };
      return;
    }

    const prevAc = state.aborts.get(rid);
    if (prevAc) prevAc.abort();
    const ac = new AbortController();
    state.aborts.set(rid, ac);
    const methods = ["GET", "POST", "PUT", "DELETE", "GET"];
    const httpMethod = methods[methodCode] || "GET";
    const init = { method: httpMethod, signal: ac.signal };
    if (methodCode >= 1 && methodCode <= 3 && body) {
      init.body = body;
      init.headers = { "Content-Type": "text/plain; charset=utf-8" };
    }

    fetch(url, init).then(async (res) => {
      if (state.aborts.get(rid) !== ac) return;
      if (!res.ok) {
        const errBuf = new Uint8Array(await res.arrayBuffer());
        if (state.aborts.get(rid) !== ac) return;
        state.aborts.delete(rid);
        deliverAsync(rid, ASYNC_ERROR, res.status, errBuf);
        return;
      }
      if (methodCode === 4 && res.body && typeof res.body.getReader === "function") { // METHOD_GET_STREAM
        const reader = res.body.getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (state.aborts.get(rid) !== ac) {
            try { await reader.cancel(); } catch {}
            return;
          }
          if (value && value.byteLength) {
            deliverAsync(rid, ASYNC_DATA, res.status, value);
          }
          if (done) break;
        }
        if (state.aborts.get(rid) !== ac) return;
        state.aborts.delete(rid);
        deliverAsync(rid, ASYNC_DONE, res.status, EMPTY_BYTES);
        return;
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      if (state.aborts.get(rid) !== ac) return;
      state.aborts.delete(rid);
      deliverAsync(rid, ASYNC_DONE, res.status, buf);
    }).catch((err) => {
      if (state.aborts.get(rid) !== ac) return;
      state.aborts.delete(rid);
      if (ac.signal.aborted) return;
      deliverAsync(rid, ASYNC_ERROR, 0, TE.encode(String(err && err.message || err)));
    });
  }

  function runAnimation(el, kind, ms) {
    if (!el || typeof el.animate !== "function") return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const duration = Math.max(60, Math.min(1200, ms || 240));
    const easing = "cubic-bezier(0.2, 0.8, 0.2, 1)";
    if (kind === 1) { // ANIM_ENTER
      el.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "translateY(0)" }], { duration, easing });
    } else if (kind === 2) { // ANIM_FLIP
      el.animate([{ transform: "scale(0.985)" }, { transform: "scale(1)" }], { duration, easing });
    } else if (kind === 3) { // ANIM_PULSE
      el.animate([{ backgroundColor: "rgba(90, 136, 234, 0.28)" }, { backgroundColor: "transparent" }], { duration, easing });
    } else if (kind === 4) { // ANIM_SLIDE_IN_RIGHT
      el.animate([{ opacity: 0.72, transform: "translateX(36px)" }, { opacity: 1, transform: "translateX(0)" }], { duration, easing });
    } else if (kind === 5) { // ANIM_SLIDE_IN_LEFT
      el.animate([{ opacity: 0.72, transform: "translateX(-36px)" }, { opacity: 1, transform: "translateX(0)" }], { duration, easing });
    }
  }

  function runMeasureQueries(queries) {
    const buf = new ArrayBuffer(4 + queries.length * 28);
    const dv = new DataView(buf);
    dv.setUint32(0, queries.length, true);
    let off = 4;
    const put = (qId, x, y, w, h, e0 = 0, e1 = 0) => {
      dv.setUint32(off, qId >>> 0, true);
      dv.setInt32(off + 4, Math.round(x * 10), true);
      dv.setInt32(off + 8, Math.round(y * 10), true);
      dv.setInt32(off + 12, Math.round(w * 10), true);
      dv.setInt32(off + 16, Math.round(h * 10), true);
      dv.setInt32(off + 20, Math.round(e0 * 10), true);
      dv.setInt32(off + 24, Math.round(e1 * 10), true);
      off += 28;
    };
    for (const q of queries) {
      if (q.kind === 1) { // Q_RECT
        const el = state.refs.get(q.refId);
        if (el) {
          const r = el.getBoundingClientRect();
          put(q.id, r.left, r.top, r.width, r.height, el.scrollTop || 0, el.scrollHeight || 0);
        } else {
          put(q.id, 0, 0, 0, 0, 0, 0);
        }
      } else if (q.kind === 2) { // Q_CARET_RECT
        const el = state.refs.get(q.refId);
        if (el) {
          const [x, y, w, h] = measureCaretRect(el);
          put(q.id, x, y, w, h, 0, 0);
        } else {
          put(q.id, 0, 0, 0, 0, 0, 0);
        }
      } else if (q.kind === 3) { // Q_VIEWPORT
        const vv = window.visualViewport;
        put(
          q.id,
          vv ? vv.offsetLeft : 0,
          vv ? vv.offsetTop : 0,
          vv ? vv.width : window.innerWidth,
          vv ? vv.height : window.innerHeight,
          window.innerWidth,
          window.innerHeight
        );
      }
    }
    return new Uint8Array(buf);
  }

  function cloneInst(tid) {
    const c = state.tpls[tid];
    if (!c) throw new Error(`bite: unknown TemplateId ${tid}`);
    const frag = c.tpl.content.cloneNode(true);
    const slotNodes = new Array(c.slotPaths.length);
    for (let i = 0; i < c.slotPaths.length; i++) {
      slotNodes[i] = c.slotPaths[i] ? walkPath(frag, c.slotPaths[i]) : null;
    }
    const topNodes = Array.from(frag.childNodes);
    return {
      frag,
      inst: {
        tpl: c,
        topNodes,
        slotNodes,
        slotText: new Array(c.slots.length),
        slotRaw: new Array(c.slots.length),
        isPortal: false,
      },
    };
  }

  function firstDomNode(instId) {
    const inst = state.insts[instId];
    return inst && inst.topNodes.length ? inst.topNodes[0] : null;
  }

  function removeInst(instId) {
    const inst = state.insts[instId];
    if (!inst) return;
    for (let i = 0; i < inst.slotText.length; i++) {
      if (inst.slotText[i]) inst.slotText[i].remove();
    }
    for (let i = 0; i < inst.slotRaw.length; i++) {
      const arr = inst.slotRaw[i];
      if (arr) for (const n of arr) n.remove();
    }
    for (let i = 0; i < inst.topNodes.length; i++) {
      const n = inst.topNodes[i];
      if (n.parentNode) n.parentNode.removeChild(n);
    }
    state.insts[instId] = null;
  }

  function applyOps(bytes, domEv) {
    if (bytes.byteLength < 16) return [];
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0, true) !== MAGIC) throw new Error("bite: bad BTOP magic");
    const flags = dv.getUint32(4, true);
    const opsLen = dv.getUint32(8, true);
    const strLen = dv.getUint32(12, true);
    if ((flags & FLAG_PREVENT_DEFAULT) && domEv && typeof domEv.preventDefault === "function") {
      domEv.preventDefault();
    }
    if ((flags & FLAG_STOP_PROPAGATION) && domEv && typeof domEv.stopPropagation === "function") {
      domEv.stopPropagation();
    }
    const opsEnd = 16 + opsLen;
    const allStr = strLen ? TD.decode(bytes.subarray(opsEnd, opsEnd + strLen)) : "";
    let p = 16;
    const u = () => {
      let v = 0, s = 0, b;
      do { b = bytes[p++]; v |= (b & 127) << s; s += 7; } while (b & 128);
      return v >>> 0;
    };
    const str = () => { const o = u(), l = u(); return l ? allStr.slice(o, o + l) : ""; };

    const deferredProps = [];
    const queries = [];

    while (p < opsEnd) {
      switch (bytes[p++]) {
        case 1: { // OP_DEF_TPL
          const tid = u(), rawHtml = str();
          state.tpls[tid] = compileTemplate(rawHtml);
          break;
        }
        case 2: { // OP_MOUNT_INST
          const instId = u(), tid = u(), parInstId = u(), parSlot = u(), beforeInstId = u();
          const { frag, inst } = cloneInst(tid);
          state.insts[instId] = inst;
          if (parInstId === 0) {
            const ref = beforeInstId ? firstDomNode(beforeInstId) : null;
            if (ref && ref.parentNode === rootEl) rootEl.insertBefore(frag, ref);
            else rootEl.appendChild(frag);
          } else {
            const parInst = state.insts[parInstId];
            if (!parInst) break;
            const anchor = parInst.slotNodes[parSlot];
            const par = anchor && anchor.parentNode;
            if (par) {
              const ref = beforeInstId ? firstDomNode(beforeInstId) : anchor;
              par.insertBefore(frag, ref && ref.parentNode === par ? ref : anchor);
            }
          }
          break;
        }
        case 3: { // OP_MOUNT_PORTAL
          const instId = u(), tid = u(), targetSel = str();
          const { frag, inst } = cloneInst(tid);
          inst.isPortal = true;
          state.insts[instId] = inst;
          const target = targetSel === "body" ? document.body : document.querySelector(targetSel);
          if (target) target.appendChild(frag);
          break;
        }
        case 4: { // OP_MOVE_INST
          const instId = u(), parInstId = u(), parSlot = u(), beforeInstId = u();
          const inst = state.insts[instId];
          if (!inst) break;
          let par = rootEl;
          let ref = beforeInstId ? firstDomNode(beforeInstId) : null;
          if (parInstId > 0) {
            const parInst = state.insts[parInstId];
            if (!parInst) break;
            const anchor = parInst.slotNodes[parSlot];
            par = anchor && anchor.parentNode;
            if (!ref || ref.parentNode !== par) ref = anchor;
          } else if (ref && ref.parentNode !== par) {
            ref = null;
          }
          if (par) moveNodesPreservingState(inst.topNodes, par, ref);
          break;
        }
        case 5: { // OP_REMOVE_INST
          removeInst(u());
          break;
        }
        case 6: { // OP_HOLE_TEXT
          const instId = u(), slotIdx = u(), text = str();
          const inst = state.insts[instId];
          if (!inst) break;
          const meta = inst.tpl.slots[slotIdx];
          const node = inst.slotNodes[slotIdx];
          if (!meta || !node) break;
          if (meta.kind === "node") {
            let tn = inst.slotText[slotIdx];
            if (!tn) {
              tn = document.createTextNode(text);
              inst.slotText[slotIdx] = tn;
              if (node.parentNode) node.parentNode.insertBefore(tn, node);
            } else {
              tn.data = text;
            }
          } else if (meta.kind === "attr") {
            node.setAttribute(meta.name, text);
          } else if (meta.kind === "prop") {
            deferredProps.push([node, meta.name, text]);
          } else if (meta.kind === "style") {
            node.style.setProperty(meta.name, text);
          } else if (meta.kind === "rawtext") {
            if (typeof node.value === "string") node.value = text;
            else node.textContent = text;
          } else {
            throw new Error(`bite: text hole cannot bind to ${meta.kind} slot "${meta.name}"`);
          }
          break;
        }
        case 7: { // OP_HOLE_FLAG
          const instId = u(), slotIdx = u(), on = !!bytes[p++];
          const inst = state.insts[instId];
          if (!inst) break;
          const meta = inst.tpl.slots[slotIdx];
          const node = inst.slotNodes[slotIdx];
          if (!meta || !node) break;
          if (meta.kind === "cls") {
            node.classList.toggle(meta.name, on);
          } else if (meta.kind === "attr") {
            if (on) node.setAttribute(meta.name, "");
            else node.removeAttribute(meta.name);
          } else if (meta.kind === "prop") {
            deferredProps.push([node, meta.name, on]);
          } else if (meta.kind === "node") {
            let tn = inst.slotText[slotIdx];
            const s = on ? "true" : "false";
            if (!tn) {
              tn = document.createTextNode(s);
              inst.slotText[slotIdx] = tn;
              if (node.parentNode) node.parentNode.insertBefore(tn, node);
            } else {
              tn.data = s;
            }
          } else {
            throw new Error(`bite: boolean flag cannot bind to ${meta.kind} slot "${meta.name}"`);
          }
          break;
        }
        case 8: { // OP_HOLE_CLEAR
          const instId = u(), slotIdx = u();
          const inst = state.insts[instId];
          if (!inst) break;
          const meta = inst.tpl.slots[slotIdx];
          const node = inst.slotNodes[slotIdx];
          if (!meta || !node) break;
          if (meta.kind === "node") {
            if (inst.slotText[slotIdx]) { inst.slotText[slotIdx].remove(); inst.slotText[slotIdx] = null; }
            if (inst.slotRaw[slotIdx]) {
              for (const n of inst.slotRaw[slotIdx]) n.remove();
              inst.slotRaw[slotIdx] = null;
            }
          } else if (meta.kind === "attr") {
            node.removeAttribute(meta.name);
          } else if (meta.kind === "style") {
            node.style.removeProperty(meta.name);
          }
          break;
        }
        case 9: { // OP_HOLE_RAW_HTML
          const instId = u(), slotIdx = u(), html = str();
          const inst = state.insts[instId];
          if (!inst) break;
          const meta = inst.tpl.slots[slotIdx];
          const anchor = inst.slotNodes[slotIdx];
          if (!meta || meta.kind !== "node") {
            throw new Error(`bite: raw_html requires a content node slot`);
          }
          if (inst.slotRaw[slotIdx]) {
            for (const n of inst.slotRaw[slotIdx]) n.remove();
            inst.slotRaw[slotIdx] = null;
          }
          if (html && anchor && anchor.parentNode) {
            const t = document.createElement("template");
            t.innerHTML = html;
            const added = Array.from(t.content.childNodes);
            anchor.parentNode.insertBefore(t.content, anchor);
            inst.slotRaw[slotIdx] = added;
          }
          break;
        }
        case 10: { // OP_HOLE_EVENT
          const instId = u(), slotIdx = u(), owner = u(), gen = u(), active = !!bytes[p++];
          const inst = state.insts[instId];
          if (!inst) break;
          const meta = inst.tpl.slots[slotIdx];
          const el = inst.slotNodes[slotIdx];
          if (!meta || meta.kind !== "ev") {
            throw new Error(`bite: event handler requires an on:<event> slot (got ${meta ? meta.kind : "none"})`);
          }
          if (el) {
            let m = state.evMap.get(el);
            if (active) {
              if (!m) { m = new Map(); state.evMap.set(el, m); }
              m.set(meta.name, { instId, slot: slotIdx, owner, gen });
            } else if (m) {
              m.delete(meta.name);
            }
          }
          break;
        }
        case 11: { // OP_HOLE_REF
          const instId = u(), slotIdx = u(), refId = u();
          const inst = state.insts[instId];
          if (!inst) break;
          const meta = inst.tpl.slots[slotIdx];
          const el = inst.slotNodes[slotIdx];
          if (!meta || meta.kind !== "el") {
            throw new Error(`bite: DomRef requires an element hole inside an opening tag`);
          }
          if (el) state.refs.set(refId, el);
          break;
        }
        case 12: { // OP_HOLE_BEH
          const instId = u(), slotIdx = u(), kind = u(), argLo = u(), argHi = u();
          const inst = state.insts[instId];
          if (!inst) break;
          const meta = inst.tpl.slots[slotIdx];
          const el = inst.slotNodes[slotIdx];
          if (!meta || meta.kind !== "el") {
            throw new Error(`bite: Behavior requires an element hole inside an opening tag`);
          }
          if (el) {
            el.dataset.biteBeh = `${kind}:${argLo}:${argHi}`;
          }
          break;
        }
        case 13: { // OP_FOCUS
          const refId = u(), preventScroll = !!bytes[p++];
          const el = state.refs.get(refId);
          if (el && typeof el.focus === "function") el.focus({ preventScroll });
          break;
        }
        case 14: { // OP_SPLICE_VALUE (caret- & scroll-safe UTF-16 splice)
          const refId = u(), at = u(), del = u(), ins = str();
          const el = state.refs.get(refId);
          if (el && typeof el.value === "string") {
            const focused = document.activeElement === el;
            const a = el.selectionStart ?? 0, b = el.selectionEnd ?? 0, dir = el.selectionDirection || "none";
            const st = el.scrollTop;
            const cur = el.value;
            const sAt = Math.min(at, cur.length);
            const sEnd = Math.min(sAt + del, cur.length);
            el.value = cur.slice(0, sAt) + ins + cur.slice(sEnd);
            if (focused && typeof el.setSelectionRange === "function") {
              const mv = (pos) => pos <= sAt ? pos : (pos >= sEnd ? pos + ins.length - (sEnd - sAt) : sAt + Math.min(pos - sAt, ins.length));
              el.setSelectionRange(mv(a), mv(b), dir);
            }
            el.scrollTop = st;
            state.lastSel.delete(el);
          }
          break;
        }
        case 15: { // OP_SET_SELECTION
          const refId = u(), start = u(), end = u();
          const el = state.refs.get(refId);
          if (el && typeof el.setSelectionRange === "function") {
            try { el.setSelectionRange(start, end); } catch {}
            state.lastSel.delete(el);
          }
          break;
        }
        case 16: { // OP_SET_SCROLL
          const refId = u(), topPx = u(), leftPx = u();
          const el = state.refs.get(refId);
          if (el) { el.scrollTop = topPx; el.scrollLeft = leftPx; }
          break;
        }
        case 17: { // OP_QUERY
          const id = u(), kind = bytes[p++], refId = u();
          queries.push({ id, kind, refId });
          break;
        }
        case 18: { // OP_HMR_NOTICE
          showNotice(str(), false);
          break;
        }
        case 19: { // OP_FETCH
          const rid = u(), method = bytes[p++], url = str(), body = str();
          startFetch(rid, method, url, body);
          break;
        }
        case 20: { // OP_ABORT
          const rid = u();
          const ac = state.aborts.get(rid);
          if (ac) { state.aborts.delete(rid); ac.abort(); }
          const es = state.sources.get(rid);
          if (es) { state.sources.delete(rid); es.close(); }
          const tid = state.timers.get(rid);
          if (tid !== undefined) { state.timers.delete(rid); clearTimeout(tid); }
          break;
        }
        case 21: { // OP_TIMER
          const rid = u(), ms = u();
          const prev = state.timers.get(rid);
          if (prev !== undefined) clearTimeout(prev);
          const tid = setTimeout(() => {
            state.timers.delete(rid);
            deliverAsync(rid, ASYNC_TIMER, 0, EMPTY_BYTES);
          }, ms);
          state.timers.set(rid, tid);
          break;
        }
        case 22: { // OP_ANIMATE
          const refId = u(), kind = bytes[p++], ms = u();
          runAnimation(state.refs.get(refId), kind, ms);
          break;
        }
        case 23: { // OP_POST_PARENT
          const tag = str(), payload = str();
          if (typeof opts.onParentMessage === "function") opts.onParentMessage(tag, payload);
          break;
        }
        case 24: { // OP_NAVIGATE
          const replace = !!bytes[p++], nextUrl = str();
          if (nextUrl) {
            lastUrl = nextUrl;
            const cur = location.pathname + location.search + location.hash;
            if (cur !== nextUrl) {
              if (replace) history.replaceState(null, "", nextUrl);
              else history.pushState(null, "", nextUrl);
            }
          }
          break;
        }
      }
    }

    // Apply DOM properties after all children/options have mounted (fixes <select prop:value>).
    for (let i = 0; i < deferredProps.length; i++) {
      const [node, propName, val] = deferredProps[i];
      if (node[propName] !== val) node[propName] = val;
    }

    return (flags & FLAG_NEED_QUERY) ? queries : [];
  }

  function encodeInputPayload(el, composing, inputType) {
    const itBytes = TE.encode(inputType || "");
    const txtBytes = TE.encode(el.value ?? "");
    const out = new Uint8Array(11 + itBytes.length + txtBytes.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, (el.selectionStart ?? 0) >>> 0, true);
    dv.setUint32(4, (el.selectionEnd ?? 0) >>> 0, true);
    out[8] = composing ? 1 : 0;
    dv.setUint16(9, itBytes.length, true);
    out.set(itBytes, 11);
    out.set(txtBytes, 11 + itBytes.length);
    return out;
  }

  function encodeCompEndPayload(el) {
    const txtBytes = TE.encode(el.value ?? "");
    const out = new Uint8Array(8 + txtBytes.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, (el.selectionStart ?? 0) >>> 0, true);
    dv.setUint32(4, (el.selectionEnd ?? 0) >>> 0, true);
    out.set(txtBytes, 8);
    return out;
  }

  function encodeChangePayload(el) {
    const txtBytes = TE.encode(el.value ?? "");
    const out = new Uint8Array(1 + txtBytes.length);
    out[0] = el.checked ? 1 : 0;
    out.set(txtBytes, 1);
    return out;
  }

  function encodeKeyPayload(ev) {
    const keyBytes = TE.encode(ev.key || "");
    const out = new Uint8Array(2 + keyBytes.length);
    out[0] = (ev.ctrlKey ? 1 : 0) | (ev.metaKey ? 2 : 0) | (ev.shiftKey ? 4 : 0) | (ev.altKey ? 8 : 0);
    out[1] = (ev.isComposing || ev.keyCode === 229) ? 1 : 0;
    out.set(keyBytes, 2);
    return out;
  }

  function encodePointerPayload(ev) {
    const out = new Uint8Array(13);
    const dv = new DataView(out.buffer);
    dv.setInt32(0, Math.round(ev.clientX * 10), true);
    dv.setInt32(4, Math.round(ev.clientY * 10), true);
    out[8] = ev.buttons & 0xff;
    dv.setUint32(9, (ev.pointerId ?? 0) >>> 0, true);
    return out;
  }

  // Delegate from `document` so portal elements mounted in `document.body` reach their logical owner.
  const EVENT_NAMES = [
    "click", "input", "beforeinput", "compositionend", "change", "submit", "keydown",
    "pointerdown", "pointermove", "pointerup", "pointercancel",
  ];
  const listeners = new Map();

  function handleDomEvent(evName, ev) {
    if (state.destroyed || state.reloading || state.crashed || !state.ex || !state.handle) return;
    let cur = ev.target;
    while (cur && cur !== document) {
      const m = state.evMap.get(cur);
      if (m) {
        const entry = m.get(evName);
        if (entry) {
          let evKind = EV_NONE;
          let payload = new Uint8Array(0);
          if (evName === "input" || evName === "beforeinput") {
            evKind = EV_INPUT;
            payload = encodeInputPayload(cur, !!ev.isComposing, ev.inputType || "");
          } else if (evName === "compositionend") {
            evKind = EV_COMPOSITION_END;
            payload = encodeCompEndPayload(cur);
          } else if (evName === "change") {
            evKind = EV_CHANGE;
            payload = encodeChangePayload(cur);
          } else if (evName === "keydown") {
            evKind = EV_KEY;
            payload = encodeKeyPayload(ev);
          } else if (evName.startsWith("pointer")) {
            evKind = EV_POINTER;
            payload = encodePointerPayload(ev);
          } else if (evName === "submit") {
            ev.preventDefault();
          }
          const t0 = opts.onTiming ? performance.now() : 0;
          runBatch((op, oc) => withIn(payload, (ip, il) =>
            state.ex.bite_event(
              state.handle,
              entry.owner >>> 0,
              entry.gen >>> 0,
              entry.instId >>> 0,
              entry.slot >>> 0,
              evKind >>> 0,
              ip, il, op, oc
            )
          ), ev, 0);
          if (opts.onTiming) {
            const syncMs = performance.now() - t0;
            requestAnimationFrame(() => opts.onTiming({ event: evName, syncMs, paintMs: performance.now() - t0 }));
          }
          return;
        }
      }
      cur = cur.parentNode;
    }
    // Same-origin <a href> navigation inside rootEl when the module exports bite_navigate.
    if (
      evName === "click" &&
      opts.router !== false &&
      typeof state.ex.bite_navigate === "function" &&
      !ev.defaultPrevented &&
      ev.button === 0 &&
      !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey
    ) {
      const a = ev.target && typeof ev.target.closest === "function" ? ev.target.closest("a[href]") : null;
      if (
        a &&
        rootEl.contains(a) &&
        !a.target &&
        !a.hasAttribute("download") &&
        !a.hasAttribute("data-native")
      ) {
        let dest = null;
        try { dest = new URL(a.getAttribute("href"), location.href); } catch {}
        if (dest && dest.origin === location.origin) {
          const nextUrl = dest.pathname + dest.search + dest.hash;
          if (typeof opts.shouldHandleLink === "function" && !opts.shouldHandleLink(dest, a)) {
            return;
          }
          ev.preventDefault();
          const curUrl = location.pathname + location.search + location.hash;
          if (nextUrl !== curUrl) history.pushState(null, "", nextUrl);
          deliverNavigate(nextUrl);
        }
      }
    }
  }

  function deliverNavigate(nextUrl, nativeTransition = false) {
    if (state.destroyed || state.reloading || state.crashed || !state.ex || !state.handle) return;
    if (typeof state.ex.bite_navigate !== "function") return;
    const targetUrl = nextUrl || "/";
    const prevUrl = lastUrl;
    lastUrl = targetUrl;
    const run = () => {
      if (state.destroyed || state.reloading || state.crashed || !state.ex || !state.handle) return;
      const bytes = TE.encode(targetUrl);
      runBatch((op, oc) => withIn(bytes, (ip, il) =>
        state.ex.bite_navigate(state.handle, ip, il, op, oc)
      ), null, 0);
    };
    if (!nativeTransition && typeof opts.onNavigateTransition === "function") {
      opts.onNavigateTransition(prevUrl, targetUrl, run);
      return;
    }
    run();
  }

  function onPopState(ev) {
    if (opts.router === false) return;
    const native = !!(ev && "hasUAVisualTransition" in ev && ev.hasUAVisualTransition);
    deliverNavigate(location.pathname + location.search + location.hash, native);
  }
  function onPageHide() {
    for (const ac of state.aborts.values()) ac.abort();
    state.aborts.clear();
    for (const es of state.sources.values()) es.close();
    state.sources.clear();
  }
  window.addEventListener("popstate", onPopState);
  window.addEventListener("pagehide", onPageHide);

  function encodeScrollPayload(el) {
    const out = new Uint8Array(16);
    const dv = new DataView(out.buffer);
    dv.setInt32(0, Math.round((el.scrollTop || 0) * 10), true);
    dv.setInt32(4, Math.round((el.scrollHeight || 0) * 10), true);
    dv.setInt32(8, Math.round((el.clientHeight || 0) * 10), true);
    dv.setInt32(12, Math.round((el.scrollLeft || 0) * 10), true);
    return out;
  }

  // Generic capture-phase scroll sensor throttled to 1 delivery per frame per scrolling element.
  function onScrollCapture(ev) {
    if (state.destroyed || state.reloading || state.crashed || !state.ex || !state.handle) return;
    const el = ev.target;
    if (!el || el === document) return;
    const m = state.evMap.get(el);
    if (!m || !m.has("scroll")) return;
    state.scrollPending.add(el);
    if (!state.scrollRaf) {
      state.scrollRaf = requestAnimationFrame(() => {
        state.scrollRaf = 0;
        const els = Array.from(state.scrollPending);
        state.scrollPending.clear();
        for (const target of els) {
          if (state.destroyed || state.reloading || state.crashed) break;
          const map = state.evMap.get(target);
          const entry = map && map.get("scroll");
          if (!entry) continue;
          const payload = encodeScrollPayload(target);
          runBatch((op, oc) => withIn(payload, (ip, il) =>
            state.ex.bite_event(
              state.handle,
              entry.owner >>> 0,
              entry.gen >>> 0,
              entry.instId >>> 0,
              entry.slot >>> 0,
              EV_SCROLL,
              ip, il, op, oc
            )
          ), null, 0);
        }
      });
    }
  }
  function onSelectionChange() {
    if (state.destroyed || state.reloading || state.crashed || !state.ex || !state.handle) return;
    const el = document.activeElement;
    if (!el || (el.tagName !== "TEXTAREA" && el.tagName !== "INPUT")) return;
    const m = state.evMap.get(el);
    if (!m || !m.has("select")) return;
    const key = `${el.selectionStart ?? 0}:${el.selectionEnd ?? 0}`;
    if (state.lastSel.get(el) === key) return;
    state.lastSel.set(el, key);
    const entry = m.get("select");
    const payload = encodeInputPayload(el, false, "selectionchange");
    runBatch((op, oc) => withIn(payload, (ip, il) =>
      state.ex.bite_event(
        state.handle,
        entry.owner >>> 0,
        entry.gen >>> 0,
        entry.instId >>> 0,
        entry.slot >>> 0,
        EV_INPUT,
        ip, il, op, oc
      )
    ), null, 0);
  }
  const SEL_EVENTS = ["selectionchange", "focusin", "keyup", "mouseup", "touchend", "pointerdown"];
  for (const se of SEL_EVENTS) document.addEventListener(se, onSelectionChange, { capture: true, passive: true });
  document.addEventListener("scroll", onScrollCapture, { capture: true, passive: true });

  for (const name of EVENT_NAMES) {
    const fn = (e) => handleDomEvent(name, e);
    listeners.set(name, fn);
    document.addEventListener(name, fn);
  }

  function clearPortals() {
    for (let i = 1; i < state.insts.length; i++) {
      if (state.insts[i] && state.insts[i].isPortal) removeInst(i);
    }
  }

  async function boot(wasmUrl, savedState = null) {
    const t0 = performance.now();
    const { instance } = await WebAssembly.instantiateStreaming(fetch(wasmUrl));
    const ex = instance.exports;
    if (typeof ex.__wasm_call_ctors === "function") ex.__wasm_call_ctors();
    clearPortals();
    state.ex = ex;
    state.outPtr = 0;
    state.outCap = 0;
    state.tpls = [];
    state.insts = [null];
    state.refs.clear();
    rootEl.textContent = "";
    state.handle = ex.bite_open();
    state.reloading = false;
    state.crashed = false;
    if (savedState && savedState.length) {
      runBatch((op, oc) => withIn(savedState, (ip, il) => ex.bite_import_state(state.handle, ip, il, op, oc)));
    } else {
      runBatch((op, oc) => ex.bite_init(state.handle, op, oc));
    }
    if (opts.router !== false && typeof ex.bite_navigate === "function") {
      deliverNavigate(location.pathname + location.search + location.hash, true);
    }
    state.bootMs = performance.now() - t0;
    state.version++;
  }

  await boot(url, opts.initialSavedState || null);

  return {
    state,
    exportState() {
      if (!state.ex || !state.handle || state.crashed) return new Uint8Array(0);
      try {
        ensureOut(4096);
        let n = state.ex.bite_export_state(state.handle, state.outPtr, state.outCap) >>> 0;
        if (n > state.outCap) {
          ensureOut(n);
          n = state.ex.bite_export_state(state.handle, state.outPtr, state.outCap) >>> 0;
        }
        const snap = new Uint8Array(state.ex.memory.buffer, state.outPtr, n).slice();
        state.lastGoodSnap = snap;
        return snap;
      } catch {
        return new Uint8Array(0);
      }
    },
    async hotReload(nextUrl) {
      const saved = this.exportState();
      const savedScrolls = [];
      for (const [refId, el] of state.refs.entries()) {
        if (el && (el.scrollTop || el.scrollLeft)) savedScrolls.push([refId, el.scrollTop, el.scrollLeft]);
      }
      state.reloading = true;
      for (const ac of state.aborts.values()) ac.abort();
      state.aborts.clear();
      for (const es of state.sources.values()) es.close();
      state.sources.clear();
      for (const tid of state.timers.values()) clearTimeout(tid);
      state.timers.clear();
      if (state.scrollRaf) { cancelAnimationFrame(state.scrollRaf); state.scrollRaf = 0; }
      state.scrollPending.clear();
      clearPortals();
      if (state.ex && state.handle) state.ex.bite_close(state.handle);
      state.handle = 0n;
      if (state.outPtr) {
        state.ex.blood_free(state.outPtr, state.outCap);
        state.outPtr = 0;
        state.outCap = 0;
      }
      await boot(nextUrl, saved);
      for (const [refId, st, sl] of savedScrolls) {
        const el = state.refs.get(refId);
        if (el) { el.scrollTop = st; el.scrollLeft = sl; }
      }
    },
    destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      state.reloading = false;
      for (const [name, fn] of listeners.entries()) document.removeEventListener(name, fn);
      listeners.clear();
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pagehide", onPageHide);
      for (const se of SEL_EVENTS) document.removeEventListener(se, onSelectionChange, { capture: true });
      document.removeEventListener("scroll", onScrollCapture, { capture: true });
      if (state.scrollRaf) { cancelAnimationFrame(state.scrollRaf); state.scrollRaf = 0; }
      state.scrollPending.clear();
      for (const ac of state.aborts.values()) ac.abort();
      state.aborts.clear();
      for (const es of state.sources.values()) es.close();
      state.sources.clear();
      for (const tid of state.timers.values()) clearTimeout(tid);
      state.timers.clear();
      clearPortals();
      if (state.noticeEl) { state.noticeEl.remove(); state.noticeEl = null; }
      if (state.ex && state.handle) state.ex.bite_close(state.handle);
      state.handle = 0n;
      if (state.outPtr) {
        state.ex.blood_free(state.outPtr, state.outCap);
        state.outPtr = 0;
        state.outCap = 0;
      }
      rootEl.textContent = "";
    },
  };
}

export function connectHmr(onMessage) {
  const es = new EventSource("/__hmr");
  es.onmessage = (ev) => {
    try { onMessage(JSON.parse(ev.data)); } catch {}
  };
  window.addEventListener("pagehide", () => es.close(), { once: true });
  return es;
}
