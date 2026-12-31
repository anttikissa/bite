class SynthProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    const ex = new WebAssembly.Instance(processorOptions.module).exports;
    ex.__wasm_call_ctors?.();
    this.ex = ex;
    this.handle = ex.dsp_open(sampleRate);
    this.ptr = ex.blood_alloc(128 * 8, 16);
    this.port.onmessage = ({ data }) => ex.dsp_param(this.handle, data.id, data.value);
    this.port.postMessage("ready");
  }

  process(_, [[left, right]]) {
    const n = left.length;
    this.ex.dsp_process(this.handle, 0, 0, this.ptr, n * 2);
    const buffer = this.ex.memory.buffer;
    if (this.left?.buffer !== buffer) {
      this.left = new Float32Array(buffer, this.ptr, n);
      this.right = new Float32Array(buffer, this.ptr + n * 4, n);
    }
    left.set(this.left);
    right.set(this.right);
    return true;
  }
}

registerProcessor("bite-106", SynthProcessor);
