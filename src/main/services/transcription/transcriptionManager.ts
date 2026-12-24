import { randomUUID } from 'node:crypto'
import { TRANSCRIPTION_DEFAULTS } from '@shared/constants/transcription'
import type { SessionMode } from '@shared/types/session'
import type {
  AudioSource,
  SourceTranscriptionStatus,
  TranscriptEntry,
  TranscriptEvent
} from '@shared/types/transcript'
import type { TranscriptEventBus } from '../events/transcriptEventBus'
import type { SessionTranscriptionHooks } from '../sessions/sessionManager'
import type { CredentialStore } from '../settings/credentialStore'
import type { SettingsService } from '../settings/settingsService'
import type { CueDatabase } from '../storage/database'
import {
  DeepgramStream,
  type DeepgramIncomingMessage,
  type WebSocketFactory
} from './deepgramStream'
import { MockTranscriptionProvider } from './mockTranscriptionProvider'
import { getTranscriptFixtureById } from './transcriptFixtures'
import { TranscriptProcessor } from './transcriptProcessor'

export interface TranscriptionManagerCallbacks {
  onTranscriptEvent?: (event: TranscriptEvent) => void
  onStatusesChange?: (statuses: SourceTranscriptionStatus[]) => void
}

function defaultSourceStatus(source: AudioSource, isMock = false): SourceTranscriptionStatus {
  return {
    source,
    state: 'disconnected',
    reconnectAttempt: 0,
    maxReconnectAttempts: TRANSCRIPTION_DEFAULTS.reconnectBackoffMs.length,
    error: null,
    errorCode: null,
    isMock,
    lastEventAt: null
  }
}

function toNodeBuffer(data: Uint8Array | ArrayBuffer): Buffer {
  if (Buffer.isBuffer(data)) return data
  if (data instanceof Uint8Array) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  }
  return Buffer.from(data)
}

/**
 * Coordinates two independent transcription streams (system audio and microphone),
 * persists finalized entries according to retention settings, and broadcasts live
 * transcript events to the renderer and the internal Phase 03 TranscriptEventBus.
 */
export class TranscriptionManager implements SessionTranscriptionHooks {
  private readonly db: CueDatabase
  private readonly settingsService: SettingsService
  private readonly credentialStore: CredentialStore
  private readonly eventBus: TranscriptEventBus
  private readonly callbacks: TranscriptionManagerCallbacks
  private readonly wsFactory?: WebSocketFactory

  private readonly processor = new TranscriptProcessor()
  private streams: Record<AudioSource, DeepgramStream | null> = {
    system: null,
    microphone: null
  }
  private mockProvider: MockTranscriptionProvider | null = null
  private statuses: Record<AudioSource, SourceTranscriptionStatus> = {
    system: defaultSourceStatus('system'),
    microphone: defaultSourceStatus('microphone')
  }

  private activeSessionId: string | null = null
  private retainTranscripts = true
  private activeMode: SessionMode = 'live'
  private lifecycleSeq = 0
  private readonly sessionEntriesCache = new Map<string, TranscriptEntry[]>()

  constructor(
    db: CueDatabase,
    settingsService: SettingsService,
    credentialStore: CredentialStore,
    eventBus: TranscriptEventBus,
    callbacks: TranscriptionManagerCallbacks = {},
    wsFactory?: WebSocketFactory
  ) {
    this.db = db
    this.settingsService = settingsService
    this.credentialStore = credentialStore
    this.eventBus = eventBus
    this.callbacks = callbacks
    this.wsFactory = wsFactory
  }

  getStatuses(): SourceTranscriptionStatus[] {
    return [{ ...this.statuses.system }, { ...this.statuses.microphone }]
  }

  /**
   * Returns finalized transcript entries for a session, preferring the live in-memory
   * buffer (so generation works even when transcript retention is disabled).
   */
  getSessionTranscriptEntries(sessionId: string): TranscriptEntry[] {
    const cached = this.sessionEntriesCache.get(sessionId)
    if (cached && cached.length > 0) {
      return [...cached]
    }
    return this.db.getSessionTranscripts(sessionId)
  }

