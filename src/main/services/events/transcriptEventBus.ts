import { EventEmitter } from 'node:events'
import type { SessionStatus } from '@shared/types/session'
import type { AudioSource, TranscriptEntry } from '@shared/types/transcript'

export interface UtteranceEndEventPayload {
  sessionId: string
  source: AudioSource
  entry: TranscriptEntry
}

export interface SessionLifecycleEventPayload {
  sessionId: string
  status: SessionStatus
  previousStatus: SessionStatus
  timestamp: string
}

/**
 * Lightweight internal event bus exposing finalized transcripts, utterance boundaries,
 * and session lifecycle events for future conversation intelligence phases (Phase 03+).
 */
export class TranscriptEventBus {
  private readonly emitter = new EventEmitter()

  emitFinalTranscript(entry: TranscriptEntry): void {
    this.emitter.emit('final-transcript', entry)
  }

  onFinalTranscript(listener: (entry: TranscriptEntry) => void): () => void {
    this.emitter.on('final-transcript', listener)
    return () => {
      this.emitter.off('final-transcript', listener)
    }
  }

  emitUtteranceEnd(payload: UtteranceEndEventPayload): void {
    this.emitter.emit('utterance-end', payload)
  }

  onUtteranceEnd(listener: (payload: UtteranceEndEventPayload) => void): () => void {
    this.emitter.on('utterance-end', listener)
    return () => {
      this.emitter.off('utterance-end', listener)
    }
  }

  emitSessionLifecycle(payload: SessionLifecycleEventPayload): void {
    this.emitter.emit('session-lifecycle', payload)
  }

  onSessionLifecycle(listener: (payload: SessionLifecycleEventPayload) => void): () => void {
    this.emitter.on('session-lifecycle', listener)
    return () => {
      this.emitter.off('session-lifecycle', listener)
    }
  }

  removeAllListeners(): void {
    this.emitter.removeAllListeners()
  }
}
