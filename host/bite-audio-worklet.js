// Zero-GC AudioWorkletProcessor host for freestanding Blood DSP WASM modules.
// Optional exported Blood WASM ABI:
//   - dsp_init(sample_rate: f32)
//   - dsp_in_ptr() -> u32      (preallocated f32[128] input buffer)
//   - dsp_out_ptr() -> u32     (preallocated f32[128] output buffer)
//   - dsp_param(id: u32, value: f32)
//   - dsp_process(frames: u32)
// Falls back to a built-in low-latency gain/sine processor when no WASM is loaded.

class BiteDspProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.ex = null;
    this.inPtr = 0;
    this.outPtr = 0;
    this.gain = 0.5;
    this.freq = 0;
    this.phase = 0;
    this.paramIds = new Map();

    const wasmBytes = options && options.processorOptions && options.processorOptions.wasmBytes;
    if (wasmBytes) {
      WebAssembly.instantiate(wasmBytes).then(({ instance }) => {
        const ex = instance.exports;
        if (typeof ex.__wasm_call_ctors === "function") ex.__wasm_call_ctors();
        if (typeof ex.dsp_init === "function") ex.dsp_init(sampleRate);
        this.inPtr = typeof ex.dsp_in_ptr === "function" ? (ex.dsp_in_ptr() >>> 0) : 0;
        this.outPtr = typeof ex.dsp_out_ptr === "function" ? (ex.dsp_out_ptr() >>> 0) : 0;
        this.ex = ex;
        this.port.postMessage("wasm-ready");
      }).catch((err) => {
        this.port.postMessage(`wasm-error:${err && err.message || err}`);
      });
    }

    this.port.onmessage = (ev) => {
      const m = ev.data;
      if (!m || m.type !== "param") return;
      if (m.name === "gain") this.gain = m.value;
      if (m.name === "freq") this.freq = m.value;
      if (this.ex && typeof this.ex.dsp_param === "function") {
        const id = Number.isFinite(Number(m.name)) ? (Number(m.name) | 0) : this.paramKey(m.name);
        this.ex.dsp_param(id, m.value);
      }
    };
  }

  paramKey(name) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < name.length; i++) {
      h ^= name.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }

  process(inputs, outputs) {
    const out = outputs[0];
    if (!out || !out.length) return true;
    const outL = out[0];
    const frames = outL.length;
    const inp = inputs[0] && inputs[0][0];

    if (this.ex && typeof this.ex.dsp_process === "function" && this.outPtr) {
      const buf = this.ex.memory.buffer;
      if (inp && this.inPtr) {
        new Float32Array(buf, this.inPtr, frames).set(inp);
      }
      this.ex.dsp_process(frames >>> 0);
      const rendered = new Float32Array(this.ex.memory.buffer, this.outPtr, frames);
      outL.set(rendered);
      for (let ch = 1; ch < out.length; ch++) out[ch].set(rendered);
      return true;
    }

    const step = this.freq > 0 ? (2 * Math.PI * this.freq) / sampleRate : 0;
    for (let i = 0; i < frames; i++) {
      let s = inp ? inp[i] : 0;
      if (step > 0) {
        s += Math.sin(this.phase) * 0.25;
        this.phase += step;
        if (this.phase >= Math.PI * 2) this.phase -= Math.PI * 2;
      }
      outL[i] = s * this.gain;
    }
    for (let ch = 1; ch < out.length; ch++) out[ch].set(outL);
    return true;
  }
}

registerProcessor("bite-dsp", BiteDspProcessor);
