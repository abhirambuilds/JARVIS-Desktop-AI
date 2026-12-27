class JarvisCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frame = new Float32Array(320)
    this.offset = 0
  }

  process(inputs) {
    const samples = inputs[0]?.[0]
    if (!samples) return true
    for (const value of samples) {
      this.frame[this.offset++] = value
      if (this.offset === this.frame.length) {
        this.port.postMessage(this.frame, [this.frame.buffer])
        this.frame = new Float32Array(320)
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('jarvis-capture', JarvisCapture)
