/**
 * AudioWorkletProcessor para captura leve de microfone em chunks de 80 ms
 * (1280 amostras em 16 kHz, mono Float32Array [-1, 1]) para Sherpa-ONNX KWS.
 */
const TARGET_RATE = 16000;
const CHUNK_SIZE = 1280; // 80 ms @ 16 kHz

class Pcm16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / TARGET_RATE;
    this.buffer = new Float32Array(CHUNK_SIZE);
    this.offset = 0;
    this.phase = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel || channel.length === 0) return true;

    // Downsample linear simples para 16 kHz (suficiente para KWS de voz).
    // Clamp estrito para [-1, 1] exigido pelo @sherpaw/kws (evita RangeError em picos/AGC).
    while (this.phase < channel.length) {
      const idx = Math.floor(this.phase);
      const frac = this.phase - idx;
      const a = channel[idx];
      const b = idx + 1 < channel.length ? channel[idx + 1] : a;
      const raw = a + (b - a) * frac;
      this.buffer[this.offset++] = Number.isFinite(raw)
        ? Math.max(-1, Math.min(1, raw))
        : 0;

      if (this.offset >= CHUNK_SIZE) {
        const chunk = this.buffer;
        this.port.postMessage(chunk, [chunk.buffer]);
        this.buffer = new Float32Array(CHUNK_SIZE);
        this.offset = 0;
      }
      this.phase += this.ratio;
    }

    this.phase -= channel.length;
    return true;
  }
}

registerProcessor('pcm-16k-processor', Pcm16kProcessor);
