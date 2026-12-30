// Optional browser adapters for Bite's reserved `web.*` JS bridge namespace.
// Never downloaded by minimal apps: `host/bite.js` lazily imports this module
// on the first `web.*` call, or an app can preload it in `client/bridge.js`.

const TD = new TextDecoder("utf-8", { ignoreBOM: true });
const TE = new TextEncoder();

function readU32Str(data, off) {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const len = dv.getUint32(off, true);
  const start = off + 4;
  return [TD.decode(data.subarray(start, start + len)), start + len];
}

// ---------------------------------------------------------------------------
// localStorage (`web.storage.*`)
// ---------------------------------------------------------------------------

function storageGet({ data }) {
  const key = TD.decode(data);
  const val = localStorage.getItem(key);
  return val === null ? new Uint8Array(0) : TE.encode(val);
}

function storageSet({ data }) {
  const [key, next] = readU32Str(data, 0);
  localStorage.setItem(key, TD.decode(data.subarray(next)));
}

function storageRemove({ data }) {
  localStorage.removeItem(TD.decode(data));
}

// ---------------------------------------------------------------------------
// IndexedDB key-value store (`web.idb.*`)
// ---------------------------------------------------------------------------

const idbCache = new Map();

function openIdb(name) {
  if (idbCache.has(name)) return idbCache.get(name);
  const p = new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      idbCache.delete(name);
      reject(req.error || new Error("IndexedDB open failed"));
    };
  });
  idbCache.set(name, p);
  return p;
}

async function idbGet({ data }) {
  const [dbName, o1] = readU32Str(data, 0);
  const [key] = readU32Str(data, o1);
  const db = await openIdb(dbName);
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readonly");
    const req = tx.objectStore("kv").get(key);
    req.onsuccess = () => {
      const v = req.result;
      if (v === undefined || v === null) resolve(new Uint8Array(0));
      else if (v instanceof Uint8Array) resolve(v);
      else if (v instanceof ArrayBuffer) resolve(new Uint8Array(v));
      else resolve(TE.encode(String(v)));
    };
    req.onerror = () => reject(req.error || new Error("IndexedDB get failed"));
  });
}

async function idbSet({ data }) {
  const [dbName, o1] = readU32Str(data, 0);
  const [key, o2] = readU32Str(data, o1);
  const val = data.slice(o2);
  const db = await openIdb(dbName);
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(val, key);
    tx.oncomplete = () => resolve(new Uint8Array(0));
    tx.onerror = () => reject(tx.error || new Error("IndexedDB put failed"));
  });
}

async function idbDelete({ data }) {
  const [dbName, o1] = readU32Str(data, 0);
  const [key] = readU32Str(data, o1);
  const db = await openIdb(dbName);
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").delete(key);
    tx.oncomplete = () => resolve(new Uint8Array(0));
    tx.onerror = () => reject(tx.error || new Error("IndexedDB delete failed"));
  });
}

async function idbKeys({ data }) {
  const dbName = TD.decode(data);
  const db = await openIdb(dbName);
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readonly");
    const req = tx.objectStore("kv").getAllKeys();
    req.onsuccess = () => resolve(TE.encode((req.result || []).map(String).join("\n")));
    req.onerror = () => reject(req.error || new Error("IndexedDB keys failed"));
  });
}

// ---------------------------------------------------------------------------
// Geolocation (`web.geo.*`)
// ---------------------------------------------------------------------------

function encodeGeoPos(pos) {
  const out = new Uint8Array(28);
  const dv = new DataView(out.buffer);
  const c = pos.coords;
  dv.setFloat64(0, c.latitude || 0, true);
  dv.setFloat64(8, c.longitude || 0, true);
  dv.setFloat32(16, c.accuracy || 0, true);
  dv.setFloat32(20, c.heading == null ? -1 : c.heading, true);
  dv.setFloat32(24, c.speed == null ? -1 : c.speed, true);
  return out;
}