  /**
   * Injects a prerecorded interview transcript fixture into a session for testing
   * transcript-based answer generation without live audio or Deepgram credentials.
   */
  injectFixture(sessionId: string, fixtureId: string): TranscriptEntry[] {
    const session = this.db.getSession(sessionId)
    if (!session) {
      throw new Error(`Session "${sessionId}" does not exist.`)
    }
    const fixture = getTranscriptFixtureById(fixtureId)
    if (!fixture) {
      throw new Error(`Unknown transcript fixture "${fixtureId}".`)
    }

    const existing = this.getSessionTranscriptEntries(sessionId)
    let cursorMs = existing.length > 0 ? existing[existing.length - 1].endTimeMs + 500 : 0
    const created: TranscriptEntry[] = []

    for (const turn of fixture.turns) {
      cursorMs += turn.gapBeforeMs
      const startTimeMs = cursorMs
      const endTimeMs = startTimeMs + turn.durationMs
      cursorMs = endTimeMs

      const entry: TranscriptEntry = {
        id: `fixture-${randomUUID()}`,
        sessionId,
        source: turn.speaker === 'interviewer' ? 'system' : 'microphone',
        speaker: turn.speaker,
        text: turn.text,
        startTimeMs,
        endTimeMs,
        isFinal: true,
        isUtteranceEnd: true,
        createdAt: new Date().toISOString()
      }

      if (session.retainTranscripts) {
        this.db.insertTranscriptEntry(entry)
      }
      this.appendToCache(entry)
      this.eventBus.emitFinalTranscript(entry)
      this.eventBus.emitUtteranceEnd({
        sessionId,
        source: entry.source,
        entry
      })
      this.callbacks.onTranscriptEvent?.({ type: 'final', entry })
      created.push(entry)
    }

    return created
  }

  private appendToCache(entry: TranscriptEntry): void {
    const existing = this.sessionEntriesCache.get(entry.sessionId) ?? []
    const idx = existing.findIndex((item) => item.id === entry.id)
    if (idx !== -1) {
      existing[idx] = entry
    } else {
      existing.push(entry)
      existing.sort((a, b) => {
        if (a.startTimeMs !== b.startTimeMs) return a.startTimeMs - b.startTimeMs
        return a.createdAt.localeCompare(b.createdAt)
      })
    }
    this.sessionEntriesCache.set(entry.sessionId, existing)
  }

  private markUtteranceEndInCache(sessionId: string, entryId: string): void {
    const existing = this.sessionEntriesCache.get(sessionId)
    if (!existing) return
    const target = existing.find((item) => item.id === entryId)
    if (target) {
      target.isUtteranceEnd = true
    }
  }

  async startSession(params: {
    sessionId: string
    mode: SessionMode
    enableMicrophone: boolean
    enableSystemAudio: boolean
    retainTranscripts: boolean
    getElapsedMs: () => number
  }): Promise<void> {
    await this.closeAllStreams(false)

    this.activeSessionId = params.sessionId
    this.retainTranscripts = params.retainTranscripts
    this.activeMode = params.mode
    this.sessionEntriesCache.set(params.sessionId, [])
    this.processor.reset(params.sessionId)
    this.callbacks.onTranscriptEvent?.({ type: 'reset', sessionId: params.sessionId })

    await this.openStreamsForCurrentSession(params)
  }

  async pauseSession(sessionId: string): Promise<void> {
    if (this.activeSessionId !== sessionId) return
    await this.closeAllStreams(true)

    const micClear = this.processor.clearInterim('microphone')
    if (micClear) this.callbacks.onTranscriptEvent?.(micClear)
    const sysClear = this.processor.clearInterim('system')
    if (sysClear) this.callbacks.onTranscriptEvent?.(sysClear)
  }

  async resumeSession(params: {
    sessionId: string
    mode: SessionMode
    enableMicrophone: boolean
    enableSystemAudio: boolean
    getElapsedMs: () => number
  }): Promise<void> {
    if (this.activeSessionId !== params.sessionId) {
      this.activeSessionId = params.sessionId
      this.processor.reset(params.sessionId)
    }
    this.activeMode = params.mode
    await this.openStreamsForCurrentSession(params, false)
  }

  async endSession(sessionId: string): Promise<void> {
    if (this.activeSessionId !== sessionId) return
    await this.closeAllStreams(true)

    const micClear = this.processor.clearInterim('microphone')
    if (micClear) this.callbacks.onTranscriptEvent?.(micClear)
    const sysClear = this.processor.clearInterim('system')
    if (sysClear) this.callbacks.onTranscriptEvent?.(sysClear)

    this.activeSessionId = null
  }

  handleAudioChunk(
    sessionId: string,
    source: AudioSource,
    pcm: Uint8Array | ArrayBuffer
  ): void {
    if (this.activeSessionId !== sessionId || this.activeMode !== 'live') return
    const stream = this.streams[source]
    if (!stream) return
    stream.sendAudio(toNodeBuffer(pcm))
  }

