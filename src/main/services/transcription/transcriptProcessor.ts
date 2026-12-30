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

function joinSegmentText(existing: string, addition: string): string {
  if (!existing) return addition
  if (/^[,.;:!?]/.test(addition)) {
    return `${existing}${addition}`
  }
  return `${existing} ${addition}`
}

function endsWithTerminalPunctuation(text: string): boolean {
  return /[.!?]["')\]]*$/.test(text.trim())
}

export interface TranscriptProcessorOptions {
  dedupeWindowMs?: number
  turnPauseThresholdMs?: number
  softMaxTurnChars?: number
  maxTurnChars?: number
}

interface RecordedSegment {
  normalizedText: string
  startTimeMs: number
  entryId: string
}

interface SourceState {
  activeInterimId: string | null
  activeInterim: InterimTranscriptEntry | null
  turnSequence: number
  activeTurn: TranscriptEntry | null
  lastFinalEntry: TranscriptEntry | null
  recentFinals: TranscriptEntry[]
  recentSegments: RecordedSegment[]
}

const MAX_RECENT_FINALS = 20
const MAX_RECENT_SEGMENTS = 40

/**
 * Normalizes Deepgram Results and UtteranceEnd events from two independent audio sources
 * onto a single unified session timeline with:
 * - In-place interim updates (stable ID per source turn)
 * - Continuous same-speaker turn grouping across brief pauses and split sentences
 * - Per-segment finalized deduplication (protects against reconnect overlaps)
 * - Independent handling of overlapping speech and cross-speaker turn transitions
 * - Graceful flush on pause/end to preserve trailing buffered speech
 */
export class TranscriptProcessor {
  private sessionId: string | null = null
  private readonly dedupeWindowMs: number
  private readonly turnPauseThresholdMs: number
  private readonly softMaxTurnChars: number
  private readonly maxTurnChars: number
  private readonly sources: Record<AudioSource, SourceState>

  constructor(options: number | TranscriptProcessorOptions = {}) {
    const resolved: TranscriptProcessorOptions =
      typeof options === 'number' ? { dedupeWindowMs: options } : options

    this.dedupeWindowMs = resolved.dedupeWindowMs ?? TRANSCRIPTION_DEFAULTS.dedupeWindowMs
    this.turnPauseThresholdMs =
      resolved.turnPauseThresholdMs ?? TRANSCRIPTION_DEFAULTS.turnPauseThresholdMs
    this.softMaxTurnChars = resolved.softMaxTurnChars ?? TRANSCRIPTION_DEFAULTS.softMaxTurnChars
    this.maxTurnChars = resolved.maxTurnChars ?? TRANSCRIPTION_DEFAULTS.maxTurnChars

    this.sources = {
      system: this.emptySourceState(),
      microphone: this.emptySourceState()
    }
  }

  private emptySourceState(): SourceState {
    return {
      activeInterimId: null,
      activeInterim: null,
      turnSequence: 0,
      activeTurn: null,
      lastFinalEntry: null,
      recentFinals: [],
      recentSegments: []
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
    state.activeInterim = null
    return {
      type: 'interim_clear',
      source,
      sessionId: this.sessionId
    }
  }

  flush(source?: AudioSource, nowIso: string = new Date().toISOString()): TranscriptEvent[] {
    if (!this.sessionId) return []

    const targets: AudioSource[] = source ? [source] : ['system', 'microphone']
    const events: TranscriptEvent[] = []

    for (const targetSource of targets) {
      const state = this.sources[targetSource]
      const interim = state.activeInterim
      if (interim && interim.text.trim().length > 0) {
        events.push(
          ...this.commitFinalSegment(
            targetSource,
            interim.text.trim(),
            interim.startTimeMs,
            interim.endTimeMs,
            nowIso,
            false
          )
        )
      } else if (state.activeInterimId) {
        state.activeInterimId = null
        state.activeInterim = null
        events.push({ type: 'interim_clear', source: targetSource, sessionId: this.sessionId })
      }

      const sealed = this.sealActiveTurn(targetSource)
      if (sealed) {
        events.push(sealed)
      }
    }

    return events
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
      const sealed = this.sealActiveTurn(source)
      return sealed ? [sealed] : []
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

    if (!trimmed) {
      // Do not seal the active turn on empty speech_final: brief ~400ms pauses should stay grouped.
      if (isFinal && state.activeInterimId) {
        state.activeInterimId = null
        state.activeInterim = null
        return [{ type: 'interim_clear', source, sessionId: this.sessionId }]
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
      state.activeInterim = interim
      return [{ type: 'interim', entry: { ...interim } }]
    }

    return this.commitFinalSegment(source, trimmed, startTimeMs, endTimeMs, nowIso, true)
  }

  private commitFinalSegment(
    source: AudioSource,
    trimmed: string,
    startTimeMs: number,
    endTimeMs: number,
    nowIso: string,
    allowCrossSeal: boolean
  ): TranscriptEvent[] {
    if (!this.sessionId) return []

    const state = this.sources[source]
    const speaker = SPEAKER_FOR_SOURCE[source]
    const normalized = normalizeText(trimmed)
    const duplicate = state.recentSegments.find(
      (prev) =>
        prev.normalizedText === normalized &&
        Math.abs(prev.startTimeMs - startTimeMs) <= this.dedupeWindowMs
    )

    state.activeInterimId = null
    state.activeInterim = null

    if (duplicate) {
      return [{ type: 'interim_clear', source, sessionId: this.sessionId }]
    }

    const events: TranscriptEvent[] = []
    const otherSource: AudioSource = source === 'system' ? 'microphone' : 'system'

    if (allowCrossSeal) {
      const otherActiveTurn = this.sources[otherSource].activeTurn
      if (otherActiveTurn && startTimeMs >= otherActiveTurn.endTimeMs) {
        const sealedOther = this.sealActiveTurn(otherSource)
        if (sealedOther) {
          events.push(sealedOther)
        }
      }
    }

    if (
      state.activeTurn &&
      this.canMergeIntoActiveTurn(source, state.activeTurn, startTimeMs, trimmed)
    ) {
      state.activeTurn.text = joinSegmentText(state.activeTurn.text, trimmed)
      state.activeTurn.endTimeMs = Math.max(state.activeTurn.endTimeMs, endTimeMs)
      state.activeTurn.isUtteranceEnd = false
      this.recordSegment(state, normalized, startTimeMs, state.activeTurn.id)
      events.push({ type: 'final', entry: { ...state.activeTurn } })
      return events
    }

    if (state.activeTurn) {
      const sealedCurrent = this.sealActiveTurn(source)
      if (sealedCurrent) {
        events.push(sealedCurrent)
      }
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
      isUtteranceEnd: false,
      createdAt: nowIso
    }

    state.activeTurn = entry
    state.lastFinalEntry = entry
    state.recentFinals.push(entry)
    if (state.recentFinals.length > MAX_RECENT_FINALS) {
      state.recentFinals.shift()
    }
    this.recordSegment(state, normalized, startTimeMs, entry.id)

    events.push({ type: 'final', entry: { ...entry } })
    return events
  }

  private canMergeIntoActiveTurn(
    source: AudioSource,
    activeTurn: TranscriptEntry,
    segmentStartMs: number,
    segmentText: string
  ): boolean {
    if (segmentStartMs - activeTurn.endTimeMs > this.turnPauseThresholdMs) {
      return false
    }

    const otherSource: AudioSource = source === 'system' ? 'microphone' : 'system'
    const otherLast = this.sources[otherSource].lastFinalEntry
    if (
      otherLast &&
      otherLast.endTimeMs > activeTurn.endTimeMs &&
      segmentStartMs >= otherLast.endTimeMs
    ) {
      return false
    }

    const mergedLength = joinSegmentText(activeTurn.text, segmentText).length
    if (mergedLength > this.maxTurnChars) {
      return false
    }

    if (
      activeTurn.text.length >= this.softMaxTurnChars &&
      endsWithTerminalPunctuation(activeTurn.text)
    ) {
      return false
    }

    return true
  }

  private sealActiveTurn(source: AudioSource): TranscriptEvent | null {
    if (!this.sessionId) return null
    const state = this.sources[source]
    const target = state.activeTurn
    if (!target) return null

    state.activeTurn = null
    if (target.isUtteranceEnd) return null

    target.isUtteranceEnd = true
    return {
      type: 'utterance_end',
      sessionId: this.sessionId,
      source,
      entryId: target.id
    }
  }

  private recordSegment(
    state: SourceState,
    normalizedText: string,
    startTimeMs: number,
    entryId: string
  ): void {
    state.recentSegments.push({ normalizedText, startTimeMs, entryId })
    if (state.recentSegments.length > MAX_RECENT_SEGMENTS) {
      state.recentSegments.shift()
    }
  }

  getEntryById(source: AudioSource, entryId: string): TranscriptEntry | null {
    const found = this.sources[source].recentFinals.find((entry) => entry.id === entryId)
    return found ? { ...found } : null
  }
}