function geoCurrent({ data, signal }) {
  if (!navigator.geolocation) throw new Error("Geolocation unavailable");
  const enableHighAccuracy = !!(data.length && data[0]);
  return new Promise((resolve, reject) => {
    if (signal.aborted) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(encodeGeoPos(pos)),
      (err) => reject(new Error(err.message || "Geolocation error")),
      { enableHighAccuracy }
    );
  });
}

function geoWatch({ data, emit, fail }) {
  if (!navigator.geolocation) throw new Error("Geolocation unavailable");
  const enableHighAccuracy = !!(data.length && data[0]);
  const wid = navigator.geolocation.watchPosition(
    (pos) => emit(encodeGeoPos(pos)),
    (err) => fail(err.message || "Geolocation error"),
    { enableHighAccuracy }
  );
  return () => navigator.geolocation.clearWatch(wid);
}

// ---------------------------------------------------------------------------
// DOM observers & safe allowlisted element calls (`web.dom.*`)
// ---------------------------------------------------------------------------

function domResize({ el, emit }) {
  if (!el || typeof ResizeObserver !== "function") return;
  const send = (w, h) => {
    const out = new Uint8Array(12);
    const dv = new DataView(out.buffer);
    dv.setFloat32(0, w, true);
    dv.setFloat32(4, h, true);
    dv.setFloat32(8, window.devicePixelRatio || 1, true);
    emit(out);
  };
  const ro = new ResizeObserver((entries) => {
    const e = entries[entries.length - 1];
    if (!e) return;
    send(e.contentRect.width, e.contentRect.height);
  });
  ro.observe(el);
  return () => ro.disconnect();
}

function domIntersect({ el, data, emit }) {
  if (!el || typeof IntersectionObserver !== "function") return;
  const rootMargin = data.length ? TD.decode(data) : "0px";
  const io = new IntersectionObserver((entries) => {
    const e = entries[entries.length - 1];
    if (!e) return;
    const out = new Uint8Array(5);
    out[0] = e.isIntersecting ? 1 : 0;
    new DataView(out.buffer).setFloat32(1, e.intersectionRatio || 0, true);
    emit(out);
  }, { rootMargin });
  io.observe(el);
  return () => io.disconnect();
}

