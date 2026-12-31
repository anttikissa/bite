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

const DOM_CALL_ALLOW = new Set([
  "scrollIntoView",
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

  // Create AudioContext synchronously inside user gesture activation.
  const ac = new AudioCtx({ latencyHint: "interactive" });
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
      if (ac.state === "suspended") await ac.resume();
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
      }, ...(wasmBytes ? [] : []));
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
      node.connect(ac.destination);
      audioSessions.set(reqId, { ac, node });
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
  "web.dom.call": domCall,
  "web.canvas.draw": canvasDraw,
  "web.audio.start": audioStart,
  "web.audio.param": audioParam,
};

export default bridge;
