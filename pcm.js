// Sample aggregation happens on the audio thread, independently of repainting.
class StudioInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(4096);
    this.count = 0;
    this.done = false;
    this.port.onmessage = () => {
      this.done = true;
      if (this.count) this.port.postMessage(this.samples.slice(0,this.count));
      this.port.postMessage(null);
    };
  }
  process(inputs) {
    if (this.done) return false;
    const block = inputs[0][0];
    if (block) {
      for (let i=0; i<block.length; i++) {
        this.samples[this.count++] = block[i];
        if (this.count === this.samples.length) {
          this.port.postMessage(this.samples,[this.samples.buffer]);
          this.samples = new Float32Array(4096);
          this.count = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('studio-input', StudioInput);
