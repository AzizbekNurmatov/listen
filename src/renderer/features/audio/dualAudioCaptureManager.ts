import { BoundedAudioChunkQueue } from '@shared/audio/pcmUtils'
import type { AudioChunkPayload } from '@shared/types/audio'
import type { AudioSource } from '@shared/types/transcript'
import { useAudioStore } from '@/stores/useAudioStore'
import { SourceCaptureController } from './sourceCaptureController'

/**
 * Coordinates two completely independent audio capture streams (microphone and system loopback).
 * Streams are never mixed. In diagnostics mode, PCM chunks are discarded after level measurement.
 * In session mode, PCM chunks are transferred to the Electron main process via typed IPC.
 */
class DualAudioCaptureManager {
  private readonly controllers: Record<AudioSource, SourceCaptureController>
  private readonly sendQueues: Record<AudioSource, BoundedAudioChunkQueue<AudioChunkPayload>>
  private activeSessionId: string | null = null
  private mode: 'idle' | 'diagnostics' | 'session' = 'idle'
  private captureSeq = 0

  constructor() {
    this.sendQueues = {
      microphone: new BoundedAudioChunkQueue<AudioChunkPayload>(20),
      system: new BoundedAudioChunkQueue<AudioChunkPayload>(20)
    }

    this.controllers = {
      microphone: this.createController('microphone'),
      system: this.createController('system')
    }
  }

  private createController(source: AudioSource): SourceCaptureController {
    return new SourceCaptureController(source, {
      onSnapshot: (patch) => {
        useAudioStore.getState().updateSnapshot(source, patch)
      },
      onPcmChunk: (pcm, sampleRate, channels, timestampMs) => {
        if (this.mode !== 'session' || !this.activeSessionId) return
        const queue = this.sendQueues[source]
        const dropped = queue.push({
          sessionId: this.activeSessionId,
          source,
          pcm: new Uint8Array(pcm),
          sampleRate,
          channels,
          timestampMs
        })
        if (dropped) {
          useAudioStore.getState().updateSnapshot(source, { droppedChunks: queue.dropped })
        }
        this.flushQueue(source)
      },
      onError: (message, code) => {
        if (this.mode === 'session') {
          window.cue.audio.reportSourceError({
            sessionId: this.activeSessionId,
            source,
            error: message,
            code
          })
        }
      }
    })
  }

  private flushQueue(source: AudioSource): void {
    const queue = this.sendQueues[source]
    const items = queue.drain()
    for (const payload of items) {
      window.cue.audio.sendChunk(payload)
    }
  }

  async startSessionCapture(options: {
    sessionId: string
    enableMicrophone: boolean
    enableSystemAudio: boolean
    selectedMicrophoneId: string | null
    selectedSystemSourceId: string | null
  }): Promise<void> {
    const seq = ++this.captureSeq
    await this.stopAll(false)
    if (seq !== this.captureSeq) return

    this.mode = 'session'
    this.activeSessionId = options.sessionId
    useAudioStore.getState().setCaptureMode('session')

    const tasks: Array<Promise<boolean>> = []
    if (options.enableMicrophone) {
      tasks.push(
        this.controllers.microphone.start({
          microphoneDeviceId: options.selectedMicrophoneId
        })
      )
    }
    if (options.enableSystemAudio) {
      tasks.push(
        this.controllers.system.start({
          systemSourceId: options.selectedSystemSourceId
        })
      )
    }

    await Promise.allSettled(tasks)
  }

  async startDiagnosticsTest(options: {
    microphone: boolean
    system: boolean
    selectedMicrophoneId: string | null
    selectedSystemSourceId: string | null
  }): Promise<void> {
    if (this.mode === 'session') {
      throw new Error('Cannot start audio diagnostics test while a live session is active.')
    }

    const seq = ++this.captureSeq
    await this.stopAll(false)
    if (seq !== this.captureSeq) return

    this.mode = 'diagnostics'
    this.activeSessionId = null
    useAudioStore.getState().setCaptureMode('diagnostics')

    const tasks: Array<Promise<boolean>> = []
    if (options.microphone) {
      tasks.push(
        this.controllers.microphone.start({
          microphoneDeviceId: options.selectedMicrophoneId
        })
      )
    }
    if (options.system) {
      tasks.push(
        this.controllers.system.start({
          systemSourceId: options.selectedSystemSourceId
        })
      )
    }
    await Promise.allSettled(tasks)
  }

  async stopSource(source: AudioSource): Promise<void> {
    this.sendQueues[source].clear()
    await this.controllers[source].stop()
    if (!this.controllers.microphone.isActive && !this.controllers.system.isActive) {
      if (this.mode === 'diagnostics') {
        this.mode = 'idle'
        useAudioStore.getState().setCaptureMode('idle')
      }
    }
  }

  async stopAll(bumpSeq = true): Promise<void> {
    if (bumpSeq) {
      this.captureSeq++
    }
    this.sendQueues.microphone.clear()
    this.sendQueues.system.clear()
    this.activeSessionId = null
    this.mode = 'idle'
    await Promise.all([this.controllers.microphone.stop(), this.controllers.system.stop()])
    useAudioStore.getState().setCaptureMode('idle')
  }
}

export const dualAudioCaptureManager = new DualAudioCaptureManager()
