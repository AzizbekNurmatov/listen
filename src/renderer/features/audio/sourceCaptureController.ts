import { normalizeMeterLevel } from '@shared/audio/pcmUtils'
import { TRANSCRIPTION_DEFAULTS } from '@shared/constants/transcription'
import type { AudioSourceCaptureSnapshot } from '@shared/types/audio'
import type { AudioSource } from '@shared/types/transcript'
import { PCM_WORKLET_PROCESSOR_NAME, PCM_WORKLET_SOURCE } from './pcmWorkletSource'

const SILENCE_THRESHOLD_RMS = 0.0005
const SILENCE_WARNING_MS = 10_000

export interface SourceCaptureCallbacks {
  onSnapshot: (patch: Partial<AudioSourceCaptureSnapshot>) => void
  onPcmChunk: (pcm: ArrayBuffer, sampleRate: number, channels: number, timestampMs: number) => void
  onError: (message: string, code: string) => void
}

function mapMediaError(source: AudioSource, error: unknown): { message: string; code: string } {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return {
        code: 'permission_denied',
        message:
          source === 'microphone'
            ? 'Microphone permission was denied. Allow microphone access in Windows Privacy Settings and try again.'
            : 'System audio capture permission was denied or cancelled.'
      }
    }
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
      return {
        code: 'device_unavailable',
        message:
          source === 'microphone'
            ? 'The selected microphone could not be found or is unavailable. Check your device selection.'
            : 'No display source was found to establish Windows loopback audio capture.'
      }
    }
    if (error.name === 'NotReadableError') {
      return {
        code: 'device_in_use',
        message:
          source === 'microphone'
            ? 'The selected microphone is currently busy or unreadable by another application.'
            : 'Windows system audio loopback could not be opened.'
      }
    }
  }
  return {
    code: 'capture_error',
    message: error instanceof Error ? error.message : 'Unable to start audio capture.'
  }
}

/**
 * Manages a single independent audio capture stream (either microphone OR system loopback).
 * Uses its own AudioContext and AudioWorklet routed into a silent GainNode (gain=0) so audio
 * is never echoed back to the user's speakers.
 */
export class SourceCaptureController {
  private readonly source: AudioSource
  private readonly callbacks: SourceCaptureCallbacks

  private rawStream: MediaStream | null = null
  private audioOnlyStream: MediaStream | null = null
  private audioContext: AudioContext | null = null
  private sourceNode: MediaStreamAudioSourceNode | null = null
  private workletNode: AudioWorkletNode | null = null
  private muteGainNode: GainNode | null = null
  private workletBlobUrl: string | null = null

  private activeOpId = 0
  private lastSignalAtMs = 0
  private silenceTimer: number | null = null
  private isStopping = false

  constructor(source: AudioSource, callbacks: SourceCaptureCallbacks) {
    this.source = source
    this.callbacks = callbacks
  }

  get isActive(): boolean {
    return this.audioContext !== null && this.rawStream !== null
  }

  async start(options: {
    microphoneDeviceId?: string | null
    systemSourceId?: string | null
  }): Promise<boolean> {
    await this.stop()
    const opId = ++this.activeOpId
    this.isStopping = false

    this.callbacks.onSnapshot({
      status: 'starting',
      error: null,
      isSilentWarning: false,
      levelRms: 0,
      levelPeak: 0,
      droppedChunks: 0
    })

    try {
      let rawStream: MediaStream
      let deviceLabel: string | null = null

      if (this.source === 'microphone') {
        const audioConstraints: MediaTrackConstraints = {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
        if (options.microphoneDeviceId && options.microphoneDeviceId !== 'default') {
          audioConstraints.deviceId = { exact: options.microphoneDeviceId }
        }
        rawStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false
        })
      } else {
        await window.cue.audio.selectSystemSource(options.systemSourceId ?? null)
        rawStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true
        })

