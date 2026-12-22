import { describe, expect, it } from 'vitest'
import {
  BoundedAudioChunkQueue,
  computeAudioLevels,
  createResamplerState,
  downsampleToMono,
  float32ToLinear16,
  mixToMono,
  normalizeMeterLevel
} from '@shared/audio/pcmUtils'

describe('pcmUtils', () => {
  it('mixes multi-channel audio into mono accurately', () => {
    const left = new Float32Array([1, 0, -1, 0.5])
    const right = new Float32Array([0, 1, -1, -0.5])
    const mono = mixToMono([left, right])
    expect(Array.from(mono)).toEqual([0.5, 0.5, -1, 0])
  })

  it('downsamples 48 kHz stereo to 16 kHz mono preserving length and phase', () => {
    const state = createResamplerState()
    const totalInput = 4800 // 100 ms at 48 kHz
    const left = new Float32Array(totalInput)
    const right = new Float32Array(totalInput)
    for (let i = 0; i < totalInput; i++) {
      const sample = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5
      left[i] = sample
      right[i] = sample
    }

    const out = downsampleToMono([left, right], 48000, 16000, state)
    expect(out.length).toBe(1600)
    const levels = computeAudioLevels(out)
    expect(levels.peak).toBeGreaterThan(0.45)
    expect(levels.peak).toBeLessThan(0.55)
  })

  it('resamples 44.1 kHz across consecutive 128-sample blocks accurately', () => {
    const state = createResamplerState()
    let totalOutput = 0
    const blockCount = 345 // ~1 second of 128-sample blocks at 44.1 kHz
    const block = new Float32Array(128).fill(0.25)
    for (let i = 0; i < blockCount; i++) {
      const chunk = downsampleToMono([block], 44100, 16000, state)
      totalOutput += chunk.length
    }
    const expected = Math.round((blockCount * 128 * 16000) / 44100)
    expect(Math.abs(totalOutput - expected)).toBeLessThanOrEqual(2)
  })

  it('encodes Float32 samples into clamped signed 16-bit Linear PCM', () => {
    const samples = new Float32Array([-1.5, -1, 0, 1, 1.5])
    const pcm = float32ToLinear16(samples)
    expect(Array.from(pcm)).toEqual([-32768, -32768, 0, 32767, 32767])
    expect(pcm.byteLength).toBe(10)
  })

  it('computes RMS, peak, and normalized meter levels', () => {
    const silence = computeAudioLevels(new Float32Array(160))
    expect(silence.rms).toBe(0)
    expect(normalizeMeterLevel(silence.rms)).toBe(0)

    const tone = computeAudioLevels(new Float32Array([0.5, -0.5, 0.5, -0.5]))
    expect(tone.rms).toBeCloseTo(0.5, 5)
    expect(tone.peak).toBeCloseTo(0.5, 5)
    expect(normalizeMeterLevel(tone.rms)).toBeGreaterThan(0.8)
    expect(normalizeMeterLevel(1)).toBe(1)
  })

  it('bounds queued chunks and drops oldest on overflow', () => {
    const queue = new BoundedAudioChunkQueue<string>(3)
    expect(queue.push('a')).toBe(false)
    expect(queue.push('b')).toBe(false)
    expect(queue.push('c')).toBe(false)
    expect(queue.push('d')).toBe(true)
    expect(queue.dropped).toBe(1)
    expect(queue.size).toBe(3)
    expect(queue.drain()).toEqual(['b', 'c', 'd'])
    expect(queue.size).toBe(0)
  })
})
