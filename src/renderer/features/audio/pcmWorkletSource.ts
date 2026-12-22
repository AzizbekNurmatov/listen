/**
 * Self-contained AudioWorkletProcessor script loaded via Blob URL so it works identically
 * under electron-vite dev server and packaged file:// production builds.
 *
 * Reads the AudioContext's actual runtime `sampleRate`, mixes channels to mono,
 * resamples to 16,000 Hz using anti-aliasing box averaging, converts to signed 16-bit
 * Linear PCM, and emits fixed 100 ms chunks (1,600 samples = 3,200 bytes) with transferable buffers.
 */
export const PCM_WORKLET_PROCESSOR_NAME = 'cue-pcm16-processor'

export const PCM_WORKLET_SOURCE = `
class CuePcm16Processor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    const opts = (options && options.processorOptions) || {}
    this.targetSampleRate = opts.targetSampleRate || 16000
    this.chunkSamples = opts.chunkSamples || 1600
    this.phase = 0
    this.lastSample = 0
    this.hasLastSample = false
    this.buffer = new Float32Array(this.chunkSamples)
    this.bufferOffset = 0
    this.meterSumSq = 0
    this.meterPeak = 0
    this.meterCount = 0
    this.meterEmitSamples = Math.max(1, Math.round(sampleRate * 0.05))
  }

  process(inputs) {
    const input = inputs[0]
    if (!input || input.length === 0 || !input[0] || input[0].length === 0) {
      return true
    }

    const frameLength = input[0].length
    const channels = input.length
    const mono = new Float32Array(frameLength)

    if (channels === 1) {
      mono.set(input[0])
    } else {
      const scale = 1 / channels
      for (let i = 0; i < frameLength; i++) {
        let sum = 0
        for (let c = 0; c < channels; c++) {
          sum += input[c][i] || 0
        }
        mono[i] = sum * scale
      }
    }

    // Accumulate input-rate meter stats (~20 Hz updates)
    for (let i = 0; i < frameLength; i++) {
      const s = mono[i]
      const abs = s < 0 ? -s : s
      if (abs > this.meterPeak) this.meterPeak = abs
      this.meterSumSq += s * s
    }
    this.meterCount += frameLength

    if (this.meterCount >= this.meterEmitSamples) {
      const rms = Math.sqrt(this.meterSumSq / this.meterCount)
      this.port.postMessage({ type: 'level', rms, peak: this.meterPeak })
      this.meterSumSq = 0
      this.meterPeak = 0
      this.meterCount = 0
    }

    // Resample to targetSampleRate (16 kHz)
    const ratio = sampleRate / this.targetSampleRate
    let position = this.phase

    while (position < mono.length) {
      let sample
      if (ratio === 1) {
        sample = mono[Math.floor(position)]
      } else if (ratio > 1) {
        const start = position
        const end = Math.min(mono.length, position + ratio)
        const iStart = Math.floor(start)
        const iEnd = Math.ceil(end)
        let weightedSum = 0
        let totalWeight = 0
        for (let i = iStart; i < iEnd && i < mono.length; i++) {
          const segStart = start > i ? start : i
          const segEnd = end < i + 1 ? end : i + 1
          const w = segEnd - segStart
          if (w > 0) {
            weightedSum += mono[i] * w
            totalWeight += w
          }
        }
        sample = totalWeight > 0 ? weightedSum / totalWeight : mono[Math.min(iStart, mono.length - 1)]
      } else {
        const idx = Math.floor(position)
        const frac = position - idx
        const s0 = idx < 0 ? (this.hasLastSample ? this.lastSample : mono[0]) : mono[Math.min(idx, mono.length - 1)]
        const s1 = mono[Math.min(idx + 1, mono.length - 1)]
        sample = s0 + (s1 - s0) * frac
      }

      this.buffer[this.bufferOffset++] = sample
      if (this.bufferOffset >= this.chunkSamples) {
        this.emitChunk()
      }
      position += ratio
    }

    this.phase = position - mono.length
    this.lastSample = mono[mono.length - 1]
    this.hasLastSample = true
    return true
  }

  emitChunk() {
    const pcm = new Int16Array(this.chunkSamples)
    let sumSq = 0
    let peak = 0
    for (let i = 0; i < this.chunkSamples; i++) {
      const clamped = Math.max(-1, Math.min(1, this.buffer[i]))
      const abs = clamped < 0 ? -clamped : clamped
      if (abs > peak) peak = abs
      sumSq += clamped * clamped
      pcm[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff)
    }
    const rms = Math.sqrt(sumSq / this.chunkSamples)
    this.port.postMessage(
      { type: 'chunk', pcm: pcm.buffer, rms, peak },
      [pcm.buffer]
    )
    this.bufferOffset = 0
  }
}

registerProcessor('${PCM_WORKLET_PROCESSOR_NAME}', CuePcm16Processor)
`
