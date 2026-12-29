// Browser host for Bite WASM modules.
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

// Numeric slot kinds for zero-overhead dispatch in applyOps.
const SK_TEXT = 1;
const SK_ATTR = 2;
const SK_PROP = 3;
const SK_CLS = 4;
const SK_STYLE = 5;
const SK_RAWTEXT = 6;
const SK_CONTAINER = 7;
const SK_NODE = 8;
const SK_EV = 9;
const SK_EL = 10;

// Instance bitflags packed with batch id: `(batch << 3) | flags`.
const F_DETACHED = 1;
const F_PORTAL = 2;
const F_LAZY = 4;

// Relative tree-walk bytecode (zero childNodes NodeList allocs, zero parentNode C++ getters).
const WALK_FIRST = 0;
const WALK_NEXT = 1;
const WALK_PUSH = 2;
const WALK_POP_NEXT = 3;

const EMPTY_BYTES = new Uint8Array(0);
const RAW_TAGS = new Set(["textarea", "title", "style", "script"]);
const STRUCT_TAGS = new Set(["TBODY", "THEAD", "TFOOT", "TABLE", "TR", "COLGROUP", "SELECT"]);
const TD = new TextDecoder("utf-8", { ignoreBOM: true });
const TE = new TextEncoder();
const WALK_STACK = new Array(32);

// Pre-HTML-parser directive extractor: preserves attribute case, injects static `data-bt-e`
// delegation markers, upgrades text anchors to live Text("") nodes, detects sole-child containers,
// and compiles a minimal stack-based firstChild/nextSibling walk program once per TemplateId.
function compileTemplate(rawHtml) {
  const parts = rawHtml.split("\x01");
  const holeCount = parts.length - 1;
  const slotKinds = new Uint8Array(holeCount);
  const slotNames = new Array(holeCount);
  const slotElems = new Int32Array(holeCount).fill(-1);
  const slotSole = new Uint8Array(holeCount);
  const slotDefFlag = new Uint8Array(holeCount);
  let out = "";
  let inTag = false;
  let tagQuote = "";
  let rawTextTag = "";
  let elemCount = 0;
  let curElemIdx = -1;
  let curElemEvs = null;
  let tagStartOut = -1;
  let curTagName = "";
  let tagIsClose = false;

  const ensureElemMarker = () => {
    if (curElemIdx >= 0) return curElemIdx;
    curElemIdx = elemCount++;
    return curElemIdx;
  };

  for (let p = 0; p < parts.length; p++) {
    const chunk = parts[p];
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
            curElemEvs = null;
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
          out += ch;
        } else if (ch === '"' || ch === "'") {
          tagQuote = ch;
          out += ch;
        } else if (ch === ">") {
          inTag = false;
          const selfClose = out.endsWith("/");
          if (!tagIsClose && (curElemIdx >= 0 || curElemEvs)) {
            let inject = "";
            if (curElemIdx >= 0) inject += ` data-bt-m="${curElemIdx}"`;
            if (curElemEvs) inject += ` data-bt-e="${curElemEvs.join(" ")}"`;
            const insertAt = tagStartOut + 1 + curTagName.length;
            out = out.slice(0, insertAt) + inject + out.slice(insertAt);
          }
          out += ">";
          const lower = curTagName.toLowerCase();
          if (!tagIsClose && !selfClose && RAW_TAGS.has(lower)) {
            rawTextTag = lower;
          }
          curElemIdx = -1;
          curElemEvs = null;
        } else {
          out += ch;
        }
      }
    }

    if (p >= holeCount) break;

    if (rawTextTag) {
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
      slotKinds[p] = SK_RAWTEXT;
      slotElems[p] = eIdx;
      slotNames[p] = "";
      continue;
    }

    if (!inTag) {
      slotKinds[p] = SK_NODE;
      slotNames[p] = "";
      out += `<!--bt:${p}-->`;
      continue;
    }

    const m = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(["']?)$/.exec(out);
    if (m) {
      const fullName = m[1];
      const q = m[2];
      out = out.slice(0, out.length - m[0].length);
      if (q && parts[p + 1].startsWith(q)) {
        parts[p + 1] = parts[p + 1].slice(1);
        tagQuote = "";
      }
      if (fullName.startsWith("on:")) {
        const evName = fullName.slice(3).toLowerCase();
        slotKinds[p] = SK_EV;
        slotNames[p] = evName;
        if (!curElemEvs) curElemEvs = [];
        curElemEvs.push(`${evName}:${p}`);
      } else {
        const eIdx = ensureElemMarker();
        slotElems[p] = eIdx;
        if (fullName.startsWith("prop:")) {
          slotKinds[p] = SK_PROP;
          slotNames[p] = fullName.slice(5);
        } else if (fullName.startsWith("class:")) {
          slotKinds[p] = SK_CLS;
          slotNames[p] = fullName.slice(6);
        } else if (fullName.startsWith("style:")) {
          slotKinds[p] = SK_STYLE;
          slotNames[p] = fullName.slice(6);
        } else {
          slotKinds[p] = SK_ATTR;
          slotNames[p] = fullName;
        }
      }
    } else {
      if (tagQuote) {
        throw new Error(`bite: partial interpolation inside quoted attribute — write attr=\${"..."} instead`);
      }
      slotKinds[p] = SK_EL;
      slotElems[p] = ensureElemMarker();
      slotNames[p] = "";
    }
  }

  const tpl = document.createElement("template");
  tpl.innerHTML = out;

  const elemToSlots = new Array(elemCount);
  for (let i = 0; i < holeCount; i++) {
    const e = slotElems[i];
    if (e >= 0) {
      if (!elemToSlots[e]) elemToSlots[e] = [];
      elemToSlots[e].push(i);
    }
  }

  const nodeSlots = new Map();
  const addNodeSlot = (n, idx) => {
    let arr = nodeSlots.get(n);
    if (!arr) { arr = []; nodeSlots.set(n, arr); }
    arr.push(idx);
  };

  const prep = (parent) => {
    let c = parent.firstChild;
    while (c) {
      const next = c.nextSibling;
      if (c.nodeType === 1) {
        const m = c.getAttribute("data-bt-m");
        if (m !== null) {
          c.removeAttribute("data-bt-m");
          const list = elemToSlots[m | 0];
          if (list) {
            for (let j = 0; j < list.length; j++) {
              const sIdx = list[j];
              addNodeSlot(c, sIdx);
              if (slotKinds[sIdx] === SK_CLS && c.classList.contains(slotNames[sIdx])) {
                slotDefFlag[sIdx] = 1;
              } else if (slotKinds[sIdx] === SK_ATTR && c.hasAttribute(slotNames[sIdx])) {
                slotDefFlag[sIdx] = 1;
              }
            }
          }
        }
        if (c.firstChild) prep(c);
      } else if (c.nodeType === 8 && c.data.startsWith("bt:")) {
        const pIdx = c.data.slice(3) | 0;
        const parEl = parent.nodeType === 1 ? parent : null;
        const isSole = !!(parEl && parent.firstChild === c && c.nextSibling === null);
        const inStruct = !!(parEl && STRUCT_TAGS.has(parEl.tagName));
        slotSole[pIdx] = isSole ? 1 : 0;
        if (isSole && inStruct) {
          parent.removeChild(c);
          slotKinds[pIdx] = SK_CONTAINER;
          addNodeSlot(parEl, pIdx);
        } else if (!inStruct) {
          const tn = document.createTextNode("");
          parent.replaceChild(tn, c);
          slotKinds[pIdx] = SK_TEXT;
          addNodeSlot(tn, pIdx);
        } else {
          addNodeSlot(c, pIdx);
        }
      }
      c = next;
    }
  };
  prep(tpl.content);

  const singleRoot =
    tpl.content.firstChild !== null &&
    tpl.content.firstChild.nextSibling === null &&
    tpl.content.firstChild.nodeType === 1;
  const rootEl = singleRoot ? tpl.content.firstChild : null;
  const walkRoot = singleRoot ? rootEl : tpl.content;

  // Compact active-slot table so walkOps and inst.slots skip pure-event slots completely.
  const slotMap = new Int32Array(holeCount).fill(-1);
  let activeCount = 0;
  for (let i = 0; i < holeCount; i++) {
    if (slotKinds[i] !== SK_EV) slotMap[i] = activeCount++;
  }

  const hasSlot = new Set();
  const markNeeded = (n) => {
    let needed = nodeSlots.has(n);
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (markNeeded(c)) needed = true;
    }
    if (needed) hasSlot.add(n);
    return needed;
  };
  markNeeded(walkRoot);

  // Compile minimal stack-based firstChild / nextSibling walk (zero parentNode C++ getters!).
  const ops = [];
  const emitWalk = (n, hasMoreSibs) => {
    const list = nodeSlots.get(n);
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const dense = slotMap[list[i]];
        if (dense >= 0) ops.push(4 + dense);
      }
    }
    let lastNeeded = null;
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (hasSlot.has(c)) lastNeeded = c;
    }
    if (!lastNeeded) return false;
    if (hasMoreSibs) ops.push(WALK_PUSH);
    ops.push(WALK_FIRST);
    let c = n.firstChild;
    while (true) {
      const moreHere = c !== lastNeeded;
      if (hasSlot.has(c)) {
        const pushed = emitWalk(c, moreHere);
        if (moreHere) {
          ops.push(pushed ? WALK_POP_NEXT : WALK_NEXT);
        }
      } else if (moreHere) {
        ops.push(WALK_NEXT);
      }
      if (!moreHere) break;
      c = c.nextSibling;
    }
    return hasMoreSibs;
  };
  if (hasSlot.has(walkRoot)) emitWalk(walkRoot, false);

  return {
    tpl,
    singleRoot,
    rootEl,
    slotKinds,
    slotNames,
    slotSole,
    slotDefFlag,
    slotMap,
    slotCount: holeCount,
    activeCount,
    walkOps: new Int32Array(ops),
  };
}

