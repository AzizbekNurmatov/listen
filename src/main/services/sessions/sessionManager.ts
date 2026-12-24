import { randomUUID } from 'node:crypto'
import { formatSessionNameTemplate } from '@shared/utils/format'
import type {
  ActiveSessionState,
  SessionDetailResponse,
  SessionMode,
  SessionRecord,
  SessionStatus,
  StartSessionRequest
} from '@shared/types/session'
import type { CaptureCommand } from '@shared/constants/ipc'
import type { ContextService } from '../context/contextService'
import type { CueDatabase } from '../storage/database'
import type { SettingsService } from '../settings/settingsService'
import type { TranscriptEventBus } from '../events/transcriptEventBus'
import { assertSessionTransition, isSessionRunning } from './sessionStateMachine'

export interface SessionTranscriptionHooks {
  startSession: (params: {
    sessionId: string
    mode: SessionMode
    enableMicrophone: boolean
    enableSystemAudio: boolean
    retainTranscripts: boolean
    getElapsedMs: () => number
  }) => Promise<void>
  pauseSession: (sessionId: string) => Promise<void>
  resumeSession: (params: {
    sessionId: string
    mode: SessionMode
    enableMicrophone: boolean
    enableSystemAudio: boolean
    getElapsedMs: () => number
  }) => Promise<void>
  endSession: (sessionId: string) => Promise<void>
}

export interface SessionManagerCallbacks {
  onStateChange?: (state: ActiveSessionState) => void
  onSessionsListChange?: (sessions: SessionRecord[]) => void
  onCaptureCommand?: (command: CaptureCommand) => void
}

export class SessionManager {
  private readonly db: CueDatabase
  private readonly settingsService: SettingsService
  private readonly eventBus: TranscriptEventBus
  private readonly callbacks: SessionManagerCallbacks
  private hooks: SessionTranscriptionHooks | null = null
  private contextService: ContextService | null = null

  private state: ActiveSessionState = {
    sessionId: null,
    title: '',
    status: 'idle',
    mode: 'live',
    startedAtEpochMs: null,
    elapsedMs: 0,
    retainTranscripts: true,
    enableMicrophone: true,
    enableSystemAudio: true,
    consentConfirmed: false,
    errorMessage: null
  }

  private activeSegmentStartedAtMs: number | null = null
  private accumulatedActiveMs = 0
  private operationSeq = 0

  constructor(
    db: CueDatabase,
    settingsService: SettingsService,
    eventBus: TranscriptEventBus,
    callbacks: SessionManagerCallbacks = {}
  ) {
    this.db = db
    this.settingsService = settingsService
    this.eventBus = eventBus
    this.callbacks = callbacks
  }

  setTranscriptionHooks(hooks: SessionTranscriptionHooks): void {
    this.hooks = hooks
  }

  setContextService(contextService: ContextService): void {
    this.contextService = contextService
  }

  getElapsedMs(nowMs: number = Date.now()): number {
    if (this.state.status === 'active' && this.activeSegmentStartedAtMs !== null) {
      return this.accumulatedActiveMs + Math.max(0, nowMs - this.activeSegmentStartedAtMs)
    }
    return this.accumulatedActiveMs
  }

  getActiveState(): ActiveSessionState {
    return {
      ...this.state,
      elapsedMs: this.getElapsedMs()
    }
  }

  listSessions(): SessionRecord[] {
    return this.db.listSessions()
  }

  getSessionDetail(sessionId: string): SessionDetailResponse | null {
    const session = this.db.getSession(sessionId)
    if (!session) return null
    const transcripts = this.db.getSessionTranscripts(sessionId)
    const answers = this.db.listGeneratedAnswers(sessionId)
    const contextMetadata = this.db.getSessionContextMetadata(sessionId)
    return { session, transcripts, answers, contextMetadata }
  }

