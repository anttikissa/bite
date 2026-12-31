const ports = new WeakMap();

export function param({ el, data }) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  ports.get(el).postMessage({ id: view.getUint32(0, true), value: view.getFloat32(4, true) });
}

export function audio({ el, emit, signal, fail }) {
  if (navigator.audioSession) navigator.audioSession.type = "playback";
  const ac = new AudioContext({ latencyHint: "interactive" });
  const wake = () => { if (ac.state !== "running") ac.resume().catch(fail); };
  for (const type of ["pointerdown", "pointerup", "keydown"]) {
    window.addEventListener(type, wake, { capture: true, signal });
  }
  wake();
  let stop;
  Promise.all([
    WebAssembly.compileStreaming(fetch(new URL("../wasm/examples/bite-106-engine.wasm", import.meta.url), { signal })),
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
    if (ev.pointerType !== "touch" || ev.target !== el || !el.classList.contains("fader")) el.setPointerCapture(ev.pointerId);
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