  handleAudioSourceError(
    sessionId: string | null,
    source: AudioSource,
    error: string,
    code: string
  ): void {
    if (sessionId && this.activeSessionId !== sessionId) return
    // Record source error without tearing down the healthy sibling stream.
    this.updateStatus(source, {
      ...this.statuses[source],
      state: 'error',
      error,
      errorCode: code
    })
  }

  private async openStreamsForCurrentSession(
    params: {
      enableMicrophone: boolean
      enableSystemAudio: boolean
      getElapsedMs: () => number
    },
    resetMockCursor = true
  ): Promise<void> {
    if (this.activeMode === 'mock') {
      this.mockProvider = new MockTranscriptionProvider({
        enableMicrophone: params.enableMicrophone,
        enableSystemAudio: params.enableSystemAudio,
        getElapsedMs: params.getElapsedMs,
        onMessage: (source, message, anchorOffsetMs) =>
          this.handleIncomingMessage(source, message, anchorOffsetMs),
        onStatusChange: (status) => this.updateStatus(status.source, status)
      })
      this.mockProvider.start(resetMockCursor)
      return
    }

    const apiKey = this.credentialStore.getApiKey()
    if (!apiKey) {
      throw new Error(
        'Deepgram API key is missing. Add your API key in Settings or enable Mock Mode.'
      )
    }

    const settings = this.settingsService.getSettings()
    const sourcesToOpen: AudioSource[] = []
    if (params.enableMicrophone) sourcesToOpen.push('microphone')
    if (params.enableSystemAudio) sourcesToOpen.push('system')

    const seq = this.lifecycleSeq
    const results = await Promise.allSettled(
      sourcesToOpen.map(async (source) => {
        const stream = new DeepgramStream({
          source,
          apiKey,
          language: settings.language,
          endpointingMs: settings.endpointingMs,
          getElapsedMs: params.getElapsedMs,
          wsFactory: this.wsFactory,
          onMessage: (message, anchorOffsetMs) =>
            this.handleIncomingMessage(source, message, anchorOffsetMs),
          onStatusChange: (status) => this.updateStatus(source, status)
        })
        this.streams[source] = stream
        await stream.open()
      })
    )

    if (seq !== this.lifecycleSeq) {
      await this.closeAllStreams(false)
      return
    }

    // Allow degraded single-source operation: fail session startup only if ALL requested sources fail.
    const allFailed = results.every((res) => res.status === 'rejected')
    if (allFailed && results.length > 0) {
      const firstError = results[0].status === 'rejected' ? results[0].reason : null
      throw firstError instanceof Error
        ? firstError
        : new Error('Unable to connect to Deepgram transcription service.')
    }
  }

  private async closeAllStreams(graceful: boolean): Promise<void> {
    this.lifecycleSeq++
    if (this.mockProvider) {
      this.mockProvider.stop()
      this.mockProvider = null
    }

    const closing: Array<Promise<void>> = []
    for (const source of ['microphone', 'system'] as const) {
      const stream = this.streams[source]
      this.streams[source] = null
      if (stream) {
        closing.push(stream.close(graceful))
      } else {
        this.updateStatus(source, defaultSourceStatus(source, this.activeMode === 'mock'))
      }
    }
    await Promise.allSettled(closing)
  }

  private handleIncomingMessage(
    source: AudioSource,
    message: DeepgramIncomingMessage,
    anchorOffsetMs: number
  ): void {
    const events = this.processor.processMessage(source, message, anchorOffsetMs)
    for (const event of events) {
      if (event.type === 'final') {
        if (this.retainTranscripts) {
          this.db.insertTranscriptEntry(event.entry)
        }
        this.appendToCache(event.entry)
        this.eventBus.emitFinalTranscript(event.entry)
        if (event.entry.isUtteranceEnd) {
          this.eventBus.emitUtteranceEnd({
            sessionId: event.entry.sessionId,
            source: event.entry.source,
            entry: event.entry
          })
        }
      } else if (event.type === 'utterance_end') {
        if (this.retainTranscripts) {
          this.db.markEntryUtteranceEnd(event.entryId)
        }
        this.markUtteranceEndInCache(event.sessionId, event.entryId)
        const entry = this.processor.getEntryById(event.source, event.entryId)
        if (entry) {
          this.eventBus.emitUtteranceEnd({
            sessionId: event.sessionId,
            source: event.source,
            entry
          })
        }
      }

      this.callbacks.onTranscriptEvent?.(event)
    }
  }

  private updateStatus(source: AudioSource, status: SourceTranscriptionStatus): void {
    this.statuses = {
      ...this.statuses,
      [source]: status
    }
    this.callbacks.onStatusesChange?.(this.getStatuses())
  }
}