function domFeedWatch({ el, emit }) {
  if (!el) return;
  const st = {
    forward: false,
    touchY: null,
    draggingBar: false,
    prevTop: el.scrollTop || 0,
    progUntil: 0,
    raf: 0,
    fwdTimer: 0,
    anchor: null,
    pinnedBottom: false,
  };
  const armForwardReset = () => {
    if (st.fwdTimer) clearTimeout(st.fwdTimer);
    st.fwdTimer = setTimeout(() => {
      st.fwdTimer = 0;
      if (st.touchY === null && !st.draggingBar) st.forward = false;
    }, 220);
  };
  const syncUnreadLine = () => {
    const line = el.querySelector(".UnreadLine > .line");
    const pill = el.querySelector(".UnreadLine > .dock > .pill");
    if (!line || !pill) return;
    const y = line.getBoundingClientRect().top + 13 - el.getBoundingClientRect().top;
    const away = y < 21 || y > el.clientHeight - 38;
    line.style.setProperty("--gap", pill.offsetWidth / 2 + "px");
    pill.classList.toggle("stuck", away);
    line.classList.toggle("away", away);
  };
  const captureAnchor = () => {
    if (!el.clientHeight) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (dist < 40 && !el.querySelector(".newer-status")) {
      st.pinnedBottom = true;
      st.anchor = null;
      return;
    }
    st.pinnedBottom = false;
    const fr = el.getBoundingClientRect();
    const rows = el.querySelectorAll("[data-msg-id], .UnreadLine > .line");
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (r.bottom > fr.top + 1) {
        st.anchor = { el: rows[i], off: r.top - fr.top };
        return;
      }
    }
  };
  const keepAnchor = () => {
    if (!el.clientHeight) return;
    if (st.pinnedBottom && !el.querySelector(".newer-status")) {
      st.progUntil = performance.now() + 120;
      el.scrollTop = el.scrollHeight;
      st.prevTop = el.scrollTop;
    } else if (st.anchor && st.anchor.el && st.anchor.el.isConnected) {
      const dy = st.anchor.el.getBoundingClientRect().top - el.getBoundingClientRect().top - st.anchor.off;
      if (Math.abs(dy) > 0.5) {
        st.progUntil = performance.now() + 120;
        el.scrollTop = Math.max(0, el.scrollTop + dy);
        st.prevTop = el.scrollTop;
      }
    }
    syncUnreadLine();
  };
  st.syncUnreadLine = syncUnreadLine;
  st.keepAnchor = keepAnchor;
  el.__btFeed = st;

  const lastSeenId = () => {
    if (!el.clientHeight) return 0n;
    const rows = el.querySelectorAll("[data-msg-id]");
    if (!rows.length) return 0n;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (dist < 40) {
      const v = Number(rows[rows.length - 1].getAttribute("data-msg-id") || 0);
      return Number.isFinite(v) && v > 0 ? BigInt(Math.trunc(v)) : 0n;
    }
    const limit = el.getBoundingClientRect().bottom + 2;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].getBoundingClientRect().bottom <= limit) {
        const v = Number(rows[i].getAttribute("data-msg-id") || 0);
        if (Number.isFinite(v) && v > 0) return BigInt(Math.trunc(v));
      }
    }
    return 0n;
  };

  const send = (kind, msgId, deliberate) => {
    if (!el.clientHeight) return;
    const dist = Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
    const atBottom = dist < 40;
    const out = new Uint8Array(18);
    const dv = new DataView(out.buffer);
    out[0] = kind;
    out[1] = (atBottom ? 1 : 0) | (deliberate ? 2 : 0) | (st.forward ? 4 : 0);
    dv.setBigUint64(2, msgId || 0n, true);
    dv.setFloat32(10, dist, true);
    dv.setFloat32(14, el.scrollTop || 0, true);
    emit(out);
  };

  const onWheel = (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    if (e.deltaY > 0) {
      st.forward = true;
      armForwardReset();
      send(1, lastSeenId(), true);
    } else if (e.deltaY < 0) {
      st.forward = false;
      send(2, 0n, false);
    }
  };
  const onTouchStart = (e) => {
    st.forward = false;
    st.touchY = e.touches && e.touches.length ? e.touches[0].clientY : null;
    send(3, 0n, false);
  };
  const onTouchMove = (e) => {
    if (st.touchY === null || !e.touches || e.touches.length !== 1) return;
    const dy = st.touchY - e.touches[0].clientY;
    if (dy >= 24) {
      st.forward = true;
      send(1, lastSeenId(), true);
    } else if (dy < 0) {
      st.forward = false;
      send(2, 0n, false);
    }
  };
  const onTouchEnd = (e) => {
    st.touchY = null;
    if (e.type === "touchcancel") st.forward = false;
    else if (st.forward) armForwardReset();
    send(4, lastSeenId(), false);
  };
  const onScroll = () => {
    syncUnreadLine();
    const top = el.scrollTop || 0;
    const prog = performance.now() < st.progUntil;
    if (!prog) {
      if (top < st.prevTop - 4) st.forward = false;
      else if (st.draggingBar && top > st.prevTop + 2) st.forward = true;
      captureAnchor();
    }
    if (st.forward) armForwardReset();
    st.prevTop = top;
    if (st.raf) return;
    st.raf = requestAnimationFrame(() => {
      st.raf = 0;
      syncUnreadLine();
      if (st.forward) send(1, lastSeenId(), true);
    });
  };
  const onInteract = (e) => {
    const target = e.target;
    if (!target || typeof target.closest !== "function") return;
    if (e.type === "pointerdown" && target === el) {
      st.draggingBar = true;
      return;
    }
    const row = target.closest("[data-msg-id]");
    if (!row || target.closest(".mark-unread, .UnreadLine") || e.altKey) return;
    if (e.type === "click" && !target.closest("button, a")) return;
    const v = Number(row.getAttribute("data-msg-id") || 0);
    if (Number.isFinite(v) && v > 0) send(5, BigInt(Math.trunc(v)), e.type !== "pointerdown");
  };
  const onWinUp = () => { st.draggingBar = false; };

  el.addEventListener("wheel", onWheel, { passive: true });
  el.addEventListener("touchstart", onTouchStart, { passive: true });
  el.addEventListener("touchmove", onTouchMove, { passive: true });
  el.addEventListener("touchend", onTouchEnd, { passive: true });
  el.addEventListener("touchcancel", onTouchEnd, { passive: true });
  el.addEventListener("scroll", onScroll, { passive: true });
  el.addEventListener("pointerdown", onInteract, true);
  el.addEventListener("click", onInteract, true);
  window.addEventListener("pointerup", onWinUp, { passive: true });

  const mo = new MutationObserver(() => requestAnimationFrame(keepAnchor));
  mo.observe(el, { childList: true, subtree: true });
  let ro = null;
  if (typeof ResizeObserver === "function") {
    ro = new ResizeObserver(() => requestAnimationFrame(keepAnchor));
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
  }
  requestAnimationFrame(syncUnreadLine);

  return () => {
    if (st.raf) cancelAnimationFrame(st.raf);
    if (st.fwdTimer) clearTimeout(st.fwdTimer);
    el.removeEventListener("wheel", onWheel);
    el.removeEventListener("touchstart", onTouchStart);
    el.removeEventListener("touchmove", onTouchMove);
    el.removeEventListener("touchend", onTouchEnd);
    el.removeEventListener("touchcancel", onTouchEnd);
    el.removeEventListener("scroll", onScroll);
    el.removeEventListener("pointerdown", onInteract, true);
    el.removeEventListener("click", onInteract, true);
    window.removeEventListener("pointerup", onWinUp);
    mo.disconnect();
    if (ro) ro.disconnect();
    if (el.__btFeed === st) delete el.__btFeed;
  };
}