  async start(request: StartSessionRequest): Promise<ActiveSessionState> {
    const manualOnly = request.manualOnly === true
    if (!manualOnly && !request.consentConfirmed) {
      throw new Error(
        'Please confirm that you have permission to transcribe this conversation before starting.'
      )
    }
    if (!manualOnly && !request.enableMicrophone && !request.enableSystemAudio) {
      throw new Error('Enable at least one audio source (microphone or system audio) to start.')
    }
    if (isSessionRunning(this.state.status)) {
      throw new Error(`Cannot start a new session while current session is "${this.state.status}".`)
    }

    const opId = ++this.operationSeq
    const settings = this.settingsService.getSettings()
    const sessionId = randomUUID()
    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()
    const mode: SessionMode = manualOnly
      ? 'manual'
      : settings.mockTranscriptionMode
        ? 'mock'
        : 'live'
    const enableMicrophone = manualOnly ? false : request.enableMicrophone
    const enableSystemAudio = manualOnly ? false : request.enableSystemAudio
    const title =
      request.title && request.title.trim().length > 0
        ? request.title.trim()
        : formatSessionNameTemplate(settings.defaultSessionNameTemplate, new Date(nowMs))

    this.accumulatedActiveMs = 0
    this.activeSegmentStartedAtMs = null

    this.db.createSession({
      id: sessionId,
      title,
      status: 'starting',
      mode,
      startedAt: nowIso,
      retainTranscripts: settings.retainTranscripts
    })

    if (request.sessionContext && this.contextService) {
      this.contextService.attachPreSessionDraft(sessionId, request.sessionContext)
    }

    this.transition({
      sessionId,
      title,
      status: 'starting',
      mode,
      startedAtEpochMs: nowMs,
      elapsedMs: 0,
      retainTranscripts: settings.retainTranscripts,
      enableMicrophone,
      enableSystemAudio,
      consentConfirmed: request.consentConfirmed || manualOnly,
      errorMessage: null
    })
    this.emitSessionsList()

    try {
      if (this.hooks && mode !== 'manual') {
        await this.hooks.startSession({
          sessionId,
          mode,
          enableMicrophone,
          enableSystemAudio,
          retainTranscripts: settings.retainTranscripts,
          getElapsedMs: () => this.getElapsedMs()
        })
      }

      // Guard against pause/end occurring while connection initialization was in flight.
      if (opId !== this.operationSeq || this.state.sessionId !== sessionId) {
        if (this.hooks && mode !== 'manual') {
          await this.hooks.pauseSession(sessionId).catch(() => {})
        }
        return this.getActiveState()
      }

      this.activeSegmentStartedAtMs = Date.now()
      this.db.updateSession({ id: sessionId, status: 'active' })
      this.transition({
        ...this.state,
        status: 'active',
        errorMessage: null
      })

      if (mode === 'live') {
        this.callbacks.onCaptureCommand?.({
          action: 'start',
          sessionId,
          enableMicrophone,
          enableSystemAudio,
          selectedMicrophoneId: settings.selectedMicrophoneId,
          selectedSystemSourceId: settings.selectedSystemSourceId
        })
      }
      this.emitSessionsList()
      return this.getActiveState()
    } catch (error) {
      if (opId !== this.operationSeq || this.state.sessionId !== sessionId) {
        return this.getActiveState()
      }
      const message = error instanceof Error ? error.message : 'Failed to start session.'
      this.activeSegmentStartedAtMs = null
      this.db.updateSession({
        id: sessionId,
        status: 'error',
        endedAt: new Date().toISOString(),
        durationMs: this.getElapsedMs(),
        errorMessage: message
      })
      this.transition({
        ...this.state,
        status: 'error',
        errorMessage: message
      })
      this.callbacks.onCaptureCommand?.({ action: 'stop', sessionId, reason: 'error' })
      this.emitSessionsList()
      throw error
    }
  }

  async pause(): Promise<ActiveSessionState> {
    if (!this.state.sessionId) {
      throw new Error('No active session to pause.')
    }
    if (this.state.status === 'paused') {
      return this.getActiveState()
    }
    if (this.state.status !== 'active' && this.state.status !== 'starting') {
      throw new Error(`Cannot pause a session in state "${this.state.status}".`)
    }

    const sessionId = this.state.sessionId
    this.operationSeq++

    if (this.activeSegmentStartedAtMs !== null) {
      this.accumulatedActiveMs += Math.max(0, Date.now() - this.activeSegmentStartedAtMs)
      this.activeSegmentStartedAtMs = null
    }

    this.callbacks.onCaptureCommand?.({ action: 'stop', sessionId, reason: 'pause' })

    if (this.hooks) {
      await this.hooks.pauseSession(sessionId).catch(() => {})
    }

    this.db.updateSession({
      id: sessionId,
      status: 'paused',
      durationMs: this.accumulatedActiveMs
    })

    this.transition({
      ...this.state,
      status: 'paused',
      elapsedMs: this.accumulatedActiveMs
    })
    this.emitSessionsList()
    return this.getActiveState()
  }