        // Never display, record, or transmit video frames. Disable video tracks while keeping
        // them alive in rawStream so Chromium does not terminate the Windows loopback audio track.
        for (const videoTrack of rawStream.getVideoTracks()) {
          videoTrack.enabled = false
        }
      }

      if (opId !== this.activeOpId || this.isStopping) {
        for (const track of rawStream.getTracks()) track.stop()
        return false
      }

      const audioTracks = rawStream.getAudioTracks()
      if (audioTracks.length === 0) {
        for (const track of rawStream.getTracks()) track.stop()
        const message =
          this.source === 'system'
            ? 'System loopback audio track was not provided by Windows/Electron. Ensure playback audio is available.'
            : 'No audio track returned by the selected microphone.'
        this.callbacks.onSnapshot({
          status: 'unsupported',
          error: message
        })
        this.callbacks.onError(message, 'unsupported')
        return false
      }

      const primaryAudioTrack = audioTracks[0]
      deviceLabel =
        primaryAudioTrack.label ||
        (this.source === 'system' ? 'Windows System Loopback' : 'Default Microphone')

      // Isolate strictly the audio track for Web Audio processing.
      const audioOnlyStream = new MediaStream([primaryAudioTrack])

      primaryAudioTrack.addEventListener('ended', () => {
        if (opId !== this.activeOpId || this.isStopping) return
        const message =
          this.source === 'microphone'
            ? 'Microphone disconnected during capture.'
            : 'System audio loopback stream ended.'
        this.callbacks.onSnapshot({
          status: 'disconnected',
          error: message,
          levelRms: 0,
          levelPeak: 0
        })
        this.callbacks.onError(message, 'stream_ended')
        void this.stop(true)
      })

      const audioContext = new AudioContext({ latencyHint: 'interactive' })
      if (audioContext.state === 'suspended') {
        await audioContext.resume()
      }

      const blob = new Blob([PCM_WORKLET_SOURCE], { type: 'application/javascript' })
      const blobUrl = URL.createObjectURL(blob)
      await audioContext.audioWorklet.addModule(blobUrl)

      if (opId !== this.activeOpId || this.isStopping) {
        URL.revokeObjectURL(blobUrl)
        for (const track of rawStream.getTracks()) track.stop()
        await audioContext.close().catch(() => {})
        return false
      }

      const sourceNode = audioContext.createMediaStreamSource(audioOnlyStream)
      const workletNode = new AudioWorkletNode(audioContext, PCM_WORKLET_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
        channelCountMode: 'explicit',
        processorOptions: {
          targetSampleRate: TRANSCRIPTION_DEFAULTS.sampleRate,
          chunkSamples: TRANSCRIPTION_DEFAULTS.chunkSamples
        }
      })

      // Route to a muted GainNode so Web Audio pulls frames reliably with ZERO speaker feedback.
      const muteGainNode = audioContext.createGain()
      muteGainNode.gain.value = 0

      this.lastSignalAtMs = Date.now()

      workletNode.port.onmessage = (event: MessageEvent) => {
        if (opId !== this.activeOpId || this.isStopping) return
        const data = event.data as
          | { type: 'level'; rms: number; peak: number }
          | { type: 'chunk'; pcm: ArrayBuffer; rms: number; peak: number }

        if (data.type === 'level') {
          if (data.rms > SILENCE_THRESHOLD_RMS) {
            this.lastSignalAtMs = Date.now()
          }
          this.callbacks.onSnapshot({
            levelRms: normalizeMeterLevel(data.rms),
            levelPeak: normalizeMeterLevel(data.peak),
            isSilentWarning: Date.now() - this.lastSignalAtMs >= SILENCE_WARNING_MS
          })
          return
        }

        if (data.type === 'chunk') {
          if (data.rms > SILENCE_THRESHOLD_RMS) {
            this.lastSignalAtMs = Date.now()
          }
          this.callbacks.onPcmChunk(
            data.pcm,
            TRANSCRIPTION_DEFAULTS.sampleRate,
            TRANSCRIPTION_DEFAULTS.channels,
            Date.now()
          )
        }
      }

      sourceNode.connect(workletNode)
      workletNode.connect(muteGainNode)
      muteGainNode.connect(audioContext.destination)

      this.rawStream = rawStream
      this.audioOnlyStream = audioOnlyStream
      this.audioContext = audioContext
      this.sourceNode = sourceNode
      this.workletNode = workletNode
      this.muteGainNode = muteGainNode
      this.workletBlobUrl = blobUrl

      this.silenceTimer = window.setInterval(() => {
        if (opId !== this.activeOpId || this.isStopping) return
        this.callbacks.onSnapshot({
          isSilentWarning: Date.now() - this.lastSignalAtMs >= SILENCE_WARNING_MS
        })
      }, 2_000)

      this.callbacks.onSnapshot({
        status: 'active',
        error: null,
        deviceLabel,
        inputSampleRate: audioContext.sampleRate,
        outputFormat: 'Linear PCM · 16-bit · Mono · 16 kHz',
        isSilentWarning: false
      })
      return true
    } catch (error) {
      if (opId !== this.activeOpId || this.isStopping) {
        return false
      }
      const mapped = mapMediaError(this.source, error)
      this.callbacks.onSnapshot({
        status: 'error',
        error: mapped.message,
        levelRms: 0,
        levelPeak: 0
      })
      this.callbacks.onError(mapped.message, mapped.code)
      return false
    }
  }

  async stop(preserveStatus = false): Promise<void> {
    this.isStopping = true
    this.activeOpId++

    if (this.silenceTimer !== null) {
      window.clearInterval(this.silenceTimer)
      this.silenceTimer = null
    }

    if (this.workletNode) {
      this.workletNode.port.onmessage = null
      try {
        this.workletNode.port.close()
      } catch {
        // Ignore already-closed port.
      }
      try {
        this.workletNode.disconnect()
      } catch {
        // Ignore disconnect error.
      }
      this.workletNode = null
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect()
      } catch {
        // Ignore.
      }
      this.sourceNode = null
    }

    if (this.muteGainNode) {
      try {
        this.muteGainNode.disconnect()
      } catch {
        // Ignore.
      }
      this.muteGainNode = null
    }

    if (this.audioOnlyStream) {
      for (const track of this.audioOnlyStream.getTracks()) {
        track.stop()
      }
      this.audioOnlyStream = null
    }

    if (this.rawStream) {
      for (const track of this.rawStream.getTracks()) {
        track.stop()
      }
      this.rawStream = null
    }

    if (this.audioContext) {
      const ctx = this.audioContext
      this.audioContext = null
      await ctx.close().catch(() => {})
    }

    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl)
      this.workletBlobUrl = null
    }

    if (!preserveStatus) {
      this.callbacks.onSnapshot({
        status: 'idle',
        levelRms: 0,
        levelPeak: 0,
        isSilentWarning: false
      })
    }
  }
}