const DOM_CALL_ALLOW = new Set([
  "scrollIntoView",
  "scrollToChild",
  "scrollToTop",
  "scrollToBottom",
  "scrollByPage",
  "setFeedForward",
  "play",
  "pause",
  "requestFullscreen",
  "setPointerCapture",
  "releasePointerCapture",
  "click",
  "select",
  "blur",
]);

function domCall({ el, data }) {
  if (!el || data.length < 4) return;
  const [method, next] = readU32Str(data, 0);
  if (!DOM_CALL_ALLOW.has(method)) return;
  const arg = TD.decode(data.subarray(next));
  if (method === "scrollToChild") {
    const [sel, offStr, beh] = arg.split("|");
    const child = sel ? el.querySelector(sel) : null;
    if (!child) return;
    const off = Number(offStr || 0) || 0;
    const top = Math.max(0, child.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - off);
    if (el.__btFeed) {
      el.__btFeed.progUntil = performance.now() + (beh === "smooth" ? 900 : 200);
      el.__btFeed.pinnedBottom = false;
      el.__btFeed.anchor = { el: child, off };
    }
    if (beh === "smooth") el.scrollTo({ top, behavior: "smooth" });
    else el.scrollTop = top;
    if (el.__btFeed) {
      el.__btFeed.prevTop = el.scrollTop;
      requestAnimationFrame(el.__btFeed.syncUnreadLine);
    }
    return;
  }
  if (method === "scrollToTop") {
    const [beh, guard] = arg.split("|");
    if (guard === "unless-input-overflows") {
      const ae = document.activeElement;
      if (ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT") && ae.scrollHeight > ae.clientHeight + 2) return;
    }
    if (el.__btFeed) {
      el.__btFeed.progUntil = performance.now() + (beh === "smooth" ? 900 : 200);
      el.__btFeed.pinnedBottom = false;
      el.__btFeed.forward = false;
      el.__btFeed.anchor = null;
    }
    if (beh === "smooth") el.scrollTo({ top: 0, behavior: "smooth" });
    else el.scrollTop = 0;
    if (el.__btFeed) {
      el.__btFeed.prevTop = el.scrollTop;
      requestAnimationFrame(el.__btFeed.syncUnreadLine);
    }
    return;
  }
  if (method === "scrollToBottom") {
    const [beh, guard] = arg.split("|");
    if (guard === "unless-input-overflows") {
      const ae = document.activeElement;
      if (ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT") && ae.scrollHeight > ae.clientHeight + 2) return;
    }
    if (el.__btFeed) {
      el.__btFeed.progUntil = performance.now() + (beh === "smooth" ? 900 : 200);
      el.__btFeed.pinnedBottom = true;
      el.__btFeed.anchor = null;
    }
    if (beh === "smooth") el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    else el.scrollTop = el.scrollHeight;
    if (el.__btFeed) {
      el.__btFeed.prevTop = el.scrollTop;
      requestAnimationFrame(el.__btFeed.syncUnreadLine);
    }
    return;
  }
  if (method === "scrollByPage") {
    const dir = Number(arg || 0) < 0 ? -1 : 1;
    const step = Math.max(120, Math.round((el.clientHeight || 400) * 0.85)) * dir;
    const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
    const nextTop = Math.max(0, Math.min(maxTop, el.scrollTop + step));
    if (el.__btFeed) {
      el.__btFeed.progUntil = performance.now() + 500;
      el.__btFeed.anchor = null;
      el.__btFeed.forward = dir > 0;
      el.__btFeed.pinnedBottom = dir > 0 && (maxTop - nextTop) < 40 && !el.querySelector(".newer-status");
    }
    el.scrollTo({ top: nextTop, behavior: "smooth" });
    if (el.__btFeed) {
      el.__btFeed.prevTop = el.scrollTop;
      requestAnimationFrame(el.__btFeed.syncUnreadLine);
    }
    return;
  }
  if (method === "setFeedForward") {
    if (el.__btFeed) {
      el.__btFeed.forward = arg === "1";
      if (arg === "1") {
        if (el.__btFeed.fwdTimer) clearTimeout(el.__btFeed.fwdTimer);
        el.__btFeed.fwdTimer = setTimeout(() => {
          if (el.__btFeed) {
            el.__btFeed.fwdTimer = 0;
            el.__btFeed.forward = false;
          }
        }, 700);
      }
    }
    return;
  }
  if (typeof el[method] !== "function") return;
  if (method === "scrollIntoView") {
    el.scrollIntoView({ block: arg || "nearest", behavior: "smooth" });
  } else if (method === "setPointerCapture" || method === "releasePointerCapture") {
    el[method](Number(arg) | 0);
  } else {
    const res = el[method]();
    if (res && typeof res.catch === "function") res.catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Compact binary Canvas 2D renderer (`web.canvas.draw`)
// ---------------------------------------------------------------------------

function canvasDraw({ el, data }) {
  if (!el || typeof el.getContext !== "function" || !data.length) return;
  const ctx = el.getContext("2d");
  if (!ctx) return;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let p = 0;
  const n = data.length;
  const f32 = () => { const v = dv.getFloat32(p, true); p += 4; return v; };
  const str16 = () => {
    const l = dv.getUint16(p, true);
    p += 2;
    const s = TD.decode(data.subarray(p, p + l));
    p += l;
    return s;
  };
  while (p < n) {
    const op = data[p++];
    if (op === 1) { // CV_RESIZE
      const w = f32(), h = f32();
      const dpr = window.devicePixelRatio || 1;
      const bw = Math.max(1, Math.round(w * dpr));
      const bh = Math.max(1, Math.round(h * dpr));
      if (el.width !== bw) el.width = bw;
      if (el.height !== bh) el.height = bh;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else if (op === 2) { // CV_CLEAR
      ctx.clearRect(f32(), f32(), f32(), f32());
    } else if (op === 3) { // CV_FILL_STYLE
      ctx.fillStyle = str16();
    } else if (op === 4) { // CV_STROKE_STYLE
      ctx.strokeStyle = str16();
    } else if (op === 5) { // CV_LINE_WIDTH
      ctx.lineWidth = f32();
    } else if (op === 6) { // CV_FILL_RECT
      ctx.fillRect(f32(), f32(), f32(), f32());
    } else if (op === 7) { // CV_STROKE_RECT
      ctx.strokeRect(f32(), f32(), f32(), f32());
    } else if (op === 8) { // CV_LINE
      ctx.beginPath();
      ctx.moveTo(f32(), f32());
      ctx.lineTo(f32(), f32());
      ctx.stroke();
    } else if (op === 9) { // CV_CIRCLE
      const x = f32(), y = f32(), r = f32(), fill = !!data[p++];
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
      if (fill) ctx.fill(); else ctx.stroke();
    } else if (op === 10) { // CV_TEXT
      const x = f32(), y = f32(), font = str16(), text = str16();
      if (font) ctx.font = font;
      ctx.fillText(text, x, y);
    } else if (op === 11) {
      ctx.save();
    } else if (op === 12) {
      ctx.restore();
    } else if (op === 13) {
      ctx.translate(f32(), f32());
    } else if (op === 14) {
      ctx.scale(f32(), f32());
    } else if (op === 15) {
      const points = dv.getUint16(p, true);
      p += 2;
      ctx.beginPath();
      for (let i = 0; i < points; i++) ctx.lineTo(f32(), f32());
      ctx.stroke();
    } else {
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Low-latency AudioWorklet DSP (`web.audio.*`)
// ---------------------------------------------------------------------------

const audioSessions = new Map();

function audioStart({ reqId, data, signal, emit, fail }) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) throw new Error("WebAudio unavailable");
  if (data.length < 13) throw new Error("Invalid audio config");
  const useMic = !!data[0];
  const [workletUrl, o1] = readU32Str(data, 1);
  const [procName, o2] = readU32Str(data, o1);
  const [wasmUrl] = readU32Str(data, o2);

  // An iPhone in silent mode mutes web audio unless the page asks for playback.
  if (navigator.audioSession && !useMic) navigator.audioSession.type = "playback";
  const ac = new AudioCtx({ latencyHint: "interactive" });
  // Browsers keep the context silent until a gesture, and iOS interrupts it
  // after a call or a tab switch. Any later gesture brings the sound back.
  const wake = () => { if (ac.state !== "running" && ac.state !== "closed") ac.resume().catch(() => {}); };
  for (const type of ["pointerdown", "pointerup", "keydown"]) window.addEventListener(type, wake, { capture: true, signal });
  wake();
  let stream = null;
  let source = null;
  let node = null;
  let closed = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    audioSessions.delete(reqId);
    try { if (node) node.disconnect(); } catch {}
    try { if (source) source.disconnect(); } catch {}
    if (stream) for (const t of stream.getTracks()) t.stop();
    ac.close().catch(() => {});
  };

  (async () => {
    try {
      await ac.audioWorklet.addModule(workletUrl || "/bite-audio-worklet.js");
      if (closed || signal.aborted) { cleanup(); return; }
      let wasmBytes = null;
      if (wasmUrl) {
        const res = await fetch(wasmUrl);
        if (!res.ok) throw new Error(`Failed to fetch DSP wasm (${res.status})`);
        wasmBytes = await res.arrayBuffer();
      }
      if (closed || signal.aborted) { cleanup(); return; }
      node = new AudioWorkletNode(ac, procName || "bite-dsp", {
        numberOfInputs: useMic ? 1 : 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: wasmBytes ? { wasmBytes } : undefined,
      });
      node.port.onmessage = (ev) => {
        if (closed || signal.aborted) return;
        const d = ev.data;
        if (d instanceof Uint8Array) emit(d);
        else if (d instanceof ArrayBuffer) emit(new Uint8Array(d));
        else if (typeof d === "string") emit(d);
        else if (d !== undefined) emit(JSON.stringify(d));
      };
      if (useMic) {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (closed || signal.aborted) { cleanup(); return; }
        source = ac.createMediaStreamSource(stream);
        source.connect(node);
      }
      const analyser = ac.createAnalyser();
      node.connect(analyser);
      node.connect(ac.destination);
      audioSessions.set(reqId, { ac, node, analyser });
      emit(`ready:${ac.sampleRate}`);
    } catch (err) {
      cleanup();
      if (!signal.aborted) fail(String((err && err.message) || err));
    }
  })();

  return cleanup;
}

function audioParam({ data }) {
  if (data.length < 12) return;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const reqId = dv.getUint32(0, true);
  const value = dv.getFloat32(4, true);
  const [name] = readU32Str(data, 8);
  const sess = audioSessions.get(reqId);
  if (!sess || !sess.node) return;
  const param = sess.node.parameters && sess.node.parameters.get(name);
  if (param) {
    param.setTargetAtTime(value, sess.ac.currentTime, 0.01);
  } else {
    sess.node.port.postMessage({ type: "param", name, value });
  }
}

// Sends the newest output samples as f32 once per frame while there is sound,
// then a single block of zeros when it stops.
function audioWave({ data, signal, emit }) {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const analyser = audioSessions.get(dv.getUint32(0, true))?.analyser;
  if (!analyser) throw new Error("Audio session is not running");
  analyser.fftSize = dv.getUint32(4, true);
  let sounding = true;
  let frame = 0;
  const tick = () => {
    if (signal.aborted) return;
    frame = requestAnimationFrame(tick);
    const wave = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(wave);
    const loud = wave.some((v) => Math.abs(v) > 0.0002);
    if (!loud) wave.fill(0);
    if (loud || sounding) emit(wave);
    sounding = loud;
  };
  tick();
  return () => cancelAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// Instrument input: drags, physical keys and MIDI (`web.input.*`)
// ---------------------------------------------------------------------------

// Reports each finger or mouse drag on an element, also when it leaves the
// element: u8 phase (0 down, 1 move, 2 up, 3 cancel), u32 pointer, f32 x, y,
// width, height. CSS `touch-action` decides whether a touch may scroll instead.
function inputDrag({ el, signal, emit }) {
  const live = new Map();
  const send = (phase, ev) => {
    const r = live.get(ev.pointerId);
    const out = new Uint8Array(21), dv = new DataView(out.buffer);
    out[0] = phase;
    dv.setUint32(1, ev.pointerId >>> 0, true);
    [ev.clientX - r.left, ev.clientY - r.top, r.width, r.height].forEach((v, i) => dv.setFloat32(5 + i * 4, v, true));
    emit(out);
  };
  el.addEventListener("pointerdown", (ev) => {
    if (ev.button) return;
    live.set(ev.pointerId, el.getBoundingClientRect());
    el.setPointerCapture(ev.pointerId);
    send(0, ev);
  }, { signal });
  el.addEventListener("pointermove", (ev) => { if (live.has(ev.pointerId)) send(1, ev); }, { signal });
  for (const [type, phase] of [["pointerup", 2], ["pointercancel", 3], ["lostpointercapture", 3]]) {
    el.addEventListener(type, (ev) => {
      if (!live.has(ev.pointerId)) return;
      send(phase, ev);
      live.delete(ev.pointerId);
    }, { signal });
  }
  return () => live.clear();
}

// Reports the listed physical keys (KeyboardEvent.code, one per line) as
// "+KeyZ" and "-KeyZ", and "!" when the page loses the keyboard, because no
// release follows then. The element also gets data-focus="tab" while someone
// moves with Tab, so focus rings can stay hidden during play.
function inputKeys({ el, data, signal, emit }) {
  const codes = new Set(TD.decode(data).split("\n"));
  const down = new Set();
  const lost = () => { down.clear(); emit("!"); };
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Tab") el.dataset.focus = "tab";
    if (!codes.has(ev.code) || ev.ctrlKey || ev.altKey || ev.metaKey || ev.isComposing) return;
    if (ev.target.matches?.("input, textarea, select, [contenteditable=true]")) return;
    ev.preventDefault();
    if (ev.repeat || down.has(ev.code)) return;
    down.add(ev.code);
    emit("+" + ev.code);
  }, { signal });
  window.addEventListener("keyup", (ev) => { if (down.delete(ev.code)) emit("-" + ev.code); }, { signal });
  window.addEventListener("pointerdown", () => delete el.dataset.focus, { capture: true, signal });
  window.addEventListener("blur", lost, { signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) lost(); }, { signal });
  return () => down.clear();
}

// Reports MIDI input. Byte 0 is the kind: 0 = message (device, status, data
// bytes), 1 = device names, one per line, 2 = device gone (device). With
// data[0] set it never opens a permission prompt and finishes with "ask".
async function inputMidi({ data, signal, emit }) {
  if (!navigator.requestMIDIAccess) throw new Error("unsupported");
  if (data[0]) {
    const p = await navigator.permissions?.query({ name: "midi", sysex: false }).catch(() => null);
    if (p?.state !== "granted") return "ask";
  }
  const access = await navigator.requestMIDIAccess({ sysex: false }).catch(() => { throw new Error("denied"); });
  if (signal.aborted) return;
  const ids = [];
  let live = new Map();
  const bind = () => {
    const next = new Map();
    for (const port of access.inputs.values()) {
      if (port.state === "disconnected") continue;
      if (!ids.includes(port.id)) ids.push(port.id);
      const device = ids.indexOf(port.id);
      next.set(device, port);
      port.onmidimessage = (ev) => emit(Uint8Array.of(0, device, ...ev.data));
    }
    for (const device of live.keys()) if (!next.has(device)) emit(Uint8Array.of(2, device));
    live = next;
    emit(TE.encode("\x01" + [...live.values()].map((p) => p.name || "MIDI keyboard").join("\n")));
  };
  access.onstatechange = bind;
  bind();
  return () => {
    access.onstatechange = null;
    for (const port of live.values()) port.onmidimessage = null;
  };
}

function envPlatform() {
  return TE.encode(navigator.platform || navigator.userAgent || "");
}

export const bridge = {
  "web.env.platform": envPlatform,
  "web.storage.get": storageGet,
  "web.storage.set": storageSet,
  "web.storage.remove": storageRemove,
  "web.idb.get": idbGet,
  "web.idb.set": idbSet,
  "web.idb.delete": idbDelete,
  "web.idb.keys": idbKeys,
  "web.geo.current": geoCurrent,
  "web.geo.watch": geoWatch,
  "web.dom.resize": domResize,
  "web.dom.intersect": domIntersect,
  "web.dom.feed_watch": domFeedWatch,
  "web.dom.call": domCall,
  "web.canvas.draw": canvasDraw,
  "web.audio.start": audioStart,
  "web.audio.param": audioParam,
  "web.audio.wave": audioWave,
  "web.input.drag": inputDrag,
  "web.input.keys": inputKeys,
  "web.input.midi": inputMidi,
};

export default bridge;
