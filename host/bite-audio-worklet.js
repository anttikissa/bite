// Zero-GC AudioWorkletProcessor host for freestanding Blood DSP WASM modules.
// Exported Blood WASM ABI. Slices are passed as (pointer, length in f32):
//   - dsp_open(sample_rate: f32) -> u64
//   - dsp_param(handle: u64, id: u32, value: f32)
//   - dsp_process(handle: u64, input: [f32], mut out: [f32])
//     input holds one mono block, or nothing without a microphone.
//     out holds the left block followed by the right block.
// Falls back to a built-in low-latency gain/sine processor when no WASM is loaded.

const BLOCK = 128;

class BiteDspProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.ex = null;
    this.gain = 0.5;
    this.freq = 0;
    this.phase = 0;

    const wasmBytes = options?.processorOptions?.wasmBytes;
    // Compile before the first message arrives, so no parameter can be lost.
    if (wasmBytes) {
      try {
        const ex = new WebAssembly.Instance(new WebAssembly.Module(wasmBytes)).exports;
        ex.__wasm_call_ctors?.();
        this.handle = ex.dsp_open(sampleRate);
        this.inPtr = ex.blood_alloc(BLOCK * 4, 16);
        this.outPtr = ex.blood_alloc(BLOCK * 8, 16);
        this.ex = ex;
        this.port.postMessage("wasm-ready");
      } catch (err) {
        this.port.postMessage(`wasm-error:${err?.message || err}`);
      }
    }

    this.port.onmessage = ({ data: m }) => {
      if (m?.type !== "param") return;
      if (m.name === "gain") this.gain = m.value;
      if (m.name === "freq") this.freq = m.value;
      if (this.ex) {
        const id = Number(m.name);
        this.ex.dsp_param(this.handle, Number.isFinite(id) ? id : this.paramKey(m.name), m.value);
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

  // Memory can grow, which detaches old views. Rebuild them only then.
  views() {
    const buf = this.ex.memory.buffer;
    if (this.buf !== buf) {
      this.buf = buf;
      this.inView = new Float32Array(buf, this.inPtr, BLOCK);
      this.left = new Float32Array(buf, this.outPtr, BLOCK);
      this.right = new Float32Array(buf, this.outPtr + BLOCK * 4, BLOCK);
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    if (!out?.length) return true;
    const outL = out[0];
    const inp = inputs[0]?.[0];

    if (this.ex) {
      this.views();
      if (inp) this.inView.set(inp);
      this.ex.dsp_process(this.handle, this.inPtr, inp ? BLOCK : 0, this.outPtr, BLOCK * 2);
      this.views();
      outL.set(this.left);
      out[1]?.set(this.right);
      return true;
    }

    const step = this.freq > 0 ? (2 * Math.PI * this.freq) / sampleRate : 0;
    for (let i = 0; i < outL.length; i++) {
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
