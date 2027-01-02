// Browser side of Bite's WASM protocol. Templates compile into cloneable DOM
// and small slot walks. mountModule owns the module heap and listeners, applies
// each binary update batch, then reports events, async results and layout back
// to the module. connectHmr listens for development server updates.
const MAGIC = 0x504f5442; // "BTOP"
const FLAG_PREVENT_DEFAULT = 1;
const FLAG_STOP_PROPAGATION = 2;
const FLAG_NEED_QUERY = 4;
const FLAG_VIEW_TRANSITION = 8;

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
const ASYNC_JS_DATA = 5;
const ASYNC_JS_DONE = 6;
const ASYNC_JS_ERROR = 7;

// Each slot kind selects how to write its value in applyOps.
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
const SOLE = 1;
const LEADING_WS = 2;

// Instance bitflags packed with batch id: `(batch << 3) | flags`.
const F_DETACHED = 1;
const F_PORTAL = 2;
const F_LAZY = 4;

// Walk codes above these four store the current node at index (code - 4).
const WALK_FIRST = 0;
const WALK_NEXT = 1;
const WALK_PUSH = 2;
const WALK_POP_NEXT = 3;

const EMPTY_BYTES = new Uint8Array(0);
const RAW_TAGS = new Set("textarea title style script".split(" "));
const STRUCT_TAGS = new Set("TBODY THEAD TFOOT TABLE TR COLGROUP SELECT".split(" "));
const TD = new TextDecoder("utf-8", { ignoreBOM: true });
const TE = new TextEncoder();
const WALK_STACK = new Array(32);
const BAD_ATTR = /^(on|srcdoc$)/i;
const URL_ATTR = /^((xlink:)?href|src|(form)?action|data|poster|cite)$/i;
const safeUrl = (v) => {
  const m = /^([^:/?#]+):/.exec(String(v).replace(/[\u0000-\u0020\u007f]+/g, ""));
  return !m || /^(https?|mailto|tel|blob)$/i.test(m[1]);
};
const fail = (m) => { throw new Error("bite: " + m); };
const dvOf = (b, n = b.byteLength) => new DataView(b.buffer, b.byteOffset, n);
const ERR_CSS = "background:#321820;color:#fda4af;border:1px solid #692e3f;";
const px10 = (v) => Math.round((v || 0) * 10);
const clearMap = (m, fn) => { for (const v of m.values()) fn(v); m.clear(); };
function decodeBigI64(bytes, p, lo, s) {
  let big = BigInt(lo), bs = BigInt(s), b;
  do { b = bytes[p++]; big |= BigInt(b & 127) << bs; bs += 7n; } while (b & 128);
  return [String((big & 1n) ? -((big >> 1n) + 1n) : (big >> 1n)), p];
}
const mk = (tag, css, text) => {
  const e = document.createElement(tag);
  if (css) e.style.cssText = css;
  if (text) e.textContent = text;
  return e;
};

// Read directives before HTML parsing can lowercase property names or discard
// repeated attributes. Give each element with a binding a temporary marker;
// event tokens stay on the element for delegation and need no per-clone slot.
// The browser still parses the markup and decides the final tree structure.
function compileTemplate(rawHtml) {
  const parts = rawHtml.split("\x01");
  const holeCount = parts.length - 1;
  const slotKinds = new Uint8Array(holeCount);
  const slotNames = new Array(holeCount).fill("");
  const slotSole = new Uint8Array(holeCount);
  const slotTop = new Uint8Array(holeCount);
  const slotDefFlag = new Uint8Array(holeCount);
  const elemSlots = [];
  const directives = { "on:": SK_EV, "prop:": SK_PROP, "class:": SK_CLS, "style:": SK_STYLE };
  let out = "", tag = "", quote = "", rawClose = "";
  let nameEnd, bindings, events;

  // Keep the opening tag position even in raw text. A textarea or title
  // cannot contain an anchor comment: its hole targets the element itself.
  const mark = (slot) => {
    if (!bindings) {
      const marker = ` data-bt-m="${elemSlots.length}"`;
      out = out.slice(0, nameEnd) + marker + out.slice(nameEnd);
      bindings = [];
      elemSlots.push(bindings);
    }
    bindings.push(slot);
  };

  for (let p = 0; p < parts.length; p++) {
    const chunk = parts[p];
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      if (rawClose) {
        out += ch;
        if (ch === ">" && out.slice(-rawClose.length).toLowerCase() === rawClose) rawClose = "";
        continue;
      }
      if (!tag) {
        if (ch === "<") {
          const m = /^<([a-zA-Z][a-zA-Z0-9:-]*|\/)/.exec(chunk.slice(i));
          if (m) {
            tag = m[1].toLowerCase();
            nameEnd = out.length + m[0].length;
            bindings = events = null;
          }
        }
      } else if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        if (events) {
          const marker = ` data-bt-e="${events.join(" ")}"`;
          out = out.slice(0, nameEnd) + marker + out.slice(nameEnd);
        }
        if (!out.endsWith("/") && RAW_TAGS.has(tag)) rawClose = `</${tag}>`;
        tag = "";
      }
      out += ch;
    }
    if (p === holeCount) break;
    if (rawClose) {
      slotKinds[p] = SK_RAWTEXT;
      mark(p);
    } else if (!tag) {
      slotKinds[p] = SK_NODE;
      out += `<!--bt:${p}-->`;
    } else {
      const m = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(["']?)$/.exec(out);
      if (!m) {
        if (quote) fail('partial interpolation inside quoted attribute — write attr=${"..."} instead');
        slotKinds[p] = SK_EL;
        mark(p);
        continue;
      }
      out = out.slice(0, -m[0].length);
      if (m[2] && parts[p + 1].startsWith(m[2])) {
        parts[p + 1] = parts[p + 1].slice(1);
        quote = "";
      }
      const prefix = m[1].slice(0, m[1].indexOf(":") + 1);
      const kind = directives[prefix] || SK_ATTR;
      const name = kind === SK_ATTR ? m[1] : m[1].slice(prefix.length);
      if ((kind === SK_ATTR || kind === SK_PROP) && (BAD_ATTR.test(name) || (kind === SK_PROP && /^(inner|outer)html$/i.test(name)))) {
        fail(`blocked ${kind === SK_PROP ? "prop" : "attribute"} "${name}"`);
      }
      slotKinds[p] = kind;
      slotNames[p] = kind === SK_EV ? name.toLowerCase() : name;
      if ((kind === SK_ATTR || kind === SK_PROP) && URL_ATTR.test(name)) slotDefFlag[p] = 2;
      if (kind === SK_EV) {
        (events ??= []).push(`${slotNames[p]}:${p}`);
      } else mark(p);
    }
  }

  const tpl = document.createElement("template");
  tpl.innerHTML = out;
  const nodeSlots = new Map();
  const lastNeeded = new Map();
  const whitespace = node => node.nodeType === 3 && /^[\t\n\f\r ]+$/.test(node.data);

  // Preserve parser-sensitive table and select structure. A sole content
  // hole can use the container directly; a mixed one keeps its comment as
  // an insertion point. Elsewhere a live Text node handles scalar updates.
  // Record the last useful child while unwinding to skip static subtrees.
  const prepare = (parent) => {
    let next;
    for (let node = parent.firstChild; node; node = next) {
      next = node.nextSibling;
      if (node.nodeType === 1) {
        const marker = node.getAttribute("data-bt-m");
        if (marker !== null) {
          node.removeAttribute("data-bt-m");
          const slots = elemSlots[marker];
          if (slots) {
            nodeSlots.set(node, slots);
            for (const i of slots) {
              if (slotKinds[i] === SK_CLS && node.classList.contains(slotNames[i])) slotDefFlag[i] |= 1;
              if (slotKinds[i] === SK_ATTR && node.hasAttribute(slotNames[i])) slotDefFlag[i] |= 1;
            }
          }
        }
        if (node.firstChild) prepare(node);
      } else if (node.nodeType === 8 && node.data.startsWith("bt:")) {
        const i = node.data.slice(3) | 0;
        const structural = STRUCT_TAGS.has(parent.tagName);
        if (parent === tpl.content) slotTop[i] = 1;
        const prev = node.previousSibling;
        if (parent.nodeType === 1 && (!prev || (!prev.previousSibling && whitespace(prev))) &&
            (!next || (!next.nextSibling && whitespace(next)))) {
          slotSole[i] = prev ? SOLE | LEADING_WS : SOLE;
        }
        if (structural && !prev && !next && parent.nodeType === 1) {
          node.remove();
          slotKinds[i] = SK_CONTAINER;
          const slots = nodeSlots.get(parent) || [];
          slots.push(i);
          nodeSlots.set(parent, slots);
          continue;
        }
        if (!structural) {
          const text = document.createTextNode("");
          node.replaceWith(text);
          node = text;
          slotKinds[i] = SK_TEXT;
        }
        nodeSlots.set(node, [i]);
      }
      if (nodeSlots.has(node) || lastNeeded.has(node)) lastNeeded.set(parent, node);
    }
  };
  prepare(tpl.content);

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

  // Descend only as far as the last needed sibling. Push a branch point
  // only when the walk must return for another sibling. This keeps cloning
  // off childNodes and avoids parent lookups for the final branch.
  const ops = [];
  const emitWalk = (node, moreSiblings) => {
    const slots = nodeSlots.get(node);
    if (slots) for (const i of slots) ops.push(4 + slotMap[i]);
    const last = lastNeeded.get(node);
    if (!last) return false;
    if (moreSiblings) ops.push(WALK_PUSH);
    ops.push(WALK_FIRST);
    for (let c = node.firstChild; c; c = c.nextSibling) {
      const pushed = emitWalk(c, c !== last);
      if (c === last) break;
      ops.push(pushed ? WALK_POP_NEXT : WALK_NEXT);
    }
    return moreSiblings;
  };
  emitWalk(walkRoot, false);

  return {
    tpl,
    singleRoot,
    rootEl,
    slotKinds,
    slotNames,
    slotSole,
    slotTop,
    slotDefFlag,
    slotMap,
    slotCount: holeCount,
    activeCount,
    walkOps: new Int32Array(ops),
  };
}

// Replay the compiled walk against a clone. Its result has one entry for
// each non-event slot. Clear popped stack entries so a previous walk cannot
// keep a detached subtree alive after the corresponding instance is gone.
function runWalk(root, { walkOps, activeCount }) {
  if (!activeCount) return null;
  const slots = new Array(activeCount);
  let cur = root;
  let sp = 0;
  const len = walkOps.length;
  for (let i = 0; i < len; i++) {
    const op = walkOps[i];
    if (op === WALK_FIRST) cur = cur.firstChild;
    else if (op === WALK_NEXT) cur = cur.nextSibling;
    else if (op === WALK_PUSH) WALK_STACK[sp++] = cur;
    else if (op === WALK_POP_NEXT) {
      cur = WALK_STACK[--sp].nextSibling;
      WALK_STACK[sp] = null;
    } else slots[op - 4] = cur;
  }
  return slots;
}

// Native text controls expose a selection offset but no caret rectangle.
// Lay out the prefix in an invisible mirror with matching font and wrapping,
// marking the next character (or a zero-width space at the end). Translate
// back to the control's viewport and subtract its internal scroll offsets.
function measureCaretRect(el) {
  const rect = el.getBoundingClientRect();
  if (el.tagName !== "TEXTAREA" && el.tagName !== "INPUT") {
    return [rect.left, rect.top, 2, Math.max(16, rect.height)];
  }
  const pos = el.selectionEnd ?? el.selectionStart ?? 0;
  const cs = getComputedStyle(el);
  const div = mk("div", "position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none;overflow:hidden;");
  const props = "boxSizing width paddingTop paddingRight paddingBottom paddingLeft borderTopWidth borderRightWidth borderBottomWidth borderLeftWidth fontFamily fontSize fontWeight fontStyle letterSpacing lineHeight textTransform textIndent tabSize whiteSpace wordWrap overflowWrap".split(" ");
  for (const k of props) div.style[k] = cs[k];
  div.style.whiteSpace = el.tagName === "INPUT" ? "pre" : "pre-wrap";
  div.textContent = el.value.slice(0, pos);
  const span = mk("span", 0, el.value.slice(pos, pos + 1) || "\u200b");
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

// A parked portal leaves just its marker in the live tree. A boundary's
// top-level siblings change as body and fallback switch, so enumerate its
// current range rather than the nodes that existed at template clone time.
function liveNodes(inst) {
  if (!inst) return null;
  if (inst.extra?.parkPh) return [inst.extra.parkPh];
  if (inst.root) return [inst.root];
  if (inst.extra?.isBoundary && inst.slots) {
    const a = inst.slots[inst.tpl.slotMap[0]];
    const c = inst.slots[inst.tpl.slotMap[2]];
    if (a && c && a.parentNode) {
      const out = [];
      for (let n = a; n; n = n.nextSibling) {
        out.push(n);
        if (n === c) break;
      }
      return out;
    }
  }
  return inst.extra?.topNodes;
}

// Native moveBefore preserves browser state but can reject moves between
// disconnected trees. Fall back per node for fragments and older browsers.
// insertBefore can blur an editor, so save its selection before removing it
// and restore focus without scrolling only if the browser actually lost it.
function moveInstPreservingState(inst, par, ref) {
  const nodes = liveNodes(inst);
  if (!nodes) return;
  let focused, start, end, direction;
  for (const n of nodes) {
    if (par.moveBefore) {
      try { par.moveBefore(n, ref); continue; } catch {}
    }
    const active = document.activeElement;
    if (active && n.contains(active)) {
      focused = active;
      start = active.selectionStart;
      end = active.selectionEnd;
      direction = active.selectionDirection || "none";
    }
    par.insertBefore(n, ref);
  }
  if (focused && document.activeElement !== focused) {
    focused.focus?.({ preventScroll: true });
    if (typeof start === "number") {
      try { focused.setSelectionRange(start, end, direction); } catch {}
    }
  }
}

function pathOf(url) {
  return url.pathname + url.search + url.hash;
}

function setFlag(node, kind, name, on) {
  if (kind === SK_CLS) node.classList.toggle(name, on);
  else if (on) node.setAttribute(name, "");
  else node.removeAttribute(name);
}

const reducedMotion = () => !!matchMedia?.("(prefers-reduced-motion: reduce)").matches;

let vtSeq = 0;
function runViewTransition(name, update) {
  if (!document.startViewTransition || reducedMotion()) {
    update();
    return;
  }
  const seq = ++vtSeq;
  const doc = document.documentElement;
  if (name) doc.dataset.transition = name;
  else delete doc.dataset.transition;
  const vt = document.startViewTransition(update);
  vt.ready.catch(() => {});
  vt.updateCallbackDone.catch(() => {});
  vt.finished.catch(() => {}).finally(() => {
    if (seq === vtSeq) delete doc.dataset.transition;
  });
}

function peekTransition(bytes) {
  if (bytes.byteLength < 17 || bytes[16] !== 28) return "";
  const dv = dvOf(bytes, 16);
  const opsEnd = 16 + dv.getUint32(8, true);
  const strLen = dv.getUint32(12, true);
  if (!strLen) return "";
  let p = 17;
  const u = () => {
    let v = 0, s = 0, b;
    do { b = bytes[p++]; v |= (b & 127) << s; s += 7; } while (b & 128);
    return v >>> 0;
  };
  const off = u(), len = u();
  return len ? TD.decode(bytes.subarray(opsEnd, opsEnd + strLen)).slice(off, off + len) : "";
}

// A mount owns one WASM handle at a time. Its document listeners survive a
// hot reload, while templates, DOM instances, outstanding requests and output
// memory belong to the current module. destroy() ends both lifetimes.
export async function mountModule(url, rootEl, opts = {}) {
  const listeners = new AbortController();
  let lastUrl = pathOf(location);
  let batchSeq = 0;
  let reloadSeq = 0;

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
    refBinds: new Map(),
    aborts: new Map(),
    sources: new Map(),
    timers: new Map(),
    pendingUploads: new Map(),
    headGroups: new Map(),
    headNodes: [],
    headTitle: null,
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
      const el = mk("div", `position:fixed;right:14px;bottom:14px;z-index:9999;max-width:420px;padding:10px 14px;border-radius:10px;${isError ? ERR_CSS : "background:#151a25;color:#eef2fa;border:1px solid #4d6491;"}font:13px/1.45 system-ui,sans-serif;box-shadow:0 10px 28px rgb(0 0 0 / 0.45)`);
      el.className = "BiteNotice";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
      state.noticeEl = el;
    }
    state.noticeEl.textContent = msg;
    state.noticeEl.hidden = false;
    clearTimeout(state.noticeEl.__t);
    state.noticeEl.__t = setTimeout(() => { if (state.noticeEl) state.noticeEl.hidden = true; }, 4500);
  }

  // A trap leaves the module unsafe to call, including its state exporter.
  // Offer only a previously copied snapshot or a fresh boot. Render the
  // exception as text so even a malformed module cannot inject error markup.
  function showCrashBanner(err) {
    state.crashed = true;
    const msg = String(err && (err.stack || err.message) || err);
    if (opts.onCrash) opts.onCrash(msg);
    const wrap = mk("section", `max-width:640px;margin:24px auto;padding:18px;border-radius:12px;${ERR_CSS}font:14px/1.5 system-ui,sans-serif;`);
    wrap.className = "BiteCrash";
    wrap.setAttribute("role", "alert");
    const h = mk("h2", "margin:0 0 8px", "WASM module trapped");
    const pre = mk("pre", "margin:0 0 12px;padding:10px;border-radius:8px;background:#1a0d12;color:#ffd4dc;overflow:auto;font:12.5px/1.45 ui-monospace,monospace;", msg);
    const row = mk("div", "display:flex;gap:10px;flex-wrap:wrap;");
    const button = (label, restore) => {
      const b = mk("button", 0, label);
      b.type = "button";
      b.className = restore ? "Button" : "Button ghost";
      b.onclick = () => {
        state.crashed = false;
        if (!restore) state.lastGoodSnap = null;
        boot(state.url, state.lastGoodSnap);
      };
      row.appendChild(b);
    };
    if (state.lastGoodSnap?.length) button("Restore last snapshot", true);
    button("Clean reset", false);
    wrap.append(h, pre, row);
    rootEl.replaceChildren(wrap);
  }

  function ensureOut(need) {
    if (need <= state.outCap && state.outPtr) return;
    if (state.outPtr) state.ex.blood_free(state.outPtr, state.outCap);
    state.outCap = Math.max(16384, state.outCap * 2, need);
    state.outPtr = state.ex.blood_alloc(state.outCap, 16) >>> 0;
  }

  // The WASM caller borrows its input only for the synchronous export call.
  // Allocate first, then construct the view: growing linear memory during
  // allocation can detach an earlier buffer. Empty input needs no allocation.
  function withIn(bytes, fn) {
    const n = bytes.length;
    const p = n ? (state.ex.blood_alloc(n, 16) >>> 0) : 0;
    if (n) new Uint8Array(state.ex.memory.buffer, p, n).set(bytes);
    try { return fn(p, n); } finally { if (p) state.ex.blood_free(p, n); }
  }

  function ready() {
    return !state.destroyed && !state.crashed && !state.reloading && state.ex && state.handle;
  }

  // An oversized result is a capacity request, not permission to replay
  // the event. Read the pending batch with bite_flush after growing. Only a
  // snapshot can retry its original export. Copy before DOM callbacks can
  // reenter the host, reuse this buffer or grow the module's memory.
  function readOutput(call, retry) {
    ensureOut(16384);
    let n = call(state.outPtr, state.outCap) >>> 0;
    if (n > state.outCap) {
      ensureOut(n);
      n = retry(state.outPtr, state.outCap) >>> 0;
    }
    return n ? new Uint8Array(state.ex.memory.buffer, state.outPtr, n).slice() : EMPTY_BYTES;
  }

  const hostCall = (op, op_ = 0, oc = 0, ip = 0, il = 0, a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0) =>
    Number(state.ex.bite_call(op, state.handle, a0, a1, a2, a3, a4, ip, il, op_, oc));
  const flush = (op, oc) => hostCall(2, op, oc);

  // Apply all writes before measuring layout. The resume export can request
  // another measurement. The runtime limits how many follow each other, so a
  // layout feedback loop cannot trap an event inside this handler forever.
  let pendingApply = null;
  const flushPending = () => {
    const fn = pendingApply;
    pendingApply = null;
    fn?.();
  };

  function runBatch(call, domEv = null, skipTransition = false) {
    if (!ready()) return;
    if (!skipTransition && pendingApply) flushPending();
    const ex = state.ex;
    try {
      const copy = readOutput(call, flush);
      if (!copy.length) return;
      // A view transition applies later. After a hot reload, the changes belong to a closed module.
      const apply = () => {
        if (!ready() || state.ex !== ex) return;
        try {
          const queries = applyOps(copy, domEv);
          if (queries.length) {
            const resBuf = runMeasureQueries(queries);
            runBatch((op, oc) => withIn(resBuf, (ip, il) =>
              hostCall(4, op, oc, ip, il)
            ), domEv, true);
          }
        } catch (err) {
          showCrashBanner(err);
        }
      };
      if (!skipTransition && copy.byteLength >= 16) {
        const flags = dvOf(copy, 16).getUint32(4, true);
        if (flags & FLAG_VIEW_TRANSITION) {
          if (flags & FLAG_PREVENT_DEFAULT) domEv?.preventDefault?.();
          if (flags & FLAG_STOP_PROPAGATION) domEv?.stopPropagation?.();
          pendingApply = apply;
          runViewTransition(peekTransition(copy), flushPending);
          return;
        }
      }
      apply();
    } catch (err) {
      showCrashBanner(err);
    }
  }

  function deliverAsync(reqId, kind, status, data) {
    if (!ready()) return;
    const bytes = toBytes(data);
    runBatch((op, oc) => withIn(bytes, (ip, il) =>
      hostCall(5, op, oc, ip, il, reqId, kind, status)
    ));
  }

  // Register before decoding later operations. An abort in this same batch
  // must cancel a deferred bridge call before its handler starts. Fire-and-
  // forget calls have a signal for the adapter but no request to track.
  function startRequest(id) {
    const ac = new AbortController();
    if (id) {
      state.aborts.get(id)?.abort();
      state.aborts.set(id, ac);
    }
    return ac;
  }

  // IDs can be reused after cancellation, so compare the actual source or
  // controller on every asynchronous continuation. EventSource reconnects
  // itself: report a temporary outage as data and close only on terminal error.
  // Fetch streams deliver chunks as they arrive, then one final completion.
  function startFetch(rid, methodCode, url, body) {
    if (methodCode === 5) {
      state.sources.get(rid)?.close();
      const es = new EventSource(url);
      state.sources.set(rid, es);
      es.onopen = () => {
        if (state.sources.get(rid) === es) deliverAsync(rid, ASYNC_DATA, 204);
      };
      es.onmessage = (ev) => {
        if (state.sources.get(rid) === es) deliverAsync(rid, ASYNC_DATA, 200, (ev.data || "") + "\n");
      };
      es.onerror = () => {
        if (state.sources.get(rid) !== es) return;
        if (es.readyState === EventSource.CLOSED) {
          state.sources.delete(rid);
          deliverAsync(rid, ASYNC_ERROR, 0, "SSE closed");
        } else if (es.readyState === EventSource.CONNECTING) {
          deliverAsync(rid, ASYNC_DATA, 503);
        }
      };
      return;
    }

    const ac = startRequest(rid);
    const method = ["GET", "POST", "PUT", "DELETE"][methodCode] || "GET";
    const init = { method, signal: ac.signal, credentials: "same-origin" };
    if (method !== "GET" && body) {
      if (body.startsWith("@upload:")) {
        const tok = body.slice(8);
        const file = state.pendingUploads.get(tok);
        state.pendingUploads.delete(tok);
        if (!file) {
          state.aborts.delete(rid);
          deliverAsync(rid, ASYNC_ERROR, 400, "Missing upload file");
          return;
        }
        init.body = file;
        init.headers = {
          "Content-Type": file.type || "application/octet-stream",
          "X-Filename": encodeURIComponent(file.name || "upload"),
        };
      } else {
        init.body = body;
        const t = body.trimStart()[0];
        init.headers = { "Content-Type": (t === "{" || t === "[" ? "application/json" : "text/plain") + "; charset=utf-8" };
      }
    }

    const finish = (kind, status, data) => {
      if (state.aborts.get(rid) !== ac) return;
      state.aborts.delete(rid);
      if (!ac.signal.aborted) deliverAsync(rid, kind, status, data);
    };
    fetch(url, init).then(async (res) => {
      if (state.aborts.get(rid) !== ac) return;
      if (res.ok && methodCode === 4 && res.body?.getReader) {
        const reader = res.body.getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (state.aborts.get(rid) !== ac) {
            try { await reader.cancel(); } catch {}
            return;
          }
          if (value?.byteLength) deliverAsync(rid, ASYNC_DATA, res.status, value);
          if (done) break;
        }
        finish(ASYNC_DONE, res.status);
      } else {
        finish(res.ok ? ASYNC_DONE : ASYNC_ERROR, res.status, new Uint8Array(await res.arrayBuffer()));
      }
    }).catch((err) => {
      finish(ASYNC_ERROR, 0, err?.message || err);
    });
  }

  // Each response has the request ID and six signed tenths-of-a-pixel
  // values. Missing elements still get a zero rectangle. Viewport queries
  // report both the visible area and the layout size for keyboard handling.
  function runMeasureQueries(queries) {
    const out = new Uint8Array(4 + queries.length * 28);
    const dv = dvOf(out);
    dv.setUint32(0, queries.length, true);
    let off = 4;
    for (const { id, kind, refId } of queries) {
      const el = kind === 4 ? state.lastEventEl : state.refs.get(refId);
      let values = [];
      if (kind === 3) {
        const vv = window.visualViewport;
        const { innerWidth, innerHeight } = window;
        values = [vv?.offsetLeft, vv?.offsetTop, vv?.width ?? innerWidth, vv?.height ?? innerHeight, innerWidth, innerHeight];
      } else if (kind === 2 && el) {
        values = measureCaretRect(el);
      } else if (el?.getBoundingClientRect) {
        const r = el.getBoundingClientRect();
        values = [r.left, r.top, r.width, r.height];
        if (kind === 1) values.push(el.scrollTop, el.scrollHeight);
      }
      dv.setUint32(off, id, true);
      for (let i = 0; i < values.length; i++) dv.setInt32(off + 4 + i * 4, px10(values[i]), true);
      off += 28;
    }
    return out;
  }

  let webBridge, webBridgeLoading;

  function toBytes(val) {
    if (val == null) return EMPTY_BYTES;
    if (val instanceof Uint8Array) return val;
    if (val instanceof ArrayBuffer) return new Uint8Array(val);
    if (ArrayBuffer.isView(val)) return new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
    return TE.encode(String(val));
  }

  // Already loaded adapters must run in the event turn, after refs and
  // properties are ready but while the browser still grants user activation.
  // Only the first web import and asynchronous results require a wait. Queue
  // replies so a synchronous emit cannot reenter WASM in the middle of a batch.
  async function runJsCall(reqId, refId, name, data, ac) {
    const { signal } = ac;
    if (signal.aborted) return;
    const reply = (kind, payload) => {
      if (!reqId || signal.aborted || state.aborts.get(reqId) !== ac) return;
      if (kind !== ASYNC_JS_DATA) state.aborts.delete(reqId);
      const bytes = toBytes(payload);
      queueMicrotask(() => {
        if (signal.aborted) return;
        if (kind === ASYNC_JS_ERROR) ac.abort();
        deliverAsync(reqId, kind, 0, bytes);
      });
    };
    const fail = err => reply(ASYNC_JS_ERROR, String(err?.message || err));
    try {
      const b = opts.bridge;
      let fn = b?.[name] ?? b?.bridge?.[name] ?? b?.default?.[name];
      if (typeof fn !== "function" && name.startsWith("web.")) {
        if (!webBridge) {
          const mod = await (webBridgeLoading ??= import(new URL("./bite-web.js", import.meta.url)));
          webBridge = mod.bridge || mod.default || mod;
          if (signal.aborted) return;
        }
        fn = webBridge[name];
      }
      if (typeof fn !== "function") return fail(`bite: unknown JS bridge "${name}"`);
      let result = fn({
        reqId, data, signal, fail,
        el: refId ? state.refs.get(refId) || null : null,
        emit: payload => reply(ASYNC_JS_DATA, payload),
        wasm: { memory: state.ex?.memory, exports: state.ex },
      });
      if (result?.then) result = await result;
      if (typeof result !== "function") return reply(ASYNC_JS_DONE, result);

      // A function means the resource stays live until cancellation. A slow
      // adapter can finish setting up after its element has already unmounted.
      const cleanup = () => { try { result(); } catch {} };
      if (signal.aborted) cleanup();
      else signal.addEventListener("abort", cleanup, { once: true });
    } catch (err) {
      fail(err);
    }
  }

  // Several slots can attach to one element under the same ID. The last
  // unbind releases that element, but must not clear a newer binding if a
  // replacement mounted before its predecessor was removed.

  function unbindRefSlot(inst, slot) {
    const rs = inst.extra?.refSlots;
    const prev = rs?.[slot];
    if (!prev) return;
    rs[slot] = null;
    const [id, el] = prev;
    const entry = state.refBinds.get(id);
    if (entry && entry[0] === el && --entry[1] <= 0) {
      state.refBinds.delete(id);
      if (state.refs.get(id) === el) state.refs.delete(id);
    }
  }

  function bindRefSlot(inst, slot, id, el) {
    unbindRefSlot(inst, slot);
    if (!id || !el) return;
    const rs = ensureExtra(inst).refSlots ??= [];
    rs[slot] = [id, el];
    const entry = state.refBinds.get(id);
    if (entry && entry[0] === el) entry[1]++;
    else state.refBinds.set(id, [el, 1]);
    state.refs.set(id, el);
  }

  // Move the body and its insertion anchor into a detached fragment. Child
  // updates can still target that anchor while the fallback is visible. A
  // portal has no boundary anchors in its remote parent, so leave a temporary
  // marker there to preserve its position until the body becomes visible.
  function parkInst(inst, hidden) {
    if (!inst) return;
    const ex = ensureExtra(inst);
    if (hidden === !!ex.parked) return;
    if (!hidden) {
      if (ex.parkPh) ex.parkPh.replaceWith(ex.parked);
      else getSlotNode(inst, 0).after(ex.parked);
      ex.parked = ex.parkPh = null;
      return;
    }
    const frag = document.createDocumentFragment();
    if (inst.flags & F_PORTAL) {
      const nodes = liveNodes(inst);
      if (!nodes?.[0]?.parentNode) return;
      ex.parkPh = document.createComment("");
      nodes[0].before(ex.parkPh);
      for (const n of nodes) frag.appendChild(n);
    } else {
      ex.isBoundary = true;
      const marker = getSlotNode(inst, 0), end = getSlotNode(inst, 1);
      if (!marker || !end) return;
      while (marker.nextSibling) {
        if (frag.appendChild(marker.nextSibling) === end) break;
      }
    }
    ex.parked = frag;
  }

  // Ordinary single-root rows need none of these tables. Allocate them only
  // for fragments, raw markup, nested child lists or explicit DOM references.
  function ensureExtra(inst) {
    return inst.extra ??= { topNodes: null, slotRaw: null, slotBoxes: null, refSlots: null };
  }

  // A box associates an owner's list hole with its children. Before any move
  // or removal their positions also identify DOM rows, so a bulk clone can
  // defer creating JS node wrappers and per-row slot arrays until first use.
  function getSlotBox(parInst, parSlot, parEl) {
    const boxes = ensureExtra(parInst).slotBoxes ??= new Array(parInst.tpl.slotCount);
    if (!boxes[parSlot]) {
      const offset = parInst.tpl.slotSole[parSlot] & LEADING_WS ? 1 : 0;
      const box = { parInst, parSlot, parEl, offset, kids: [], materialized: false };
      boxes[parSlot] = box;
      parEl.__btBox = box;
    }
    return boxes[parSlot];
  }

  function attachKid(box, inst) {
    inst.box = box;
    inst.idx = box.kids.length;
    box.kids.push(inst);
  }

  function bindRoot(inst, el) {
    inst.root = el;
    inst.flags &= ~F_LAZY;
    el.__btInst = inst.id;
  }

  // A structural edit invalidates positional lookup for the whole list.
  // Walk siblings once, before the edit, and bind each lazy instance to its
  // actual node. A scalar update instead resolves just its row in ensureDom.
  function materializeBox(box) {
    if (!box || box.materialized) return;
    box.materialized = true;
    let node = box.parEl.firstChild;
    if (box.offset) node = node.nextSibling;
    for (const kid of box.kids) {
      if (!node) break;
      if (!kid.root && kid.tpl.singleRoot) bindRoot(kid, node);
      node = node.nextSibling;
    }
  }

  function ensureDom(inst) {
    if (!inst.root && inst.tpl.singleRoot && inst.box && !inst.box.materialized) {
      const el = inst.box.parEl.childNodes[inst.box.offset + inst.idx];
      if (el) bindRoot(inst, el);
    }
    return inst.root;
  }

  function makeInst(id, tpl, root, slots, owner, gen, flags, box, idx, extra) {
    return { id, tpl, root, slots, owner, gen, flags, box, idx, extra };
  }

  // Inserting a DocumentFragment empties it. Capture the top-level nodes and
  // bind slots before insertion, so moves, event lookup and disposal still
  // have a stable identity. Single-root templates use the element directly.
  function cloneInst(id, tpl, owner, gen, batch) {
    const dom = (tpl.rootEl || tpl.tpl.content).cloneNode(true);
    const root = tpl.singleRoot ? dom : null;
    const inst = makeInst(id, tpl, root, runWalk(dom, tpl), owner, gen, batch << 3, null, -1, null);
    if (root) root.__btInst = id;
    else {
      const nodes = ensureExtra(inst).topNodes = Array.from(dom.childNodes);
      for (const node of nodes) if (node.nodeType === 1) node.__btInst = id;
    }
    state.insts[id] = inst;
    return { dom, inst };
  }

  function getSlotNode(inst, slot) {
    const dense = inst.tpl.slotMap[slot];
    if (dense < 0) return null;
    if (!inst.slots) {
      const root = ensureDom(inst);
      if (root) inst.slots = runWalk(root, inst.tpl);
    }
    return inst.slots?.[dense];
  }

  function clearRaw(inst, slot) {
    const raw = inst.extra?.slotRaw;
    if (!raw?.[slot]) return;
    for (const n of raw[slot]) n.remove();
    raw[slot] = null;
  }

  // Clearing an entire container already removes all its DOM in one step.
  // Drop only JS bookkeeping here. Compare identities before recursing, as
  // a recycled ID may already refer to a new instance in the same batch.
  function releaseInstTree(inst) {
    if (!inst || state.insts[inst.id] !== inst) return;
    state.insts[inst.id] = null;
    inst.box = null;
    const ex = inst.extra;
    if (!ex) return;
    if (ex.refSlots) {
      for (let i = 0; i < ex.refSlots.length; i++) unbindRefSlot(inst, i);
    }
    if (ex.slotBoxes) {
      for (const box of ex.slotBoxes) {
        if (!box) continue;
        for (const kid of box.kids) if (kid.box === box) releaseInstTree(kid);
        box.kids = [];
        if (box.parEl.__btBox === box) box.parEl.__btBox = null;
      }
    }
    ex.refSlots = ex.slotBoxes = ex.slotRaw = ex.parked = ex.parkPh = ex.evOver = null;
  }

  function removeInstObj(inst) {
    if (!inst || state.insts[inst.id] !== inst) return;
    materializeBox(inst.box);
    const ex = inst.extra;
    if (ex?.slotRaw) {
      for (let i = 0; i < ex.slotRaw.length; i++) clearRaw(inst, i);
    }
    if (!inst.tpl.singleRoot) {
      const top = inst.tpl.slotTop;
      const boxes = ex?.slotBoxes;
      if (boxes) {
        for (let i = 0; i < boxes.length; i++) {
          const box = boxes[i];
          if (!box || !top[i]) continue;
          for (const kid of box.kids) if (kid.box === box) removeInstObj(kid);
        }
      }
      if (inst.slots) {
        const kinds = inst.tpl.slotKinds;
        for (let i = 0; i < top.length; i++) {
          if (!top[i] || kinds[i] !== SK_NODE) continue;
          const tn = getSlotNode(inst, i)?.previousSibling;
          if (tn?.nodeType === 3 && tn.__btSlot === i) tn.remove();
        }
      }
    }
    const nodes = liveNodes(inst);
    if (nodes) for (const node of nodes) node.remove();
    releaseInstTree(inst);
  }

  // A container owns all its children; a mixed-content hole inserts before
  // its anchor instead. A requested sibling takes precedence only if it still
  // belongs to this parent, since a prior operation may have moved it away.
  function resolveMountTarget(parInstId, parSlot, beforeInstId) {
    const parInst = state.insts[parInstId];
    let par = rootEl, anchor = null, isSole = false;
    if (parInstId) {
      if (!parInst) return null;
      const kind = parInst.tpl.slotKinds[parSlot];
      const node = getSlotNode(parInst, parSlot);
      if (!kind || !node) return null;
      isSole = !!parInst.tpl.slotSole[parSlot];
      if (kind === SK_CONTAINER) par = node;
      else {
        par = node.parentNode;
        if (!par) return null;
        anchor = node;
        if (kind === SK_TEXT && node.nodeValue) node.nodeValue = "";
      }
    }
    const before = state.insts[beforeInstId];
    const ref = before && (ensureDom(before) || before.extra?.topNodes?.[0]);
    return { par, ref: ref?.parentNode === par ? ref : anchor, parInst, isSole };
  }

  // A BTOP batch has a fixed header, a varint command stream and one UTF-8
  // pool. The pool offsets count UTF-16 code units, so decode once and slice
  // the JS string directly. Consume every operand even when an instance has
  // disappeared: the next opcode starts immediately after this command.
  function applyOps(bytes, domEv) {
    if (bytes.byteLength < 16) return [];
    const curBatch = ++batchSeq;
    const dv = dvOf(bytes);
    if (dv.getUint32(0, true) !== MAGIC) fail("bad BTOP magic");
    const flags = dv.getUint32(4, true);
    const opsLen = dv.getUint32(8, true);
    const strLen = dv.getUint32(12, true);
    if (flags & FLAG_PREVENT_DEFAULT) domEv?.preventDefault?.();
    if (flags & FLAG_STOP_PROPAGATION) domEv?.stopPropagation?.();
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
    const i64Str = () => {
      let b = bytes[p++];
      if (b < 128) return String((b & 1) ? -((b >>> 1) + 1) : (b >>> 1));
      let v = b & 127, s = 7;
      while (s < 28) {
        b = bytes[p++];
        v |= (b & 127) << s;
        if (b < 128) return String((v & 1) ? -((v >>> 1) + 1) : (v >>> 1));
        s += 7;
      }
      const r = decodeBigI64(bytes, p, v, 28);
      p = r[1];
      return r[0];
    };
    const str = () => { const o = u(), l = u(); return l ? allStr.slice(o, o + l) : ""; };

    const deferredProps = [];
    const deferredJs = [];
    let headDirty = false;
    const queries = [];

    const insts = state.insts;
    const tpls = state.tpls;
    let mount = null;
    let stamp = null;

    // Consecutive siblings share an insertion point. Usually they accumulate
    // in a fragment, but an empty sole-child container can itself be detached
    // and filled. That saves reparenting every row through a second fragment.
    const beginMount = (parId, slot, before, tpl) => {
      const target = resolveMountTarget(parId, slot, before);
      if (!target) return;
      const { par, ref, parInst, isSole } = target;
      const box = parInst && getSlotBox(parInst, slot, par);
      if (before) materializeBox(box);
      if (box && (!tpl.singleRoot || !isSole || tpl.slotCount > 31)) box.materialized = true;
      const detach = box && !box.materialized && !ref && par !== rootEl && !par.firstChild && par.parentNode;
      const next = detach && par.nextSibling;
      if (detach) detach.removeChild(par);
      mount = {
        parId, slot, before, par, ref, box, detach, next, kids: [],
        target: detach ? par : document.createDocumentFragment(),
      };
    };

    // Clone a whole populated chunk at once. The browser need not expose
    // every cloned element as a JS object until a later update touches it.
    // Reused rows must forget omitted holes: a bit per text slot detects the
    // ones to clear, and a short undo list restores changed attributes/styles.
    const emitStamp = (last) => {
      const s = stamp;
      if (!s) return;
      for (let i = 0; i < s.count; i++) {
        const clear = s.previous[i] & ~s.written[i];
        if (clear) {
          for (let slot = 0; slot < s.tpl.slotCount; slot++) {
            if (clear & (1 << slot)) s.rows[i][s.tpl.slotMap[slot]].nodeValue = "";
          }
        }
        s.previous[i] = s.written[i];
        s.written[i] = 0;
      }
      if (last) {
        for (let i = s.count; i < s.rows.length; i++) s.frag.lastChild.remove();
        mount.target.appendChild(s.frag);
        stamp = null;
        return;
      }
      mount.target.appendChild(s.frag.cloneNode(true));
      for (const [el, kind, name, def] of s.dirty) {
        if (kind === SK_STYLE) el.style.removeProperty(name);
        else setFlag(el, kind, name, def);
      }
      s.dirty.length = 0;
      s.count = 0;
    };

    // Start small so a short list pays for few spare nodes. Double only after
    // two chunks' worth of rows and bound the working set at 128. The current
    // row gets patches directly in the reusable fragment; its instance stores
    // only the box and position until a real DOM reference is needed.
    const stampRow = (id, tpl) => {
      const s = stamp ??= {
        tpl, frag: document.createDocumentFragment(), rows: [], previous: [], written: [],
        dirty: [], total: 0, count: 0, id: 0, slots: null,
      };
      const cap = s.rows.length;
      if (s.count === cap) {
        if (cap) emitStamp(false);
        if (cap < 128 && s.total >= cap * 2) {
          const size = cap ? cap * 2 : 4;
          while (s.rows.length < size) {
            const el = tpl.rootEl.cloneNode(true);
            s.rows.push(runWalk(el, tpl));
            s.frag.appendChild(el);
          }
        }
      }
      s.total++;
      s.id = id;
      s.slots = s.rows[s.count++];
    };

    // Finish a run before a move, a layout-dependent command or a change of
    // destination. Register children only after insertion: a preceding clear
    // of this same slot must remove old rows without touching pending ones.
    const flushMount = () => {
      if (!mount) return;
      emitStamp(true);
      const { par, ref, box, detach, next, target, kids } = mount;
      mount = null;
      if (detach) detach.insertBefore(par, next);
      else par.insertBefore(target, ref?.parentNode === par ? ref : null);
      for (const kid of kids) {
        kid.flags &= ~F_DETACHED;
        if (box) attachKid(box, kid);
      }
    };

    while (p < opsEnd) {
      const op = bytes[p++];
      switch (op) {
        case 1: { // OP_DEF_TPL
          const tid = u(), rawHtml = str();
          tpls[tid] = compileTemplate(rawHtml);
          break;
        }
        case 2: { // OP_MOUNT_INST
          const id = u(), tid = u(), parId = u(), slot = u(), before = u(), owner = u(), gen = u();
          const tpl = tpls[tid];
          if (!tpl) fail(`unknown TemplateId ${tid}`);
          const parent = insts[parId];
          if (parent && (parent.flags & F_DETACHED)) {
            // Nested children can go straight into an off-document clone.
            // A stamped parent first needs its final, non-reusable DOM node.
            if (stamp) flushMount();
            const { dom, inst } = cloneInst(id, tpl, owner, gen, curBatch);
            inst.flags |= F_DETACHED;
            const target = resolveMountTarget(parId, slot, before);
            if (target) {
              target.par.insertBefore(dom, target.ref);
              const box = getSlotBox(parent, slot, target.par);
              box.materialized = true;
              attachKid(box, inst);
            }
            break;
          }
          if (!mount || mount.parId !== parId || mount.slot !== slot || mount.before !== before) {
            flushMount();
            beginMount(parId, slot, before, tpl);
            if (!mount) {
              cloneInst(id, tpl, owner, gen, curBatch);
              break;
            }
          }
          const box = mount.box;
          if (stamp ? stamp.tpl === tpl : box && !box.materialized && tpl.singleRoot && tpl.slotCount <= 31) {
            stampRow(id, tpl);
            const flags = (curBatch << 3) | F_DETACHED | F_LAZY;
            const inst = makeInst(id, tpl, null, null, owner, gen, flags, box, -1, null);
            insts[id] = inst;
            mount.kids.push(inst);
          } else {
            emitStamp(true);
            const { dom, inst } = cloneInst(id, tpl, owner, gen, curBatch);
            inst.flags |= F_DETACHED;
            mount.target.appendChild(dom);
            mount.kids.push(inst);
          }
          break;
        }
        case 3: { // OP_MOUNT_PORTAL
          const instId = u(), tid = u(), targetSel = str(), owner = u(), gen = u();
          if (!tpls[tid]) fail(`unknown TemplateId ${tid}`);
          const { dom, inst } = cloneInst(instId, tpls[tid], owner, gen, curBatch);
          inst.flags |= F_PORTAL;
          const target = targetSel === "body" ? document.body : document.querySelector(targetSel);
          if (target) target.appendChild(dom);
          break;
        }
        case 4: { // OP_MOVE_INST
          flushMount();
          const instId = u(), parInstId = u(), parSlot = u(), beforeInstId = u();
          const inst = insts[instId];
          if (!inst) break;
          materializeBox(inst.box);
          const target = resolveMountTarget(parInstId, parSlot, beforeInstId);
          if (target) {
            const dstBox = target.parInst ? getSlotBox(target.parInst, parSlot, target.par) : null;
            materializeBox(dstBox);
            moveInstPreservingState(inst, target.par, target.ref);
            if (dstBox && inst.box !== dstBox) attachKid(dstBox, inst);
          }
          break;
        }
        case 5: { // OP_REMOVE_INST
          flushMount();
          removeInstObj(insts[u()]);
          break;
        }
        case 6: // OP_HOLE_TEXT
        case 7: // OP_HOLE_FLAG
        case 12: { // OP_HOLE_I64
          const instId = u(), slot = u();
          const flag = op === 7;
          const value = flag ? !!bytes[p++] : (op === 12 ? i64Str() : str());
          const inst = insts[instId];
          if (!inst) break;
          const tpl = inst.tpl;
          const kind = tpl.slotKinds[slot];
          const dense = tpl.slotMap[slot];
          if (!kind || dense < 0) break;
          const stamping = stamp && stamp.id === instId;
          if (stamping && kind === SK_TEXT) {
            stamp.slots[dense].nodeValue = value;
            stamp.written[stamp.count - 1] |= 1 << slot;
            break;
          }
          const name = tpl.slotNames[slot];
          const sf = tpl.slotDefFlag[slot];
          const isUrl = !!(sf & 2);
          const bindFlag = flag && (kind === SK_CLS || kind === SK_ATTR);
          const cloneable = bindFlag || (!flag && (kind === SK_ATTR || kind === SK_STYLE));
          let node;
          if (stamping && cloneable) {
            const def = !!(sf & 1);
            if (flag && value === def) break;
            node = stamp.slots[dense];
            stamp.dirty.push([node, kind, name, def]);
          } else {
            // Properties and raw content must target the final node, since
            // cloneNode copies attributes and descendants, not live JS state.
            if (stamp && (inst.flags & F_DETACHED)) flushMount();
            node = getSlotNode(inst, slot);
            if (!node) break;
          }
          if (bindFlag) setFlag(node, kind, name, value);
          else if (kind === SK_TEXT) node.nodeValue = value;
          else if (kind === SK_PROP) {
            if (isUrl && !safeUrl(value)) node.removeAttribute(name);
            else deferredProps.push([node, name, value]);
          } else if (kind === SK_NODE) {
            let tn = node.previousSibling;
            if (tn?.nodeType === 3 && tn.__btSlot === slot) tn.nodeValue = value;
            else {
              tn = document.createTextNode(value);
              tn.__btSlot = slot;
              node.parentNode?.insertBefore(tn, node);
            }
          } else if (flag) fail(`boolean flag cannot bind to slot "${name}"`);
          else if (kind === SK_ATTR) {
            if (isUrl && !safeUrl(value)) node.removeAttribute(name);
            else node.setAttribute(name, value);
          }
          else if (kind === SK_STYLE) node.style.setProperty(name, value);
          else if (kind === SK_RAWTEXT && typeof node.value === "string") node.value = value;
          else if (kind === SK_RAWTEXT || kind === SK_CONTAINER) node.textContent = value;
          else fail(`text hole cannot bind to slot "${name}"`);
          break;
        }
        case 8: { // OP_HOLE_CLEAR
          const instId = u(), slot = u();
          if (stamp && stamp.id === instId) break;
          const inst = insts[instId];
          if (!inst) break;
          const node = getSlotNode(inst, slot);
          if (!node) break;
          const kind = inst.tpl.slotKinds[slot];
          if (kind === SK_TEXT || kind === SK_NODE) {
            if (kind === SK_TEXT) node.nodeValue = "";
            else {
              const tn = node.previousSibling;
              if (tn?.nodeType === 3 && tn.__btSlot === slot) tn.remove();
            }
            clearRaw(inst, slot);
          } else if (kind === SK_CONTAINER) node.textContent = "";
          else if (kind === SK_ATTR) node.removeAttribute(inst.tpl.slotNames[slot]);
          else if (kind === SK_STYLE) node.style.removeProperty(inst.tpl.slotNames[slot]);
          break;
        }
        case 9: { // OP_HOLE_RAW_HTML
          if (stamp) flushMount();
          const instId = u(), slotIdx = u(), html = str();
          const inst = insts[instId];
          if (!inst) break;
          const tpl = inst.tpl;
          const kind = tpl.slotKinds[slotIdx];
          const anchor = getSlotNode(inst, slotIdx);
          if (kind !== SK_TEXT && kind !== SK_NODE && kind !== SK_CONTAINER) {
            fail("raw_html requires a content node slot");
          }
          clearRaw(inst, slotIdx);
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
          if (stamp) flushMount();
          const instId = u(), slotIdx = u(), owner = u(), gen = u(), active = !!bytes[p++];
          const inst = insts[instId];
          if (!inst) break;
          const tpl = inst.tpl;
          if (tpl.slotKinds[slotIdx] !== SK_EV) {
            fail("event handler requires an on:<event> slot");
          }
          if (active && owner === inst.owner && gen === inst.gen) {
            const ov = inst.extra?.evOver;
            if (ov) delete ov[slotIdx];
          } else {
            const ex = ensureExtra(inst);
            if (!ex.evOver) ex.evOver = [];
            ex.evOver[slotIdx] = active ? { instId, slot: slotIdx, owner, gen } : null;
          }
          break;
        }
        case 11: { // OP_HOLE_REF
          if (stamp) flushMount();
          const instId = u(), slot = u(), id = u();
          const inst = insts[instId];
          if (!inst) break;
          if (inst.tpl.slotKinds[slot] !== SK_EL) {
            fail("DomRef requires an element hole inside an opening tag");
          }
          const el = getSlotNode(inst, slot);
          if (!el) break;
          bindRefSlot(inst, slot, id, el);
          break;
        }
        case 13: { // OP_FOCUS
          flushMount();
          const refId = u(), preventScroll = !!bytes[p++];
          state.refs.get(refId)?.focus?.({ preventScroll });
          break;
        }
        case 14: { // OP_SPLICE_VALUE
          // Assigning value loses the browser selection and may scroll the
          // control. Move each endpoint by the net edit length after the cut,
          // clamp endpoints inside the replacement, then restore scrollTop.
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
            if (focused && el.setSelectionRange) {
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
          if (el?.setSelectionRange) {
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
          state.aborts.get(rid)?.abort(); state.aborts.delete(rid);
          state.sources.get(rid)?.close(); state.sources.delete(rid);
          clearTimeout(state.timers.get(rid)); state.timers.delete(rid);
          break;
        }
        case 21: { // OP_TIMER
          const rid = u(), ms = u();
          clearTimeout(state.timers.get(rid));
          state.timers.set(rid, setTimeout(() => {
            state.timers.delete(rid);
            deliverAsync(rid, ASYNC_TIMER, 0);
          }, ms));
          break;
        }
        case 24: { // OP_NAVIGATE
          const replace = !!bytes[p++], nextUrl = str();
          if (nextUrl && safeUrl(nextUrl)) {
            const dest = new URL(nextUrl, location.href);
            if (!ownsUrl(dest)) { location[replace ? "replace" : "assign"](dest); break; }
            lastUrl = nextUrl;
            if (pathOf(location) !== nextUrl) {
              if (replace) history.replaceState(null, "", nextUrl);
              else history.pushState(null, "", nextUrl);
            }
          }
          break;
        }
        case 25: { // OP_CLEAR_SLOT
          // One DOM clear is safe only when this hole owns the whole parent
          // and no new children have already been attached in this batch.
          // Otherwise remove old instances individually, keeping new rows.
          const parInstId = u(), parSlot = u();
          if (mount && (mount.parId !== parInstId || mount.slot !== parSlot)) flushMount();
          const parInst = insts[parInstId];
          if (!parInst) break;
          const tpl = parInst.tpl;
          const kind = tpl.slotKinds[parSlot];
          const slotNode = getSlotNode(parInst, parSlot);
          if (!kind || !slotNode) break;
          const box = parInst.extra?.slotBoxes?.[parSlot];
          const list = box?.kids;
          const hasNewAttached = list?.some(kid => insts[kid.id] === kid && (kid.flags >>> 3) === curBatch);
          if (!hasNewAttached && (kind === SK_CONTAINER || tpl.slotSole[parSlot])) {
            if (list) {
              for (const kid of list) releaseInstTree(kid);
              box.kids = [];
              box.materialized = false;
            }
            if (kind === SK_CONTAINER) {
              slotNode.textContent = "";
            } else {
              const par = slotNode.parentNode;
              if (par) {
                const keep = [slotNode];
                if (tpl.slotSole[parSlot] & LEADING_WS) keep.unshift(par.firstChild);
                if (slotNode.nextSibling) keep.push(slotNode.nextSibling);
                par.replaceChildren(...keep);
              }
            }
          } else if (list) {
            materializeBox(box);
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
        case 26: { // OP_JS
          const reqId = u(), refId = u(), name = str(), blen = u();
          const data = blen ? bytes.subarray(p, p + blen) : EMPTY_BYTES;
          p += blen;
          deferredJs.push([reqId, refId, name, data, startRequest(reqId)]);
          break;
        }
        case 27: { // OP_PARK
          flushMount();
          const instId = u(), hidden = !!bytes[p++];
          parkInst(insts[instId], hidden);
          break;
        }
        case 28: { // OP_TRANSITION (consumed by runBatch before applyOps)
          str();
          break;
        }
        case 29: { // OP_HEAD
          const owner = u(), seq = u(), html = str();
          if (html) state.headGroups.set(owner, { seq, html });
          else state.headGroups.delete(owner);
          headDirty = true;
          break;
        }
      }
    }

    flushMount();

    // Options and other descendants must exist before assigning a live
    // property such as select.value. Skip equal writes to preserve the caret,
    // and detach long non-value slices so one frame cannot pin V8 heap.
    for (let [node, propName, val] of deferredProps) {
      if (node[propName] !== val) {
        if (strLen > 1024 && propName !== "value" && val?.length > 12) val = TD.decode(TE.encode(val));
        node[propName] = val;
      }
    }

    if (headDirty) syncHead();
    for (const call of deferredJs) runJsCall(...call);

    return (flags & FLAG_NEED_QUERY) ? queries : [];
  }

  // Most handlers live entirely in the template's event attribute. Only a
  // cross-owner binding or an explicit unbind needs a per-instance override.
  // A row cloned in bulk has no JS wrapper yet: count its preceding siblings
  // once, then cache the instance on that row for subsequent events.
  function findEventBinding(el, evName) {
    const attr = el.getAttribute?.("data-bt-e");
    if (!attr) return null;
    const prefix = " " + evName + ":";
    const tokens = " " + attr;
    const start = tokens.indexOf(prefix);
    if (start < 0) return null;
    const slotIdx = parseInt(tokens.slice(start + prefix.length), 10);
    let r = el;
    while (r && r !== document) {
      let inst = state.insts[r.__btInst];
      const parent = r.parentNode;
      const box = parent?.__btBox;
      if (!inst && box && !box.materialized) {
        let idx = -box.offset;
        for (let s = r.previousSibling; s; s = s.previousSibling) idx++;
        const kid = box.kids[idx];
        if (kid && state.insts[kid.id] === kid) {
          bindRoot(kid, r);
          inst = kid;
        }
      }
      if (inst) {
        const ov = inst.extra?.evOver;
        if (ov && slotIdx in ov) return ov[slotIdx];
        return { instId: inst.id, slot: slotIdx, owner: inst.owner, gen: inst.gen };
      }
      r = parent;
    }
    return null;
  }

  // Selections use the browser's UTF-16 offsets even though the value and
  // input type travel as UTF-8 bytes. Composition-end omits the input metadata
  // entirely; an input event with an empty type still needs its length field.
  function encodeInputPayload(el, composing, inputType) {
    const type = inputType === undefined ? null : TE.encode(inputType);
    const text = TE.encode(el.value ?? "");
    const offset = type ? 11 + type.length : 8;
    const out = new Uint8Array(offset + text.length);
    const dv = dvOf(out);
    dv.setUint32(0, el.selectionStart ?? 0, true);
    dv.setUint32(4, el.selectionEnd ?? 0, true);
    if (type) {
      out[8] = composing ? 1 : 0;
      dv.setUint16(9, type.length, true);
      out.set(type, 11);
    }
    out.set(text, offset);
    return out;
  }

  // File inputs, drops and pastes all send the same change payload. Keep
  // the File in the browser so WASM only needs to return its token to upload
  // it. Escape the two record delimiters in metadata, never in the file.
  function stageFileList(files) {
    if (!files || !files.length) return "";
    const lines = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!f) continue;
      const tok = String(state.uploadSeq++);
      state.pendingUploads.set(tok, f);
      const safeName = String(f.name || "upload").replace(/[\r\n|]/g, "_");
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

  const NON_TEXT_INPUT = new Set("checkbox radio button submit reset file range color image hidden".split(" "));

  // A global shortcut needs to know whether the key came from an editor,
  // not just which element handles it. Some IMEs report the legacy process
  // key (229) without isComposing, so either signal suppresses shortcuts.
  function encodeKeyPayload(ev) {
    const keyBytes = TE.encode(ev.key || "");
    const out = new Uint8Array(2 + keyBytes.length);
    const t = ev.target, tag = t?.tagName;
    const editing = !!(t && (
      (tag === "INPUT" && !NON_TEXT_INPUT.has((t.type || "").toLowerCase())) ||
      tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable
    ));
    out[0] = (ev.ctrlKey ? 1 : 0) | (ev.metaKey ? 2 : 0) | (ev.shiftKey ? 4 : 0) | (ev.altKey ? 8 : 0) | (editing ? 16 : 0);
    out[1] = (ev.isComposing || ev.keyCode === 229) ? 1 : 0;
    out.set(keyBytes, 2);
    return out;
  }

  function encodePointerPayload(ev) {
    const out = new Uint8Array(13);
    const dv = dvOf(out);
    dv.setInt32(0, px10(ev.clientX), true);
    dv.setInt32(4, px10(ev.clientY), true);
    out[8] = ev.buttons & 0xff;
    dv.setUint32(9, (ev.pointerId ?? 0) >>> 0, true);
    return out;
  }

  const EVENT_NAMES = "click input beforeinput compositionend change submit keydown pointerdown pointermove pointerup pointercancel pointerover pointerout paste drop dragover".split(" ");
  // One ABI handles native events and the synthetic selection/scroll updates.
  // Timing belongs only to native dispatch; capture sync time before yielding
  // to the next frame, which includes the browser's scheduling delay.
  function dispatchDom({ owner, gen, instId, slot }, evKind, payload, ev, evName) {
    const timed = evName && opts.onTiming;
    const t0 = timed ? performance.now() : 0;
    runBatch((op, oc) => withIn(payload, (ip, il) =>
      hostCall(3, op, oc, ip, il, owner, gen, instId, slot, evKind)
    ), ev);
    if (timed) {
      const syncMs = performance.now() - t0;
      requestAnimationFrame(() => opts.onTiming({ event: evName, syncMs, paintMs: performance.now() - t0 }));
    }
  }

  // Delegate at document level so the same listener also covers portals.
  // The nearest binding wins. A key can continue to the global shortcut
  // handler only if its local handler left the browser default intact.
  function handleDomEvent(ev) {
    if (!ready()) return;
    const evName = ev.type;
    for (let cur = ev.target; cur && cur !== document; cur = cur.parentNode) {
      const entry = findEventBinding(cur, evName);
      if (!entry) continue;
      let evKind = EV_NONE;
      let payload = EMPTY_BYTES;
      if (evName === "input" || evName === "beforeinput") {
        evKind = EV_INPUT;
        payload = encodeInputPayload(cur, ev.isComposing, ev.inputType || "");
      } else if (evName === "compositionend") {
        evKind = EV_COMPOSITION_END;
        payload = encodeInputPayload(cur);
      } else if (evName === "change") {
        evKind = EV_CHANGE;
        payload = encodeChangePayload(cur);
      } else if (evName === "paste" || evName === "drop") {
        const files = (evName === "paste" ? ev.clipboardData : ev.dataTransfer)?.files;
        if (!files?.length) continue;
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
      dispatchDom(entry, evKind, payload, ev, evName);
      if (evName !== "keydown") return;
      break;
    }
    if (ev.defaultPrevented) return;
    if (evName === "keydown") {
      const sel = "[data-bt-e*='globalkey:']";
      let el = null, entry = null;
      for (const cand of rootEl.querySelectorAll(sel)) {
        const hit = findEventBinding(cand, "globalkey");
        if (hit) { el = cand; entry = hit; break; }
      }
      if (!entry) {
        for (const cand of document.body.querySelectorAll(sel)) {
          const hit = findEventBinding(cand, "globalkey");
          if (hit) { el = cand; entry = hit; break; }
        }
      }
      if (entry) {
        state.lastEventEl = el;
        dispatchDom(entry, EV_KEY, encodeKeyPayload(ev), ev, "globalkey");
      }
    } else if (evName === "click" && opts.router !== false && state.routes) {
      followLink(ev);
    }
  }

  // A site can hold several apps. `base` is this app's address, and `nested`
  // lists other apps below it. The browser loads those as new pages.
  function ownsUrl({ pathname }) {
    const under = (base) => base === "/" || pathname === base || pathname.startsWith(base + "/");
    return under(opts.base || "/") && !opts.nested?.some(under);
  }

  // Leave native actions (downloads, new tabs and external navigation) to
  // the browser. History changes must precede delivery because the module's
  // transition callback can inspect the address or defer the actual render.
  function followLink(ev) {
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const a = ev.target?.closest?.("a[href]");
    if (!a || !rootEl.contains(a) || a.target || a.hasAttribute("download") || a.hasAttribute("data-native")) return;
    let dest;
    try { dest = new URL(a.getAttribute("href"), location.href); } catch { return; }
    if (dest.origin !== location.origin || !ownsUrl(dest)) return;
    if (opts.shouldHandleLink && !opts.shouldHandleLink(dest, a)) return;
    ev.preventDefault();
    const transition = a.getAttribute("data-transition");
    const nextUrl = pathOf(dest);
    if (nextUrl !== pathOf(location)) history.pushState(null, "", nextUrl);
    deliverNavigate(nextUrl, false, transition);
  }

  // Popstate can arrive with a visual transition already in progress. Skip
  // the application transition in that case and on boot. Recheck readiness
  // in the callback because a hot reload may have closed the module meanwhile.
  function deliverNavigate(nextUrl, nativeTransition = false, transition = null) {
    if (!ready()) return;
    const targetUrl = nextUrl || "/";
    const prevUrl = lastUrl;
    lastUrl = targetUrl;
    const ex = state.ex;
    const run = (skipVt = false) => {
      if (!ready() || state.ex !== ex) return;
      runBatch((op, oc) => withIn(TE.encode(targetUrl), (ip, il) =>
        hostCall(6, op, oc, ip, il)
      ), null, skipVt);
    };
    if (nativeTransition) { run(true); return; }
    if (opts.onNavigateTransition) {
      opts.onNavigateTransition(prevUrl, targetUrl, () => run(true), transition);
    } else if (transition !== "none" && (transition !== null || opts.transitions)) {
      const name = transition || (typeof opts.transitions === "string" ? opts.transitions : "");
      runViewTransition(name, () => run(true));
    } else run(false);
  }

  function onPopState(ev) {
    if (opts.router !== false) deliverNavigate(pathOf(location), ev.hasUAVisualTransition);
  }

  function onPageHide() {
    clearMap(state.aborts, (ac) => ac.abort());
    clearMap(state.sources, (es) => es.close());
  }
  const { signal } = listeners;
  window.addEventListener("popstate", onPopState, { signal });
  window.addEventListener("pagehide", onPageHide, { signal });

  function encodeScrollPayload(el) {
    const out = new Uint8Array(16);
    const dv = dvOf(out);
    dv.setInt32(0, px10(el.scrollTop), true);
    dv.setInt32(4, px10(el.scrollHeight), true);
    dv.setInt32(8, px10(el.clientHeight), true);
    dv.setInt32(12, px10(el.scrollLeft), true);
    return out;
  }

  // Capture non-bubbling scroll events, but sample each element only once
  // per frame. An earlier update can replace a later target, so resolve its
  // handler again just before dispatch instead of caching a stale generation.
  function onScrollCapture(ev) {
    const el = ev.target;
    if (!ready() || !el || el === document || !findEventBinding(el, "scroll")) return;
    state.scrollPending.add(el);
    if (!state.scrollRaf) {
      state.scrollRaf = requestAnimationFrame(() => {
        state.scrollRaf = 0;
        const els = Array.from(state.scrollPending);
        state.scrollPending.clear();
        for (const target of els) {
          if (!ready()) break;
          const entry = findEventBinding(target, "scroll");
          if (entry) dispatchDom(entry, EV_SCROLL, encodeScrollPayload(target));
        }
      });
    }
  }

  // Browser selection notifications vary by input method. Listen to the
  // gestures as well and suppress duplicates per control, until WASM edits
  // the value or selection and invalidates the remembered range.
  function onSelectionChange() {
    if (!ready()) return;
    const el = document.activeElement;
    if (!el || (el.tagName !== "TEXTAREA" && el.tagName !== "INPUT")) return;
    const entry = findEventBinding(el, "select");
    if (!entry) return;
    const key = `${el.selectionStart ?? 0}:${el.selectionEnd ?? 0}`;
    if (state.lastSel.get(el) === key) return;
    state.lastSel.set(el, key);
    dispatchDom(entry, EV_INPUT, encodeInputPayload(el, false, "selectionchange"));
  }
  const capture = { capture: true, passive: true, signal };
  for (const name of "selectionchange focusin keyup mouseup touchend pointerdown".split(" ")) {
    document.addEventListener(name, onSelectionChange, capture);
  }
  document.addEventListener("scroll", onScrollCapture, capture);
  for (const name of EVENT_NAMES) document.addEventListener(name, handleDomEvent, { signal });

  function clearPortals() {
    for (let i = 1; i < state.insts.length; i++) {
      const inst = state.insts[i];
      if (inst && (inst.flags & F_PORTAL)) removeInstObj(inst);
    }
  }

  // Hot reload keeps the document listeners and mount handle object alive,
  // but no network callbacks, timers or buffers may outlive their WASM heap.
  // Portals live outside rootEl, so clearing the root alone would leak them.
  function headId(el, u) {
    const tag = el.localName, attr = (k) => el.getAttribute(k);
    if (tag === "title") return tag;
    const key = attr("data-key");
    if (key) return `${tag}:k:${key}`;
    if (tag === "meta") {
      for (const a of ["name", "property", "http-equiv"]) {
        const v = attr(a);
        if (v != null) return `m:${a}:${v.toLowerCase()}:${attr("media") || ""}`;
      }
    } else if (tag === "link") {
      const r = (attr("rel") || "").trim().toLowerCase();
      if (r === "canonical" || r === "manifest") return `l:${r}`;
      if (r === "icon" || r === "shortcut icon" || r === "apple-touch-icon") return `l:${r}:${attr("sizes") || ""}:${attr("type") || ""}`;
      return `l:${r}:${attr("href") || ""}`;
    }
    return u;
  }

  function syncHead() {
    if (state.headTitle === null) state.headTitle = document.title;
    for (const el of state.headNodes) el.remove();
    state.headNodes = [];
    const winners = new Map(), parser = new DOMParser();
    let u = 0, title = null;
    for (const g of [...state.headGroups.values()].sort((a, b) => a.seq - b.seq)) {
      const local = new Map();
      for (const src of parser.parseFromString(`<head>${g.html}</head>`, "text/html").head.children) {
        const tag = src.localName;
        if (!/^(title|meta|link|style|script)$/.test(tag) || (tag === "meta" && src.hasAttribute("charset"))) continue;
        const id = headId(src, ++u), list = local.get(id) || [];
        list.push(src);
        local.set(id, list);
      }
      for (const [id, list] of local) winners.set(id, id === "title" ? [list.at(-1)] : list);
    }
    for (const list of winners.values()) {
      for (const src of list) {
        const tag = src.localName;
        if (tag === "title") { title = src.textContent || ""; continue; }
        const el = document.createElement(tag);
        let bad = false;
        for (const { name: k, value: v } of src.attributes) {
          if (k === "data-key" || BAD_ATTR.test(k)) continue;
          if (URL_ATTR.test(k) && !safeUrl(v)) { bad = true; break; }
          el.setAttribute(k, v);
        }
        if (bad) continue;
        if (src.textContent) el.textContent = src.textContent;
        document.head.appendChild(el);
        state.headNodes.push(el);
      }
    }
    document.title = title ?? state.headTitle;
  }

  function clearHead() {
    state.headGroups.clear();
    for (const el of state.headNodes) el.remove();
    state.headNodes = [];
    if (state.headTitle !== null) {
      document.title = state.headTitle;
      state.headTitle = null;
    }
  }

  function closeModule() {
    pendingApply = null;
    onPageHide();
    clearMap(state.timers, clearTimeout);
    if (state.scrollRaf) cancelAnimationFrame(state.scrollRaf);
    state.scrollRaf = 0;
    state.scrollPending.clear();
    clearPortals();
    clearHead();
    if (state.handle) hostCall(7);
    state.handle = 0n;
    if (state.outPtr) state.ex.blood_free(state.outPtr, state.outCap);
    state.outPtr = state.outCap = 0;
  }

  // A snapshot restores application state, never DOM identities or pointers.
  // Rebuild those from the new instance's first batch and send the current
  // address after import, so the browser remains the source of routing state.
  async function boot(wasmUrl, savedState = null, preloaded = null) {
    const t0 = performance.now();
    const { instance } = preloaded || await WebAssembly.instantiateStreaming(fetch(wasmUrl, { signal: opts.signal }));
    // The page may have moved on during the download. Leave the root to its new owner.
    if (!preloaded) opts.signal?.throwIfAborted();
    const ex = instance.exports;
    ex.__wasm_call_ctors?.();
    clearPortals();
    clearHead();
    state.ex = ex;
    state.outPtr = 0;
    state.outCap = 0;
    state.tpls = [];
    state.insts = [null];
    state.refs.clear();
    state.refBinds.clear();
    rootEl.textContent = "";
    state.handle = ex.bite_call(0, 0n, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    // Every app gets its URL. Only an app with a navigation action handles its own links.
    state.routes = !!ex.bite_call(10, 0n, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    state.reloading = false;
    state.crashed = false;
    if (savedState && savedState.length && ex.bite_hmr) {
      runBatch((op, oc) => withIn(savedState, (ip, il) => ex.bite_hmr(9, state.handle, ip, il, op, oc)));
    } else {
      runBatch((op, oc) => hostCall(1, op, oc));
    }
    if (opts.router !== false) deliverNavigate(pathOf(location), true);
    state.bootMs = performance.now() - t0;
    state.version++;
  }

  try {
    await boot(url, opts.initialSavedState || null);
  } catch (err) {
    listeners.abort();
    throw err;
  }

  return {
    state,
    exportState() {
      if (!state.handle || state.crashed || !state.ex.bite_hmr) return EMPTY_BYTES;
      try {
        const save = (op, oc) => state.ex.bite_hmr(8, state.handle, 0, 0, op, oc);
        state.lastGoodSnap = readOutput(save, save);
        return state.lastGoodSnap;
      } catch {
        return EMPTY_BYTES;
      }
    },
    // Scroll offsets are browser state, independent of the serialized model.
    // Pair them by DomRef ID rather than node identity across the reboot.
    async hotReload(nextUrl) {
      const seq = ++reloadSeq;
      const next = await WebAssembly.instantiateStreaming(fetch(nextUrl));
      if (state.destroyed || seq !== reloadSeq) return;
      const saved = this.exportState();
      const savedScrolls = [];
      for (const [refId, el] of state.refs.entries()) {
        if (el && (el.scrollTop || el.scrollLeft)) savedScrolls.push([refId, el.scrollTop, el.scrollLeft]);
      }
      state.reloading = true;
      closeModule();
      await boot(nextUrl, saved, next);
      for (const [refId, st, sl] of savedScrolls) {
        const el = state.refs.get(refId);
        if (el) { el.scrollTop = st; el.scrollLeft = sl; }
      }
    },
    destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      state.reloading = false;
      listeners.abort();
      closeModule();
      if (state.noticeEl) { state.noticeEl.remove(); state.noticeEl = null; }
      rootEl.textContent = "";
    },
  };
}

// The development server streams JSON notices independently of module
// lifetimes. One connection survives swaps and closes when the page leaves.
export function connectHmr(onMessage) {
  const es = new EventSource("/__hmr");
  es.onmessage = (ev) => {
    try { onMessage(JSON.parse(ev.data)); } catch {}
  };
  window.addEventListener("pagehide", () => es.close(), { once: true });
  return es;
}
