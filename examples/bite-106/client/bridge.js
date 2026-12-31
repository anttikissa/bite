const ports = new WeakMap();

export function param({ el, data }) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  ports.get(el).postMessage({ id: view.getUint32(0, true), value: view.getFloat32(4, true) });
}

export function audio({ el, emit, signal, fail }) {
  if (navigator.audioSession) navigator.audioSession.type = "playback";
  const ac = new AudioContext({ latencyHint: "interactive" });
  const wake = () => { if (ac.state !== "running") ac.resume().catch(fail); };
  for (const type of ["pointerdown", "pointerup", "touchstart", "keydown"]) {
    window.addEventListener(type, wake, { capture: true, signal });
  }
  wake();
  let stop;
  Promise.all([
    WebAssembly.compileStreaming(fetch(new URL("./engine.wasm", import.meta.url), { signal })),
    ac.audioWorklet.addModule(new URL("./worklet.js", import.meta.url)),
  ]).then(([module]) => {
    if (signal.aborted) return;
    const node = new AudioWorkletNode(ac, "bite-106", {
      numberOfInputs: 0, outputChannelCount: [2], processorOptions: { module },
    });
    node.onprocessorerror = () => fail("Synth processor failed");
    ports.set(el, node.port);
    node.port.onmessage = ({ data }) => emit(data);
    const analyser = ac.createAnalyser();
    node.connect(analyser).connect(ac.destination);
    stop = scope(el, analyser);
  }).catch(fail);
  return () => {
    stop?.();
    ports.delete(el);
    ac.close();
  };
}