  async resume(): Promise<ActiveSessionState> {
    if (!this.state.sessionId || this.state.status !== 'paused') {
      throw new Error('No paused session to resume.')
    }

    const sessionId = this.state.sessionId
    const opId = ++this.operationSeq
    const settings = this.settingsService.getSettings()

    this.db.updateSession({ id: sessionId, status: 'starting' })
    this.transition({
      ...this.state,
      status: 'starting',
      errorMessage: null
    })

    try {
      if (this.hooks && this.state.mode !== 'manual') {
        await this.hooks.resumeSession({
          sessionId,
          mode: this.state.mode,
          enableMicrophone: this.state.enableMicrophone,
          enableSystemAudio: this.state.enableSystemAudio,
          getElapsedMs: () => this.getElapsedMs()
        })
      }

      if (opId !== this.operationSeq || this.state.sessionId !== sessionId) {
        if (this.hooks && this.state.mode !== 'manual') {
          await this.hooks.pauseSession(sessionId).catch(() => {})
        }
        return this.getActiveState()
      }

      this.activeSegmentStartedAtMs = Date.now()
      this.db.updateSession({ id: sessionId, status: 'active' })
      this.transition({
        ...this.state,
        status: 'active',
        errorMessage: null
      })

      if (this.state.mode === 'live') {
        this.callbacks.onCaptureCommand?.({
          action: 'start',
          sessionId,
          enableMicrophone: this.state.enableMicrophone,
          enableSystemAudio: this.state.enableSystemAudio,
          selectedMicrophoneId: settings.selectedMicrophoneId,
          selectedSystemSourceId: settings.selectedSystemSourceId
        })
      }
      this.emitSessionsList()
      return this.getActiveState()
    } catch (error) {
      if (opId !== this.operationSeq || this.state.sessionId !== sessionId) {
        return this.getActiveState()
      }
      const message = error instanceof Error ? error.message : 'Failed to resume session.'
      this.activeSegmentStartedAtMs = null
      this.db.updateSession({
        id: sessionId,
        status: 'error',
        errorMessage: message
      })
      this.transition({
        ...this.state,
        status: 'error',
        errorMessage: message
      })
      this.callbacks.onCaptureCommand?.({ action: 'stop', sessionId, reason: 'error' })
      this.emitSessionsList()
      throw error
    }
  }

  async end(): Promise<ActiveSessionState> {
    if (!this.state.sessionId) {
      return this.getActiveState()
    }
    if (this.state.status === 'ending' || this.state.status === 'completed') {
      return this.getActiveState()
    }

    const sessionId = this.state.sessionId
    this.operationSeq++

    if (this.activeSegmentStartedAtMs !== null) {
      this.accumulatedActiveMs += Math.max(0, Date.now() - this.activeSegmentStartedAtMs)
      this.activeSegmentStartedAtMs = null
    }

    this.callbacks.onCaptureCommand?.({ action: 'stop', sessionId, reason: 'end' })

    this.transition({
      ...this.state,
      status: 'ending',
      elapsedMs: this.accumulatedActiveMs
    })

    if (this.hooks) {
      await this.hooks.endSession(sessionId).catch(() => {})
    }

    const endedAt = new Date().toISOString()
    this.db.updateSession({
      id: sessionId,
      status: 'completed',
      endedAt,
      durationMs: this.accumulatedActiveMs
    })

    this.transition({
      ...this.state,
      status: 'completed',
      elapsedMs: this.accumulatedActiveMs,
      errorMessage: null
    })
    this.emitSessionsList()
    return this.getActiveState()
  }

  renameSession(sessionId: string, title: string): SessionRecord | null {
    const trimmed = title.trim()
    if (!trimmed) {
      throw new Error('Session title cannot be empty.')
    }
    const updated = this.db.renameSession(sessionId, trimmed)
    if (updated && this.state.sessionId === sessionId) {
      this.state = { ...this.state, title: trimmed }
      this.callbacks.onStateChange?.(this.getActiveState())
    }
    this.emitSessionsList()
    return updated
  }

  deleteSession(sessionId: string): boolean {
    if (this.state.sessionId === sessionId && isSessionRunning(this.state.status)) {
      throw new Error('End the active session before deleting it.')
    }
    const deleted = this.db.deleteSession(sessionId)
    if (deleted && this.state.sessionId === sessionId) {
      this.accumulatedActiveMs = 0
      this.activeSegmentStartedAtMs = null
      this.state = {
        sessionId: null,
        title: '',
        status: 'idle',
        mode: 'live',
        startedAtEpochMs: null,
        elapsedMs: 0,
        retainTranscripts: this.settingsService.getSettings().retainTranscripts,
        enableMicrophone: true,
        enableSystemAudio: true,
        consentConfirmed: false,
        errorMessage: null
      }
      this.callbacks.onStateChange?.(this.getActiveState())
    }
    this.emitSessionsList()
    return deleted
  }

  async handleAppQuit(): Promise<void> {
    if (this.state.sessionId && isSessionRunning(this.state.status)) {
      await this.end().catch(() => {})
    }
  }

  private transition(next: ActiveSessionState): void {
    const previousStatus: SessionStatus = this.state.status
    assertSessionTransition(previousStatus, next.status)
    this.state = next
    const snapshot = this.getActiveState()
    this.callbacks.onStateChange?.(snapshot)

    if (snapshot.sessionId && snapshot.status !== previousStatus) {
      this.eventBus.emitSessionLifecycle({
        sessionId: snapshot.sessionId,
        status: snapshot.status,
        previousStatus,
        timestamp: new Date().toISOString()
      })
    }
  }

  private emitSessionsList(): void {
    this.callbacks.onSessionsListChange?.(this.db.listSessions())
  }
}
