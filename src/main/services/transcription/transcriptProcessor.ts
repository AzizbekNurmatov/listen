import { randomUUID } from 'node:crypto'
import { TRANSCRIPTION_DEFAULTS } from '@shared/constants/transcription'
import {
  SPEAKER_FOR_SOURCE,
  type AudioSource,
  type InterimTranscriptEntry,
  type TranscriptEntry,
  type TranscriptEvent
} from '@shared/types/transcript'
import type { DeepgramIncomingMessage } from './deepgramStream'

function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase()
}

interface SourceState {
  activeInterimId: string | null
  turnSequence: number
  lastFinalEntry: TranscriptEntry | null
  recentFinals: TranscriptEntry[]
}

const MAX_RECENT_FINALS = 20

/**
 * Normalizes Deepgram Results and UtteranceEnd events from two independent audio sources
 * onto a single unified session timeline with:
 * - In-place interim updates (stable ID per source turn)
 * - Finalized transcript deduplication (protects against reconnect overlaps)
 * - Distinct tracking of `isFinal` vs `isUtteranceEnd`
 */
export class TranscriptProcessor {
  private sessionId: string | null = null
  private readonly dedupeWindowMs: number
  private readonly sources: Record<AudioSource, SourceState>

  constructor(dedupeWindowMs: number = TRANSCRIPTION_DEFAULTS.dedupeWindowMs) {
    this.dedupeWindowMs = dedupeWindowMs
    this.sources = {
      system: this.emptySourceState(),
      microphone: this.emptySourceState()
    }
  }

  private emptySourceState(): SourceState {
    return {
      activeInterimId: null,
      turnSequence: 0,
      lastFinalEntry: null,
      recentFinals: []
    }
  }

  reset(sessionId: string): void {
    this.sessionId = sessionId
    this.sources.system = this.emptySourceState()
    this.sources.microphone = this.emptySourceState()
  }

  clearInterim(source: AudioSource): TranscriptEvent | null {
    const state = this.sources[source]
    if (!state.activeInterimId || !this.sessionId) return null
    state.activeInterimId = null
    return {
      type: 'interim_clear',
      source,
      sessionId: this.sessionId
    }
  }

  processMessage(
    source: AudioSource,
    message: DeepgramIncomingMessage,
    anchorOffsetMs: number,
    nowIso: string = new Date().toISOString()
  ): TranscriptEvent[] {
    if (!this.sessionId) return []

    const state = this.sources[source]
    const speaker = SPEAKER_FOR_SOURCE[source]

    if (message.type === 'UtteranceEnd') {
      const target = state.lastFinalEntry
      if (!target || target.isUtteranceEnd) {
        return []
      }
      target.isUtteranceEnd = true
      return [
        {
          type: 'utterance_end',
          sessionId: this.sessionId,
          source,
          entryId: target.id
        }
      ]
    }

    if (message.type !== 'Results') {
      return []
    }

    const result = message as {
      start?: number
      duration?: number
      is_final?: boolean
      speech_final?: boolean
      channel?: { alternatives?: Array<{ transcript?: string }> }
    }

    const rawTranscript = result.channel?.alternatives?.[0]?.transcript ?? ''
    const trimmed = rawTranscript.trim()
    const isFinal = Boolean(result.is_final)
    const isSpeechFinal = Boolean(result.speech_final)

    if (!trimmed) {
      // Empty final with speech_final closes the previous finalized segment's utterance.
      if (isFinal && isSpeechFinal && state.lastFinalEntry && !state.lastFinalEntry.isUtteranceEnd) {
        state.lastFinalEntry.isUtteranceEnd = true
        const events: TranscriptEvent[] = [
          {
            type: 'utterance_end',
            sessionId: this.sessionId,
            source,
            entryId: state.lastFinalEntry.id
          }
        ]
        if (state.activeInterimId) {
          state.activeInterimId = null
          events.push({ type: 'interim_clear', source, sessionId: this.sessionId })
        }
        return events
      }
      return []
    }

    const startSec = Number.isFinite(result.start) ? Math.max(0, result.start ?? 0) : 0
    const durationSec = Number.isFinite(result.duration) ? Math.max(0, result.duration ?? 0) : 0
    const startTimeMs = Math.max(0, Math.round(anchorOffsetMs + startSec * 1000))
    const endTimeMs = Math.max(startTimeMs, Math.round(anchorOffsetMs + (startSec + durationSec) * 1000))

    if (!isFinal) {
      if (!state.activeInterimId) {
        state.turnSequence++
        state.activeInterimId = `interim-${source}-${state.turnSequence}`
      }
      const interim: InterimTranscriptEntry = {
        id: state.activeInterimId,
        sessionId: this.sessionId,
        source,
        speaker,
        text: trimmed,
        startTimeMs,
        endTimeMs,
        updatedAt: nowIso
      }
      return [{ type: 'interim', entry: interim }]
    }

    // Finalized segment: deduplicate against recent finalized entries from the same source.
    const normalized = normalizeText(trimmed)
    const duplicate = state.recentFinals.find(
      (prev) =>
        normalizeText(prev.text) === normalized &&
        Math.abs(prev.startTimeMs - startTimeMs) <= this.dedupeWindowMs
    )

    state.activeInterimId = null

    if (duplicate) {
      const events: TranscriptEvent[] = [
        { type: 'interim_clear', source, sessionId: this.sessionId }
      ]
      if (isSpeechFinal && !duplicate.isUtteranceEnd) {
        duplicate.isUtteranceEnd = true
        events.push({
          type: 'utterance_end',
          sessionId: this.sessionId,
          source,
          entryId: duplicate.id
        })
      }
      return events
    }

    const entry: TranscriptEntry = {
      id: randomUUID(),
      sessionId: this.sessionId,
      source,
      speaker,
      text: trimmed,
      startTimeMs,
      endTimeMs,
      isFinal: true,
      isUtteranceEnd: isSpeechFinal,
      createdAt: nowIso
    }

    state.lastFinalEntry = entry
    state.recentFinals.push(entry)
    if (state.recentFinals.length > MAX_RECENT_FINALS) {
      state.recentFinals.shift()
    }

    return [{ type: 'final', entry }]
  }

  getEntryById(source: AudioSource, entryId: string): TranscriptEntry | null {
    return this.sources[source].recentFinals.find((entry) => entry.id === entryId) ?? null
  }
}