function scope(canvas, analyser) {
  const ctx = canvas.getContext("2d");
  const samples = new Float32Array(analyser.fftSize);
  const shown = samples.length / 2;
  let frame, dirty = true;
  const resize = new ResizeObserver(([{ contentRect: { width, height } }]) => {
    canvas.width = width * devicePixelRatio;
    canvas.height = height * devicePixelRatio;
    dirty = true;
  });
  resize.observe(canvas);
  function draw() {
    frame = requestAnimationFrame(draw);
    analyser.getFloatTimeDomainData(samples);
    const loud = samples.some(v => Math.abs(v) > 0.0002);
    if (!loud && !dirty) return;
    dirty = loud;
    if (!loud) samples.fill(0);
    let low = 0;
    for (let i = 1; i < shown; i++) if (samples[i] < samples[low]) low = i;
    let start = low;
    while (start < shown && samples[start] < 0) start++;
    if (start === shown) start = low;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.beginPath();
    for (let i = 0; i < shown; i += 2) {
      const v = samples[start + i];
      ctx.lineTo(i * width / (shown - 2), height * (0.5 - 0.44 * v * 2.4 / (1 + 1.4 * Math.abs(v))));
    }
    for (const [size, color] of [[7, "#12ff9629"], [3, "#50ffaf73"], [1.3, "#d2ffdf"]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = size * devicePixelRatio;
      ctx.stroke();
    }
  }
  draw();
  return () => { resize.disconnect(); cancelAnimationFrame(frame); };
}

export function drag({ el, signal, emit }) {
  const isKeys = el.classList.contains("Keys");
  const isFader = el.classList.contains("fader");
  const useTouch = isKeys && ("ontouchstart" in window || navigator.maxTouchPoints > 0);
  const pointers = new Map();
  const touches = new Map();
  let nextPid = 1;

  const send = (phase, pid, x, y, r) => {
    const out = new Uint8Array(21), dv = new DataView(out.buffer);
    out[0] = phase;
    dv.setUint32(1, pid >>> 0, true);
    [x - r.left, y - r.top, r.width, r.height].forEach((v, i) => dv.setFloat32(5 + i * 4, v, true));
    emit(out);
  };

  const releaseAll = () => {
    for (const { pid, r } of pointers.values()) send(3, pid, r.left, r.top, r);
    pointers.clear();
    for (const { pid, r } of touches.values()) send(3, pid, r.left, r.top, r);
    touches.clear();
  };

  // Use TouchEvents on touch-capable keyboards so every touch event reconciles
  // against ev.touches (the active fingers on glass) instead of relying on
  // WebKit's setPointerCapture/pointerup, which can drop releases on iPadOS.
  if (useTouch) {
    const reconcile = (ev) => {
      if (!touches.size) return;
      for (const [id, entry] of touches) {
        let alive = false;
        for (let i = 0; i < ev.touches.length; i++) {
          if (ev.touches[i].identifier === id) { alive = true; break; }
        }
        if (!alive) {
          touches.delete(id);
          send(3, entry.pid, entry.r.left, entry.r.top, entry.r);
        }
      }
    };
    el.addEventListener("touchstart", (ev) => {
      let handled = false;
      reconcile(ev);
      const r = el.getBoundingClientRect();
      for (const t of ev.changedTouches) {
        if (t.touchType === "stylus") continue;
        handled = true;
        const prev = touches.get(t.identifier);
        if (prev) send(3, prev.pid, prev.r.left, prev.r.top, prev.r);
        const entry = { pid: nextPid++, r };
        touches.set(t.identifier, entry);
        send(0, entry.pid, t.clientX, t.clientY, r);
      }
      if (handled) ev.preventDefault();
    }, { passive: false, signal });
    window.addEventListener("touchstart", reconcile, { passive: true, signal });
    window.addEventListener("touchmove", (ev) => {
      for (const t of ev.changedTouches) {
        const entry = touches.get(t.identifier);
        if (entry) send(1, entry.pid, t.clientX, t.clientY, entry.r);
      }
      reconcile(ev);
    }, { passive: true, signal });
    for (const [type, phase] of [["touchend", 2], ["touchcancel", 3]]) {
      window.addEventListener(type, (ev) => {
        for (const t of ev.changedTouches) {
          const entry = touches.get(t.identifier);
          if (!entry) continue;
          touches.delete(t.identifier);
          send(phase, entry.pid, t.clientX, t.clientY, entry.r);
        }
        reconcile(ev);
      }, { passive: true, signal });
    }
  }

  el.addEventListener("pointerdown", (ev) => {
    if (ev.button) return;
    if (useTouch && ev.pointerType === "touch") return;
    const prev = pointers.get(ev.pointerId);
    if (prev) send(3, prev.pid, prev.r.left, prev.r.top, prev.r);
    const entry = { pid: nextPid++, r: el.getBoundingClientRect() };
    pointers.set(ev.pointerId, entry);
    if (ev.pointerType !== "touch" || ev.target !== el || !isFader) {
      try { el.setPointerCapture(ev.pointerId); } catch {}
    }
    send(0, entry.pid, ev.clientX, ev.clientY, entry.r);
  }, { signal });

  window.addEventListener("pointermove", (ev) => {
    const entry = pointers.get(ev.pointerId);
    if (!entry) return;
    if (ev.pointerType === "mouse" && ev.buttons === 0) {
      pointers.delete(ev.pointerId);
      send(2, entry.pid, ev.clientX, ev.clientY, entry.r);
      return;
    }
    send(1, entry.pid, ev.clientX, ev.clientY, entry.r);
  }, { signal });

  const endPointer = (phase) => (ev) => {
    const entry = pointers.get(ev.pointerId);
    if (!entry) return;
    pointers.delete(ev.pointerId);
    send(phase, entry.pid, ev.clientX, ev.clientY, entry.r);
  };
  window.addEventListener("pointerup", endPointer(2), { signal });
  window.addEventListener("pointercancel", endPointer(3), { signal });
  el.addEventListener("lostpointercapture", endPointer(3), { signal });
  window.addEventListener("blur", releaseAll, { signal });
  window.addEventListener("pagehide", releaseAll, { signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) releaseAll(); }, { signal });
  return () => { pointers.clear(); touches.clear(); };
}

// Reports the listed physical keys (KeyboardEvent.code, one per line) as
// "+KeyZ" and "-KeyZ", and "!" when the page loses the keyboard, because no
// release follows then. The element also gets data-focus="tab" while someone
// moves with Tab, so focus rings can stay hidden during play.
export function keys({ el, data, signal, emit }) {
  const codes = new Set(new TextDecoder().decode(data).split("\n"));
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
export async function midi({ data, signal, emit }) {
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
    emit(new TextEncoder().encode("\x01" + [...live.values()].map((p) => p.name || "MIDI keyboard").join("\n")));
  };
  access.onstatechange = bind;
  bind();
  return () => {
    access.onstatechange = null;
    for (const port of live.values()) port.onmidimessage = null;
  };
}
