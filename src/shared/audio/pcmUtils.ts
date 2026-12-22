export interface ResamplerState {
  phase: number
  lastSample: number
  hasLastSample: boolean
}

export function createResamplerState(): ResamplerState {
  return {
    phase: 0,
    lastSample: 0,
    hasLastSample: false
  }
}

export function mixToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0)
  if (channels.length === 1) return channels[0]

  const frameLength = channels[0].length
  const mono = new Float32Array(frameLength)
  const scale = 1 / channels.length

  for (let i = 0; i < frameLength; i++) {
    let sum = 0
    for (let ch = 0; ch < channels.length; ch++) {
      sum += channels[ch][i] ?? 0
    }
    mono[i] = sum * scale
  }
  return mono
}

/**
 * Resamples arbitrary-rate multi-channel Float32 audio into mono targetSampleRate (default 16 kHz).
 * Uses area/linear interpolation with preserved fractional phase across consecutive worklet blocks
 * so chunk boundaries remain click-free and sample-rate accurate.
 */
export function downsampleToMono(
  channels: readonly Float32Array[],
  inputSampleRate: number,
  targetSampleRate: number,
  state: ResamplerState
): Float32Array {
  const mono = mixToMono(channels)
  if (mono.length === 0) return new Float32Array(0)

  if (inputSampleRate === targetSampleRate) {
    state.lastSample = mono[mono.length - 1]
    state.hasLastSample = true
    return Float32Array.from(mono)
  }

  const ratio = inputSampleRate / targetSampleRate
  const output: number[] = []
  let position = state.phase

  while (position < mono.length) {
    if (ratio > 1) {
      // Anti-aliasing box average across the source span covered by this output sample.
      const start = position
      const end = Math.min(mono.length, position + ratio)
      const iStart = Math.floor(start)
      const iEnd = Math.ceil(end)
      let weightedSum = 0
      let totalWeight = 0

      for (let i = iStart; i < iEnd && i < mono.length; i++) {
        const segStart = Math.max(start, i)
        const segEnd = Math.min(end, i + 1)
        const weight = segEnd - segStart
        if (weight > 0) {
          weightedSum += mono[i] * weight
          totalWeight += weight
        }
      }

      output.push(totalWeight > 0 ? weightedSum / totalWeight : mono[Math.min(iStart, mono.length - 1)])
    } else {
      // Linear interpolation for upsampling edge cases.
      const index = Math.floor(position)
      const frac = position - index
      const s0 =
        index < 0
          ? state.hasLastSample
            ? state.lastSample
            : mono[0]
          : mono[Math.min(index, mono.length - 1)]
      const s1 = mono[Math.min(index + 1, mono.length - 1)]
      output.push(s0 + (s1 - s0) * frac)
    }

    position += ratio
  }

  state.phase = position - mono.length
  state.lastSample = mono[mono.length - 1]
  state.hasLastSample = true
  return Float32Array.from(output)
}

/**
 * Converts normalized Float32 samples [-1, 1] into signed 16-bit little-endian Linear PCM.
 */
export function float32ToLinear16(samples: Float32Array): Int16Array {
  const pcm = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    pcm[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff)
  }
  return pcm
}

export interface AudioLevelMetrics {
  rms: number
  peak: number
  db: number
}

export function computeAudioLevels(samples: Float32Array): AudioLevelMetrics {
  if (samples.length === 0) {
    return { rms: 0, peak: 0, db: -Infinity }
  }
  let sumSq = 0
  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i])
    if (abs > peak) peak = abs
    sumSq += samples[i] * samples[i]
  }
  const rms = Math.sqrt(sumSq / samples.length)
  const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity
  return { rms, peak, db }
}

/**
 * Maps an RMS amplitude (0..1) into a responsive perceptual meter scale (0..1)
 * covering roughly -60 dBFS to 0 dBFS.
 */
export function normalizeMeterLevel(rms: number): number {
  if (rms <= 0) return 0
  const db = 20 * Math.log10(rms)
  const minDb = -60
  if (db <= minDb) return 0
  if (db >= 0) return 1
  return (db - minDb) / -minDb
}

/**
 * Bounded FIFO queue preventing unbounded memory growth under backpressure.
 * Drops oldest chunks when capacity is exceeded and tracks dropped count.
 */
export class BoundedAudioChunkQueue<T> {
  private readonly capacity: number
  private readonly items: T[] = []
  private droppedCount = 0

  constructor(capacity: number) {
    if (capacity < 1) {
      throw new Error('Queue capacity must be at least 1')
    }
    this.capacity = capacity
  }

  push(item: T): boolean {
    let dropped = false
    if (this.items.length >= this.capacity) {
      this.items.shift()
      this.droppedCount++
      dropped = true
    }
    this.items.push(item)
    return dropped
  }

  shift(): T | undefined {
    return this.items.shift()
  }

  drain(): T[] {
    if (this.items.length === 0) return []
    return this.items.splice(0, this.items.length)
  }

  get size(): number {
    return this.items.length
  }

  get dropped(): number {
    return this.droppedCount
  }

  clear(): void {
    this.items.length = 0
  }
}