function runWalk(root, walkOps, slots) {
  let cur = root;
  let sp = 0;
  const len = walkOps.length;
  for (let i = 0; i < len; i++) {
    const op = walkOps[i];
    if (op === WALK_FIRST) cur = cur.firstChild;
    else if (op === WALK_NEXT) cur = cur.nextSibling;
    else if (op === WALK_PUSH) WALK_STACK[sp++] = cur;
    else if (op === WALK_POP_NEXT) cur = WALK_STACK[--sp].nextSibling;
    else slots[op - 4] = cur;
  }
}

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

function moveInstPreservingState(inst, par, ref) {
  const active = document.activeElement;
  let saveFocus = null;
  const root = inst.root;
  if (root) {
    if (active && (active === root || (root.contains && root.contains(active)))) {
      saveFocus = {
        el: active,
        s: typeof active.selectionStart === "number" ? active.selectionStart : null,
        e: typeof active.selectionEnd === "number" ? active.selectionEnd : null,
        d: active.selectionDirection || "none",
      };
    }
    if (typeof par.moveBefore === "function") {
      try { par.moveBefore(root, ref); return; } catch {}
    }
    par.insertBefore(root, ref);
  } else {
    const nodes = inst.extra && inst.extra.topNodes;
    if (!nodes) return;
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
        try { par.moveBefore(n, ref); continue; } catch {}
      }
      par.insertBefore(n, ref);
    }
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
  let batchSeq = 0;

  const state = {
    url,
    root: rootEl,
    ex: null,
    handle: 0n,
    outPtr: 0,
    outCap: 0,
    tpls: [],
    insts: [null],
    refs: new Map(),
    evMap: new WeakMap(),
    aborts: new Map(),
    sources: new Map(),
    timers: new Map(),
    pendingUploads: new Map(),
    uploadSeq: 1,
    lastEventEl: null,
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
    state.outCap = Math.max(16384, state.outCap * 2, need);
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
      ensureOut(16384);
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
    if (methodCode === 5) {
      const prevEs = state.sources.get(rid);
      if (prevEs) prevEs.close();
      const es = new EventSource(url);
      state.sources.set(rid, es);
      es.onopen = () => {
        if (state.sources.get(rid) !== es) return;
        deliverAsync(rid, ASYNC_DATA, 204, EMPTY_BYTES);
      };
      es.onmessage = (ev) => {
        if (state.sources.get(rid) !== es) return;
        deliverAsync(rid, ASYNC_DATA, 200, TE.encode((ev.data || "") + "\n"));
      };
      es.onerror = () => {
        if (state.sources.get(rid) !== es) return;
        if (es.readyState === EventSource.CLOSED) {
          state.sources.delete(rid);
          deliverAsync(rid, ASYNC_ERROR, 0, TE.encode("SSE closed"));
        } else if (es.readyState === EventSource.CONNECTING) {
          deliverAsync(rid, ASYNC_DATA, 503, EMPTY_BYTES);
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
    const init = { method: httpMethod, signal: ac.signal, credentials: "same-origin" };
    if (methodCode >= 1 && methodCode <= 3 && body) {
      if (body.startsWith("@upload:")) {
        const tok = body.slice(8);
        const file = state.pendingUploads.get(tok);
        state.pendingUploads.delete(tok);
        if (!file) {
          state.aborts.delete(rid);
          deliverAsync(rid, ASYNC_ERROR, 400, TE.encode("Missing upload file"));
          return;
        }
        init.body = file;
        init.headers = {
          "Content-Type": file.type || "application/octet-stream",
          "X-Filename": encodeURIComponent(file.name || "image.png"),
        };
      } else {
        init.body = body;
        const trimmed = body.trimStart();
        const isJson = trimmed.startsWith("{") || trimmed.startsWith("[");
        init.headers = { "Content-Type": isJson ? "application/json; charset=utf-8" : "text/plain; charset=utf-8" };
      }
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
      if (methodCode === 4 && res.body && typeof res.body.getReader === "function") {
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
    if (kind === 1) {
      el.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "translateY(0)" }], { duration, easing });
    } else if (kind === 2) {
      el.animate([{ transform: "scale(0.985)" }, { transform: "scale(1)" }], { duration, easing });
    } else if (kind === 3) {
      el.animate([{ backgroundColor: "rgba(90, 136, 234, 0.28)" }, { backgroundColor: "transparent" }], { duration, easing });
    } else if (kind === 4) {
      el.animate([{ opacity: 0.72, transform: "translateX(36px)" }, { opacity: 1, transform: "translateX(0)" }], { duration, easing });
    } else if (kind === 5) {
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
      if (q.kind === 1) {
        const el = state.refs.get(q.refId);
        if (el) {
          const r = el.getBoundingClientRect();
          put(q.id, r.left, r.top, r.width, r.height, el.scrollTop || 0, el.scrollHeight || 0);
        } else {
          put(q.id, 0, 0, 0, 0, 0, 0);
        }
      } else if (q.kind === 2) {
        const el = state.refs.get(q.refId);
        if (el) {
          const [x, y, w, h] = measureCaretRect(el);
          put(q.id, x, y, w, h, 0, 0);
        } else {
          put(q.id, 0, 0, 0, 0, 0, 0);
        }
      } else if (q.kind === 3) {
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
      } else if (q.kind === 4) {
        const el = state.lastEventEl;
        if (el && typeof el.getBoundingClientRect === "function") {
          const r = el.getBoundingClientRect();
          put(q.id, r.left, r.top, r.width, r.height, 0, 0);
        } else {
          put(q.id, 0, 0, 0, 0, 0, 0);
        }
      }
    }
    return new Uint8Array(buf);
  }

  function ensureExtra(inst) {
    if (!inst.extra) inst.extra = { topNodes: null, slotRaw: null, slotBoxes: null, refIds: null };
    return inst.extra;
  }

  function getSlotBox(parInst, parSlot, parEl) {
    const ex = ensureExtra(parInst);
    if (!ex.slotBoxes) ex.slotBoxes = new Array(parInst.tpl.slotCount);
    let box = ex.slotBoxes[parSlot];
    if (!box) {
      box = { parInst, parSlot, parEl, kids: [], materialized: false };
      ex.slotBoxes[parSlot] = box;
      if (parEl) parEl.__btBox = box;
    } else if (parEl && !box.parEl) {
      box.parEl = parEl;
      parEl.__btBox = box;
    }
    return box;
  }

  function materializeBox(box) {
    if (!box || box.materialized) return;
    box.materialized = true;
    const parEl = box.parEl;
    if (!parEl) return;
    let c = parEl.firstChild;
    const kids = box.kids;
    for (let i = 0; i < kids.length && c; i++, c = c.nextSibling) {
      const k = kids[i];
      if (!k.root && k.tpl.singleRoot) {
        k.root = c;
        k.flags &= ~F_LAZY;
        c.__btInst = k.id;
      }
    }
  }

  function ensureDom(inst) {
    if (inst.root || !inst.tpl.singleRoot) return inst.root;
    const box = inst.box;
    if (!box || !box.parEl) return null;
    if (box.materialized) return inst.root;
    const el = box.parEl.childNodes[inst.idx];
    if (el) {
      inst.root = el;
      inst.flags &= ~F_LAZY;
      el.__btInst = inst.id;
    }
    return el;
  }

  function ensureSlots(inst) {
    if (inst.slots) return inst.slots;
    const root = ensureDom(inst);
    if (!root) return null;
    const c = inst.tpl;
    if (!c.activeCount) return null;
    const slots = new Array(c.activeCount);
    if (c.walkOps.length) runWalk(root, c.walkOps, slots);
    inst.slots = slots;
    return slots;
  }

  function makeInst(id, tpl, root, slots, owner, gen, flags, box, idx, extra) {
    return { id, tpl, root, slots, owner, gen, flags, box, idx, extra };
  }

  function initSingleInst(instId, c, root, owner, gen, batch) {
    const slots = c.activeCount ? new Array(c.activeCount) : null;
    if (c.walkOps.length) runWalk(root, c.walkOps, slots);
    root.__btInst = instId;
    return makeInst(instId, c, root, slots, owner, gen, batch << 3, null, -1, null);
  }

  function cloneInst(instId, tid, owner, gen, batch) {
    const c = state.tpls[tid];
    if (!c) throw new Error(`bite: unknown TemplateId ${tid}`);
    if (c.singleRoot) {
      const root = c.rootEl.cloneNode(true);
      return { dom: root, inst: initSingleInst(instId, c, root, owner, gen, batch) };
    }
    const frag = c.tpl.content.cloneNode(true);
    const slots = c.activeCount ? new Array(c.activeCount) : null;
    if (c.walkOps.length) runWalk(frag, c.walkOps, slots);
    const topNodes = Array.from(frag.childNodes);
    for (let i = 0; i < topNodes.length; i++) {
      if (topNodes[i].nodeType === 1) topNodes[i].__btInst = instId;
    }
    return {
      dom: frag,
      inst: makeInst(
        instId, c, null, slots, owner, gen, batch << 3, null, -1,
        { topNodes, slotRaw: null, slotBoxes: null, refIds: null }
      ),
    };
  }

  function getSlotNode(inst, slotIdx) {
    const dense = inst.tpl.slotMap[slotIdx];
    if (dense < 0) return null;
    const slots = inst.slots || ensureSlots(inst);
    return slots ? slots[dense] : null;
  }

  function findEventElement(inst, evName, slotIdx) {
    const tok = `${evName}:${slotIdx}`;
    const sel = `[data-bt-e~="${tok}"]`;
    const root = inst.root || ensureDom(inst);
    if (root) {
      if (root.matches && root.matches(sel)) return root;
      return root.querySelector(sel);
    }
    const nodes = inst.extra && inst.extra.topNodes;
    if (nodes) {
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.nodeType !== 1) continue;
        if (n.matches && n.matches(sel)) return n;
        const found = n.querySelector(sel);
        if (found) return found;
      }
    }
    return null;
  }

  function firstDomNode(instId) {
    const inst = state.insts[instId];
    if (!inst) return null;
    const root = inst.root || ensureDom(inst);
    if (root) return root;
    const tn = inst.extra && inst.extra.topNodes;
    return tn && tn.length ? tn[0] : null;
  }

  function releaseInstTree(inst) {
    if (!inst || state.insts[inst.id] !== inst) return;
    state.insts[inst.id] = null;
    inst.box = null;
    const ex = inst.extra;
    if (ex) {
      if (ex.refIds) {
        for (let i = 0; i < ex.refIds.length; i++) state.refs.delete(ex.refIds[i]);
        ex.refIds = null;
      }
      if (ex.slotBoxes) {
        for (let i = 0; i < ex.slotBoxes.length; i++) {
          const box = ex.slotBoxes[i];
          if (!box) continue;
          const kids = box.kids;
          for (let j = 0; j < kids.length; j++) {
            const kid = kids[j];
            if (kid && state.insts[kid.id] === kid) releaseInstTree(kid);
          }
          box.kids = [];
          if (box.parEl && box.parEl.__btBox === box) box.parEl.__btBox = null;
        }
        ex.slotBoxes = null;
      }
      ex.slotRaw = null;
    }
  }

  function removeInstObj(inst) {
    if (!inst || state.insts[inst.id] !== inst) return;
    if (inst.box && !inst.box.materialized) materializeBox(inst.box);
    const ex = inst.extra;
    if (ex && ex.slotRaw) {
      for (let i = 0; i < ex.slotRaw.length; i++) {
        const arr = ex.slotRaw[i];
        if (arr) for (let j = 0; j < arr.length; j++) arr[j].remove();
      }
    }
    if (inst.root) {
      const pn = inst.root.parentNode;
      if (pn) pn.removeChild(inst.root);
    } else if (ex && ex.topNodes) {
      for (let i = 0; i < ex.topNodes.length; i++) {
        const n = ex.topNodes[i];
        if (n.parentNode) n.parentNode.removeChild(n);
      }
    }
    releaseInstTree(inst);
  }

  function removeInst(instId) {
    const inst = state.insts[instId];
    if (inst) removeInstObj(inst);
  }

  function resolveMountTarget(parInstId, parSlot, beforeInstId) {
    if (parInstId === 0) {
      const ref = beforeInstId ? firstDomNode(beforeInstId) : null;
      return { par: rootEl, ref: ref && ref.parentNode === rootEl ? ref : null, parInst: null, isSole: false };
    }
    const parInst = state.insts[parInstId];
    if (!parInst) return null;
    const tpl = parInst.tpl;
    const kind = tpl.slotKinds[parSlot];
    const slotNode = getSlotNode(parInst, parSlot);
    if (!kind || !slotNode) return null;
    if (kind === SK_CONTAINER) {
      const ref = beforeInstId ? firstDomNode(beforeInstId) : null;
      return { par: slotNode, ref: ref && ref.parentNode === slotNode ? ref : null, parInst, isSole: true };
    }
    const par = slotNode.parentNode;
    if (!par) return null;
    if (kind === SK_TEXT && slotNode.nodeValue) slotNode.nodeValue = "";
    const ref = beforeInstId ? firstDomNode(beforeInstId) : slotNode;
    return { par, ref: ref && ref.parentNode === par ? ref : slotNode, parInst, isSole: !!tpl.slotSole[parSlot] };
  }

  function applyOps(bytes, domEv) {
    if (bytes.byteLength < 16) return [];
    const curBatch = ++batchSeq;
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
      let b = bytes[p++];
      if (b < 128) return b;
      let v = b & 127, s = 7;
      do { b = bytes[p++]; v |= (b & 127) << s; s += 7; } while (b & 128);
      return v >>> 0;
    };
    const str = () => { const o = u(), l = u(); return l ? allStr.slice(o, o + l) : ""; };

    const deferredProps = [];
    const queries = [];

    // Pending DocumentFragment + zero-wrapper template-stamping pool for contiguous single-root mounts.
    let mFrag = null;
    let mPar = null;
    let mRef = null;
    let mParInst = null;
    let mBox = null;
    let mParInstId = -1;
    let mParSlot = -1;
    let mBeforeInstId = -1;
    let mKids = null;
    let mDetachedParent = null;
    let mDetachedNext = null;
    let mDirectTarget = null;

    // Template-stamping state (stamps scalar patches into a reusable K-row template fragment,
    // clones K populated DOM rows in ONE C++ call, creating ZERO V8 DOM wrappers per row!).
    let sActive = false;
    let sTid = -1;
    let sTpl = null;
    let sCap = 0;
    let sTotal = 0;
    let sCount = 0;
    let sFrag = null;
    let sRowSlots = null;
    let sPrevMask = null;
    let sCurMask = null;
    let sDirty = null; // array of [node, kind, name, defVal] to restore after clone
    let sCurInstId = -1;
    let sCurSlots = null;
    let sCurRowIdx = -1;

    const buildStampChunk = (c, cap) => {
      const frag = document.createDocumentFragment();
      const rowSlots = new Array(cap);
      const walkOps = c.walkOps;
      const ac = c.activeCount;
      for (let i = 0; i < cap; i++) {
        const el = c.rootEl.cloneNode(true);
        const sl = ac ? new Array(ac) : null;
        if (walkOps.length) runWalk(el, walkOps, sl);
        rowSlots[i] = sl;
        frag.appendChild(el);
      }
      return { frag, rowSlots };
    };

    const emitStampChunk = (isFinal) => {
      if (!sActive || sCount === 0) return;
      // Clear any text slots written in a previous chunk that were omitted (Empty) in this chunk.
      const kinds = sTpl.slotKinds;
      const map = sTpl.slotMap;
      const sc = sTpl.slotCount;
      for (let j = 0; j < sCount; j++) {
        const clearBits = sPrevMask[j] & ~sCurMask[j];
        if (clearBits) {
          const sl = sRowSlots[j];
          for (let s = 0; s < sc && s < 31; s++) {
            if (clearBits & (1 << s)) {
              const d = map[s];
              if (d >= 0 && kinds[s] === SK_TEXT) sl[d].nodeValue = "";
            }
          }
        }
        sPrevMask[j] = sCurMask[j];
        sCurMask[j] = 0;
      }

      if (isFinal) {
        // Consume sFrag directly (trimming any unused tail rows) with zero extra clone!
        if (sCount < sCap) {
          let keep = sFrag.firstChild;
          for (let i = 0; i < sCount && keep; i++) keep = keep.nextSibling;
          while (keep) {
            const nx = keep.nextSibling;
            sFrag.removeChild(keep);
            keep = nx;
          }
        }
        mDirectTarget.appendChild(sFrag);
        sFrag = null;
        sRowSlots = null;
        sActive = false;
        sCount = 0;
        sCurInstId = -1;
        sCurSlots = null;
        sCurRowIdx = -1;
        if (sDirty) sDirty.length = 0;
        return;
      }

      // Full chunk: ONE C++ cloneNode(true) copies all `sCap` populated rows with ZERO V8 wrappers!
      mDirectTarget.appendChild(sFrag.cloneNode(true));
      if (sDirty && sDirty.length) {
        for (let i = 0; i < sDirty.length; i++) {
          const item = sDirty[i];
          const el = item[0], k = item[1], nm = item[2], def = item[3];
          if (k === SK_CLS) el.classList.toggle(nm, !!def);
          else if (k === SK_ATTR) { if (def) el.setAttribute(nm, ""); else el.removeAttribute(nm); }
          else if (k === SK_STYLE) el.style.removeProperty(nm);
        }
        sDirty.length = 0;
      }
      sCount = 0;
      sCurInstId = -1;
      sCurSlots = null;
      sCurRowIdx = -1;
    };

    const stopStamping = () => {
      if (!sActive) return;
      emitStampChunk(true);
    };

    const flushMount = () => {
      if (!mFrag && !mDetachedParent) return;
      stopStamping();
      const frag = mFrag;
      const par = mPar;
      const ref = mRef;
      const box = mBox;
      const kids = mKids;
      const detPar = mDetachedParent;
      const detNext = mDetachedNext;
      mFrag = null;
      mPar = null;
      mRef = null;
      mParInst = null;
      mBox = null;
      mParInstId = -1;
      mParSlot = -1;
      mBeforeInstId = -1;
      mKids = null;
      mDetachedParent = null;
      mDetachedNext = null;
      mDirectTarget = null;
      if (detPar) {
        detPar.insertBefore(par, detNext);
      } else if (frag) {
        if (ref && ref.parentNode === par) par.insertBefore(frag, ref);
        else par.appendChild(frag);
      }
      if (box) {
        const list = box.kids;
        const base = list.length;
        for (let i = 0; i < kids.length; i++) {
          const kid = kids[i];
          kid.flags &= ~F_DETACHED;
          kid.box = box;
          kid.idx = base + i;
          list.push(kid);
        }
      } else {
        for (let i = 0; i < kids.length; i++) kids[i].flags &= ~F_DETACHED;
      }
    };

    const insts = state.insts;
    const tpls = state.tpls;

    while (p < opsEnd) {
      switch (bytes[p++]) {
        case 1: { // OP_DEF_TPL
          const tid = u(), rawHtml = str();
          tpls[tid] = compileTemplate(rawHtml);
          break;
        }
        case 2: { // OP_MOUNT_INST
          const instId = u(), tid = u(), parInstId = u(), parSlot = u(), beforeInstId = u(), owner = u(), gen = u();
          const c = tpls[tid];
          if (!c) throw new Error(`bite: unknown TemplateId ${tid}`);

          // Fast path 1: template-stamping into a sole-child container with beforeInstId === 0!
          if (sActive && tid === sTid && mParInstId === parInstId && mParSlot === parSlot && beforeInstId === 0) {
            if (sCount === sCap) {
              emitStampChunk(false);
              // Double chunk size up to 128 as the batch grows (4 -> 8 -> 16 -> 32 -> 64 -> 128).
              if (sCap < 128 && sTotal >= sCap * 2) {
                const add = buildStampChunk(c, sCap);
                sFrag.appendChild(add.frag);
                sRowSlots = sRowSlots.concat(add.rowSlots);
                const nextPrev = new Int32Array(sCap * 2);
                const nextCur = new Int32Array(sCap * 2);
                nextPrev.set(sPrevMask);
                sPrevMask = nextPrev;
                sCurMask = nextCur;
                sCap *= 2;
              }
            }
            const rowIdx = sCount++;
            sTotal++;
            sCurInstId = instId;
            sCurRowIdx = rowIdx;
            sCurSlots = sRowSlots[rowIdx];
            const inst = makeInst(instId, c, null, null, owner, gen, (curBatch << 3) | F_DETACHED | F_LAZY, mBox, -1, null);
            insts[instId] = inst;
            mKids.push(inst);
            break;
          }

          // Nested child inside a currently detached parent: mount directly into detached parent!
          if (parInstId > 0) {
            const existingPar = insts[parInstId];
            if (existingPar && (existingPar.flags & F_DETACHED)) {
              if (sActive) flushMount(); // materialize lazy parent before mounting nested child
              const { dom, inst } = cloneInst(instId, tid, owner, gen, curBatch);
              inst.flags |= F_DETACHED;
              insts[instId] = inst;
              const target = resolveMountTarget(parInstId, parSlot, beforeInstId);
              if (target) {
                if (target.ref && target.ref.parentNode === target.par) target.par.insertBefore(dom, target.ref);
                else target.par.appendChild(dom);
                const box = getSlotBox(existingPar, parSlot, target.par);
                box.materialized = true;
                inst.box = box;
                inst.idx = box.kids.length;
                box.kids.push(inst);
              }
              break;
            }
          }

          // Continuing same contiguous batch (not yet in stamp mode): upgrade to stamp mode on 2nd row!
          if (mDirectTarget && mParInstId === parInstId && mParSlot === parSlot && mBeforeInstId === beforeInstId) {
            if (!sActive && c.singleRoot && beforeInstId === 0 && mBox && !mBox.materialized && c.slotCount <= 31) {
              sActive = true;
              sTid = tid;
              sTpl = c;
              sCap = 4;
              sTotal = 1;
              sCount = 1;
              const built = buildStampChunk(c, 4);
              sFrag = built.frag;
              sRowSlots = built.rowSlots;
              sPrevMask = new Int32Array(4);
              sCurMask = new Int32Array(4);
              sDirty = [];
              sCurInstId = instId;
              sCurRowIdx = 0;
              sCurSlots = sRowSlots[0];
              const inst = makeInst(instId, c, null, null, owner, gen, (curBatch << 3) | F_DETACHED | F_LAZY, mBox, -1, null);
              insts[instId] = inst;
              mKids.push(inst);
              break;
            }
            stopStamping();
            const { dom, inst } = cloneInst(instId, tid, owner, gen, curBatch);
            inst.flags |= F_DETACHED;
            insts[instId] = inst;
            mDirectTarget.appendChild(dom);
            mKids.push(inst);
            break;
          }

          flushMount();
          const target = resolveMountTarget(parInstId, parSlot, beforeInstId);
          if (!target) {
            const { inst } = cloneInst(instId, tid, owner, gen, curBatch);
            insts[instId] = inst;
            break;
          }
          const box = target.parInst ? getSlotBox(target.parInst, parSlot, target.par) : null;
          if (box && beforeInstId !== 0) materializeBox(box);
          const canStamp = !!(c.singleRoot && beforeInstId === 0 && box && target.isSole && !box.materialized && c.slotCount <= 31);
          mPar = target.par;
          mRef = target.ref;
          mParInst = target.parInst;
          mBox = box;
          mParInstId = parInstId;
          mParSlot = parSlot;
          mBeforeInstId = beforeInstId;
          // If mounting into an already-empty container (e.g. <tbody>), detach it once to avoid double-reparenting through DocumentFragment!
          if (canStamp && !target.ref && target.par !== rootEl && !target.par.firstChild && target.par.parentNode) {
            mDetachedParent = target.par.parentNode;
            mDetachedNext = target.par.nextSibling;
            mDetachedParent.removeChild(target.par);
            mFrag = null;
            mDirectTarget = target.par;
          } else {
            mFrag = document.createDocumentFragment();
            mDirectTarget = mFrag;
          }
          if (canStamp) {
            sActive = true;
            sTid = tid;
            sTpl = c;
            sCap = 4;
            sTotal = 1;
            sCount = 1;
            const built = buildStampChunk(c, 4);
            sFrag = built.frag;
            sRowSlots = built.rowSlots;
            sPrevMask = new Int32Array(4);
            sCurMask = new Int32Array(4);
            sDirty = [];
            sCurInstId = instId;
            sCurRowIdx = 0;
            sCurSlots = sRowSlots[0];
            const inst = makeInst(instId, c, null, null, owner, gen, (curBatch << 3) | F_DETACHED | F_LAZY, box, -1, null);
            insts[instId] = inst;
            mKids = [inst];
          } else {
            const { dom, inst } = cloneInst(instId, tid, owner, gen, curBatch);
            inst.flags |= F_DETACHED;
            if (box) box.materialized = true;
            insts[instId] = inst;
            mDirectTarget.appendChild(dom);
            mKids = [inst];
          }
          break;
        }
        case 3: { // OP_MOUNT_PORTAL
          const instId = u(), tid = u(), targetSel = str(), owner = u(), gen = u();
          const { dom, inst } = cloneInst(instId, tid, owner, gen, curBatch);
          inst.flags |= F_PORTAL;
          insts[instId] = inst;
          const target = targetSel === "body" ? document.body : document.querySelector(targetSel);
          if (target) target.appendChild(dom);
          break;
        }
        case 4: { // OP_MOVE_INST
          flushMount();
          const instId = u(), parInstId = u(), parSlot = u(), beforeInstId = u();
          const inst = insts[instId];
          if (!inst) break;
          if (inst.box && !inst.box.materialized) materializeBox(inst.box);
          const target = resolveMountTarget(parInstId, parSlot, beforeInstId);
          if (target) {
            const dstBox = target.parInst ? getSlotBox(target.parInst, parSlot, target.par) : null;
            if (dstBox && !dstBox.materialized) materializeBox(dstBox);
            moveInstPreservingState(inst, target.par, target.ref);
            if (dstBox && inst.box !== dstBox) {
              inst.box = dstBox;
              inst.idx = dstBox.kids.length;
              dstBox.kids.push(inst);
            }
          }
          break;
        }
        case 5: { // OP_REMOVE_INST
          flushMount();
          removeInst(u());
          break;
        }
        case 6: { // OP_HOLE_TEXT
          const instId = u(), slotIdx = u(), off = u(), len = u();
          // Ultra-fast stamp path: write directly into pre-walked template slot!
          if (sActive && instId === sCurInstId) {
            const kind = sTpl.slotKinds[slotIdx];
            const dense = sTpl.slotMap[slotIdx];
            if (dense < 0) break;
            const node = sCurSlots[dense];
            const text = len ? allStr.slice(off, off + len) : "";
            if (kind === SK_TEXT) {
              node.nodeValue = text;
              sCurMask[sCurRowIdx] |= (1 << slotIdx);
              break;
            } else if (kind === SK_ATTR) {
              const nm = sTpl.slotNames[slotIdx];
              node.setAttribute(nm, text);
              sDirty.push([node, SK_ATTR, nm, sTpl.slotDefFlag[slotIdx]]);
              break;
            } else if (kind === SK_STYLE) {
              const nm = sTpl.slotNames[slotIdx];
              node.style.setProperty(nm, text);
              sDirty.push([node, SK_STYLE, nm, 0]);
              break;
            }
            // Non-stampable text kind (prop/rawtext/node): flush and fall through to materialized path.
            flushMount();
          }
          const inst = insts[instId];
          if (!inst) break;
          if (inst.flags & F_DETACHED) {
            if (sActive) flushMount();
          }
          const tpl = inst.tpl;
          const kind = tpl.slotKinds[slotIdx];
          const dense = tpl.slotMap[slotIdx];
          if (!kind || dense < 0) break;
          const slots = inst.slots || ensureSlots(inst);
          const node = slots && slots[dense];
          if (!node) break;
          const text = len ? allStr.slice(off, off + len) : "";
          if (kind === SK_TEXT) {
            node.nodeValue = text;
          } else if (kind === SK_ATTR) {
            node.setAttribute(tpl.slotNames[slotIdx], text);
          } else if (kind === SK_PROP) {
            deferredProps.push([node, tpl.slotNames[slotIdx], text]);
          } else if (kind === SK_STYLE) {
            node.style.setProperty(tpl.slotNames[slotIdx], text);
          } else if (kind === SK_RAWTEXT) {
            if (typeof node.value === "string") node.value = text;
            else node.textContent = text;
          } else if (kind === SK_CONTAINER) {
            node.textContent = text;
          } else if (kind === SK_NODE) {
            let tn = node.previousSibling;
            if (!tn || tn.nodeType !== 3 || tn.__btSlot !== slotIdx) {
              tn = document.createTextNode(text);
              tn.__btSlot = slotIdx;
              if (node.parentNode) node.parentNode.insertBefore(tn, node);
            } else {
              tn.nodeValue = text;
            }
          } else {
            throw new Error(`bite: text hole cannot bind to slot "${tpl.slotNames[slotIdx]}"`);
          }
          break;
        }
        case 7: { // OP_HOLE_FLAG
          const instId = u(), slotIdx = u(), on = !!bytes[p++];
          if (sActive && instId === sCurInstId) {
            const kind = sTpl.slotKinds[slotIdx];
            const dense = sTpl.slotMap[slotIdx];
            if (dense < 0) break;
            const def = !!sTpl.slotDefFlag[slotIdx];
            if (kind === SK_CLS) {
              if (on !== def) {
                const node = sCurSlots[dense];
                const nm = sTpl.slotNames[slotIdx];
                node.classList.toggle(nm, on);
                sDirty.push([node, SK_CLS, nm, def ? 1 : 0]);
              }
              break;
            } else if (kind === SK_ATTR) {
              if (on !== def) {
                const node = sCurSlots[dense];
                const nm = sTpl.slotNames[slotIdx];
                if (on) node.setAttribute(nm, "");
                else node.removeAttribute(nm);
                sDirty.push([node, SK_ATTR, nm, def ? 1 : 0]);
              }
              break;
            } else if (kind === SK_TEXT) {
              sCurSlots[dense].nodeValue = on ? "true" : "false";
              sCurMask[sCurRowIdx] |= (1 << slotIdx);
              break;
            }
            flushMount();
          }
          const inst = insts[instId];
          if (!inst) break;
          const tpl = inst.tpl;
          const kind = tpl.slotKinds[slotIdx];
          const dense = tpl.slotMap[slotIdx];
          if (!kind || dense < 0) break;
          const slots = inst.slots || ensureSlots(inst);
          const node = slots && slots[dense];
          if (!node) break;
          if (kind === SK_CLS) {
            if (on) node.classList.add(tpl.slotNames[slotIdx]);
            else if (node.className) node.classList.remove(tpl.slotNames[slotIdx]);
          } else if (kind === SK_ATTR) {
            if (on) node.setAttribute(tpl.slotNames[slotIdx], "");
            else node.removeAttribute(tpl.slotNames[slotIdx]);
          } else if (kind === SK_PROP) {
            deferredProps.push([node, tpl.slotNames[slotIdx], on]);
          } else if (kind === SK_TEXT) {
            node.nodeValue = on ? "true" : "false";
          } else if (kind === SK_NODE) {
            const s = on ? "true" : "false";
            let tn = node.previousSibling;
            if (!tn || tn.nodeType !== 3 || tn.__btSlot !== slotIdx) {
              tn = document.createTextNode(s);
              tn.__btSlot = slotIdx;
              if (node.parentNode) node.parentNode.insertBefore(tn, node);
            } else {
              tn.nodeValue = s;
            }
          } else {
            throw new Error(`bite: boolean flag cannot bind to slot "${tpl.slotNames[slotIdx]}"`);
          }
          break;
        }
        case 8: { // OP_HOLE_CLEAR
          const instId = u(), slotIdx = u();
          if (sActive && instId === sCurInstId) break;
          const inst = insts[instId];
          if (!inst) break;
          const tpl = inst.tpl;
          const kind = tpl.slotKinds[slotIdx];
          const dense = tpl.slotMap[slotIdx];
          if (!kind || dense < 0) break;
          const slots = inst.slots || ensureSlots(inst);
          const node = slots && slots[dense];
          if (!node) break;
          if (kind === SK_TEXT) {
            if (node.nodeValue) node.nodeValue = "";
            const raw = inst.extra && inst.extra.slotRaw;
            if (raw && raw[slotIdx]) {
              for (const n of raw[slotIdx]) n.remove();
              raw[slotIdx] = null;
            }
          } else if (kind === SK_CONTAINER) {
            node.textContent = "";
          } else if (kind === SK_NODE) {
            const tn = node.previousSibling;
            if (tn && tn.nodeType === 3 && tn.__btSlot === slotIdx) tn.remove();
            const raw = inst.extra && inst.extra.slotRaw;
            if (raw && raw[slotIdx]) {
              for (const n of raw[slotIdx]) n.remove();
              raw[slotIdx] = null;
            }
          } else if (kind === SK_ATTR) {
            node.removeAttribute(tpl.slotNames[slotIdx]);
          } else if (kind === SK_STYLE) {
            node.style.removeProperty(tpl.slotNames[slotIdx]);
          }
          break;
        }
        case 9: { // OP_HOLE_RAW_HTML
          if (sActive) flushMount();
          const instId = u(), slotIdx = u(), html = str();
          const inst = insts[instId];
          if (!inst) break;
          const tpl = inst.tpl;
          const kind = tpl.slotKinds[slotIdx];
          const anchor = getSlotNode(inst, slotIdx);
          if (kind !== SK_TEXT && kind !== SK_NODE && kind !== SK_CONTAINER) {
            throw new Error(`bite: raw_html requires a content node slot`);
          }
          if (inst.extra && inst.extra.slotRaw && inst.extra.slotRaw[slotIdx]) {
            for (const n of inst.extra.slotRaw[slotIdx]) n.remove();
            inst.extra.slotRaw[slotIdx] = null;
          }
          if (kind === SK_TEXT && anchor && anchor.nodeValue) anchor.nodeValue = "";
          if (html && anchor) {
            if (kind === SK_CONTAINER) {
              anchor.innerHTML = html;
            } else if (anchor.parentNode) {
              const t = document.createElement("template");
              t.innerHTML = html;
              const added = Array.from(t.content.childNodes);
              anchor.parentNode.insertBefore(t.content, anchor);
              const ex = ensureExtra(inst);
              if (!ex.slotRaw) ex.slotRaw = new Array(tpl.slotCount);
              ex.slotRaw[slotIdx] = added;
            }
          }
          break;
        }
        case 10: { // OP_HOLE_EVENT (cross-owner overrides and explicit unbinds)
          if (sActive) flushMount();
          const instId = u(), slotIdx = u(), owner = u(), gen = u(), active = !!bytes[p++];
          const inst = insts[instId];
          if (!inst) break;
          const tpl = inst.tpl;
          if (tpl.slotKinds[slotIdx] !== SK_EV) {
            throw new Error(`bite: event handler requires an on:<event> slot`);
          }
          const evName = tpl.slotNames[slotIdx];
          const el = findEventElement(inst, evName, slotIdx);
          if (el) {
            let m = state.evMap.get(el);
            if (active) {
              if (owner === inst.owner && gen === inst.gen) {
                if (m) m.delete(evName);
              } else {
                if (!m) { m = new Map(); state.evMap.set(el, m); }
                m.set(evName, { instId, slot: slotIdx, owner, gen });
              }
            } else {
              if (!m) { m = new Map(); state.evMap.set(el, m); }
              m.set(evName, null);
            }
          }
          break;
        }
        case 11: { // OP_HOLE_REF
          if (sActive) flushMount();
          const instId = u(), slotIdx = u(), refId = u();
          const inst = insts[instId];
          if (!inst) break;
          if (inst.tpl.slotKinds[slotIdx] !== SK_EL) {
            throw new Error(`bite: DomRef requires an element hole inside an opening tag`);
          }
          const el = getSlotNode(inst, slotIdx);
          if (el) {
            state.refs.set(refId, el);
            const ex = ensureExtra(inst);
            if (!ex.refIds) ex.refIds = [];
            ex.refIds.push(refId);
          }
          break;
        }
        case 12: { // OP_HOLE_BEH
          if (sActive) flushMount();
          const instId = u(), slotIdx = u(), kind = u(), argLo = u(), argHi = u();
          const inst = insts[instId];
          if (!inst) break;
          if (inst.tpl.slotKinds[slotIdx] !== SK_EL) {
            throw new Error(`bite: Behavior requires an element hole inside an opening tag`);
          }
          const el = getSlotNode(inst, slotIdx);
          if (el) el.dataset.biteBeh = `${kind}:${argLo}:${argHi}`;
          break;
        }
        case 13: { // OP_FOCUS
          flushMount();
          const refId = u(), preventScroll = !!bytes[p++];
          const el = state.refs.get(refId);
          if (el && typeof el.focus === "function") el.focus({ preventScroll });
          break;
        }
        case 14: { // OP_SPLICE_VALUE
          flushMount();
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
          flushMount();
          const refId = u(), start = u(), end = u();
          const el = state.refs.get(refId);
          if (el && typeof el.setSelectionRange === "function") {
            try { el.setSelectionRange(start, end); } catch {}
            state.lastSel.delete(el);
          }
          break;
        }
        case 16: { // OP_SET_SCROLL
          flushMount();
          const refId = u(), topPx = u(), leftPx = u();
          const el = state.refs.get(refId);
          if (el) { el.scrollTop = topPx; el.scrollLeft = leftPx; }
          break;
        }
        case 17: { // OP_QUERY
          flushMount();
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
          flushMount();
          const refId = u(), kind = bytes[p++], ms = u();
          runAnimation(state.refs.get(refId), kind, ms);
          break;
        }
        case 23: { // OP_POST_PARENT
          const tag = str(), payload = str();
          if (tag === "copy" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(payload).catch(() => {});
          }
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
        case 25: { // OP_CLEAR_SLOT (O(1) textContent = "" clear for sole-child list slots)
          const parInstId = u(), parSlot = u();
          if (mDirectTarget && (mParInstId !== parInstId || mParSlot !== parSlot)) {
            flushMount();
          }
          const parInst = insts[parInstId];
          if (!parInst) break;
          const tpl = parInst.tpl;
          const kind = tpl.slotKinds[parSlot];
          const slotNode = getSlotNode(parInst, parSlot);
          if (!kind || !slotNode) break;
          const box = parInst.extra && parInst.extra.slotBoxes && parInst.extra.slotBoxes[parSlot];
          const list = box && box.kids;
          let hasNewAttached = false;
          if (list) {
            for (let i = 0; i < list.length; i++) {
              const kid = list[i];
              if (kid && insts[kid.id] === kid && (kid.flags >>> 3) === curBatch) {
                hasNewAttached = true;
                break;
              }
            }
          }
          if (!hasNewAttached && (kind === SK_CONTAINER || tpl.slotSole[parSlot])) {
            if (list) {
              for (let i = 0; i < list.length; i++) {
                const kid = list[i];
                if (kid && insts[kid.id] === kid) releaseInstTree(kid);
              }
              box.kids = [];
              box.materialized = false;
            }
            if (kind === SK_CONTAINER) {
              slotNode.textContent = "";
            } else {
              const par = slotNode.parentNode;
              if (par) {
                par.textContent = "";
                par.appendChild(slotNode);
              }
            }
          } else if (list) {
            if (box && !box.materialized) materializeBox(box);
            const kept = [];
            for (let i = 0; i < list.length; i++) {
              const kid = list[i];
              if (!kid || insts[kid.id] !== kid) continue;
              if ((kid.flags >>> 3) === curBatch) kept.push(kid);
              else removeInstObj(kid);
            }
            box.kids = kept;
          }
          break;
        }
      }
    }

    flushMount();

    for (let i = 0; i < deferredProps.length; i++) {
      const [node, propName, val] = deferredProps[i];
      if (node[propName] !== val) node[propName] = val;
    }

    return (flags & FLAG_NEED_QUERY) ? queries : [];
  }

  function findEventBinding(el, evName) {
    const m = state.evMap.get(el);
    if (m && m.has(evName)) return m.get(evName);
    const attr = el.getAttribute && el.getAttribute("data-bt-e");
    if (!attr) return null;
    const prefix = evName + ":";
    let slotIdx = -1;
    if (attr.startsWith(prefix)) {
      const sp = attr.indexOf(" ", prefix.length);
      slotIdx = (sp < 0 ? attr.slice(prefix.length) : attr.slice(prefix.length, sp)) | 0;
    } else {
      const idx = attr.indexOf(" " + prefix);
      if (idx < 0) return null;
      const start = idx + 1 + prefix.length;
      const sp = attr.indexOf(" ", start);
      slotIdx = (sp < 0 ? attr.slice(start) : attr.slice(start, sp)) | 0;
    }
    let r = el;
    while (r && r !== document) {
      const id = r.__btInst;
      if (id) {
        const inst = state.insts[id];
        if (inst) return { instId: id, slot: slotIdx, owner: inst.owner, gen: inst.gen };
      }
      const pn = r.parentNode;
      const box = pn && pn.__btBox;
      if (box && !box.materialized) {
        let idx = 0;
        for (let s = r.previousSibling; s; s = s.previousSibling) idx++;
        const inst = box.kids[idx];
        if (inst && state.insts[inst.id] === inst) {
          inst.root = r;
          inst.flags &= ~F_LAZY;
          r.__btInst = inst.id;
          return { instId: inst.id, slot: slotIdx, owner: inst.owner, gen: inst.gen };
        }
      }
      r = pn;
    }
    return null;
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

  function stageFileList(files) {
    if (!files || !files.length) return "";
    const lines = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!f) continue;
      const tok = String(state.uploadSeq++);
      state.pendingUploads.set(tok, f);
      const safeName = String(f.name || "image.png").replace(/[\r\n|]/g, "_");
      const safeMime = String(f.type || "application/octet-stream").replace(/[\r\n|]/g, "");
      lines.push(`file:${tok}|${safeName}|${safeMime}|${f.size || 0}`);
    }
    return lines.join("\n");
  }

  function encodeChangePayload(el, overrideText) {
    let val = overrideText !== undefined ? overrideText : (el.value ?? "");
    if (overrideText === undefined && el.tagName === "INPUT" && el.type === "file") {
      val = stageFileList(el.files);
      try { el.value = ""; } catch {}
    }
    const txtBytes = TE.encode(val);
    const out = new Uint8Array(1 + txtBytes.length);
    out[0] = el.checked ? 1 : 0;
    out.set(txtBytes, 1);
    return out;
  }

  function encodeKeyPayload(ev) {
    const keyBytes = TE.encode(ev.key || "");
    const out = new Uint8Array(2 + keyBytes.length);
    const t = ev.target;
    const editing = !!(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable));
    out[0] = (ev.ctrlKey ? 1 : 0) | (ev.metaKey ? 2 : 0) | (ev.shiftKey ? 4 : 0) | (ev.altKey ? 8 : 0) | (editing ? 16 : 0);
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

  const EVENT_NAMES = [
    "click", "input", "beforeinput", "compositionend", "change", "submit", "keydown",
    "pointerdown", "pointermove", "pointerup", "pointercancel", "pointerover", "pointerout",
    "paste", "drop", "dragover",
  ];
  const listeners = new Map();

  function dispatchGlobalKey(ev) {
    const el = rootEl.querySelector("[data-bt-e*='globalkey:']") || document.body.querySelector("[data-bt-e*='globalkey:']");
    if (!el) return;
    const entry = findEventBinding(el, "globalkey");
    if (!entry) return;
    state.lastEventEl = el;
    dispatchDom(entry.owner, entry.gen, entry.instId, entry.slot, EV_KEY, encodeKeyPayload(ev), ev, "globalkey");
  }

  function dispatchDom(owner, gen, instId, slot, evKind, payload, ev, evName) {
    const t0 = opts.onTiming ? performance.now() : 0;
    runBatch((op, oc) => withIn(payload, (ip, il) =>
      state.ex.bite_event(
        state.handle,
        owner >>> 0,
        gen >>> 0,
        instId >>> 0,
        slot >>> 0,
        evKind >>> 0,
        ip, il, op, oc
      )
    ), ev, 0);
    if (opts.onTiming) {
      const syncMs = performance.now() - t0;
      requestAnimationFrame(() => opts.onTiming({ event: evName, syncMs, paintMs: performance.now() - t0 }));
    }
  }

  function handleDomEvent(evName, ev) {
    if (state.destroyed || state.reloading || state.crashed || !state.ex || !state.handle) return;
    let cur = ev.target;
    while (cur && cur !== document) {
      const entry = findEventBinding(cur, evName);
      if (entry) {
        let evKind = EV_NONE;
        let payload = EMPTY_BYTES;
        if (evName === "input" || evName === "beforeinput") {
          evKind = EV_INPUT;
          payload = encodeInputPayload(cur, !!ev.isComposing, ev.inputType || "");
        } else if (evName === "compositionend") {
          evKind = EV_COMPOSITION_END;
          payload = encodeCompEndPayload(cur);
        } else if (evName === "change") {
          evKind = EV_CHANGE;
          payload = encodeChangePayload(cur);
        } else if (evName === "paste") {
          const files = ev.clipboardData && ev.clipboardData.files;
          if (!files || !files.length) { cur = cur.parentNode; continue; }
          ev.preventDefault();
          evKind = EV_CHANGE;
          payload = encodeChangePayload(cur, stageFileList(files));
        } else if (evName === "drop") {
          const files = ev.dataTransfer && ev.dataTransfer.files;
          if (!files || !files.length) { cur = cur.parentNode; continue; }
          ev.preventDefault();
          evKind = EV_CHANGE;
          payload = encodeChangePayload(cur, stageFileList(files));
        } else if (evName === "dragover") {
          ev.preventDefault();
          return;
        } else if (evName === "keydown") {
          evKind = EV_KEY;
          payload = encodeKeyPayload(ev);
        } else if (evName.startsWith("pointer")) {
          evKind = EV_POINTER;
          payload = encodePointerPayload(ev);
        } else if (evName === "submit") {
          ev.preventDefault();
        }
        state.lastEventEl = cur;
        dispatchDom(entry.owner, entry.gen, entry.instId, entry.slot, evKind, payload, ev, evName);
        if (evName === "keydown" && !ev.defaultPrevented) {
          dispatchGlobalKey(ev);
        }
        return;
      }
      cur = cur.parentNode;
    }
    if (evName === "keydown" && !ev.defaultPrevented) {
      dispatchGlobalKey(ev);
      return;
    }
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

  function onScrollCapture(ev) {
    if (state.destroyed || state.reloading || state.crashed || !state.ex || !state.handle) return;
    const el = ev.target;
    if (!el || el === document) return;
    if (!findEventBinding(el, "scroll")) return;
    state.scrollPending.add(el);
    if (!state.scrollRaf) {
      state.scrollRaf = requestAnimationFrame(() => {
        state.scrollRaf = 0;
        const els = Array.from(state.scrollPending);
        state.scrollPending.clear();
        for (const target of els) {
          if (state.destroyed || state.reloading || state.crashed) break;
          const entry = findEventBinding(target, "scroll");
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
    const entry = findEventBinding(el, "select");
    if (!entry) return;
    const key = `${el.selectionStart ?? 0}:${el.selectionEnd ?? 0}`;
    if (state.lastSel.get(el) === key) return;
    state.lastSel.set(el, key);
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
      if (state.insts[i] && (state.insts[i].flags & F_PORTAL)) removeInst(i);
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
        ensureOut(16384);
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
