import { randomUUID } from 'node:crypto'
import type {
  AiNormalizedError,
  AiStreamEvent,
  GenerateAnswerRequest,
  GeneratedAnswerRecord,
  RegenerateAnswerRequest
} from '@shared/types/ai'
import type { AnswerLengthPreset } from '@shared/types/context'
import type { TranscriptEntry } from '@shared/types/transcript'
import type { ContextService } from '../context/contextService'
import type { CredentialStore } from '../settings/credentialStore'
import type { SettingsService } from '../settings/settingsService'
import type { CueDatabase } from '../storage/database'
import {
  AiProviderError,
  normalizeAiError,
  type AiAnswerProvider
} from './aiProvider'
import { MockAiProvider } from './mockAiProvider'
import { OpenAiAnswerProvider, type OpenAiClientFactory } from './openAiProvider'
import { buildInterviewPrompt } from './promptBuilder'

export interface AnswerGenerationServiceOptions {
  db: CueDatabase
  settingsService: SettingsService
  credentialStore: CredentialStore
  contextService: ContextService
  getTranscriptEntries?: (sessionId: string) => TranscriptEntry[]
  onStreamEvent?: (event: AiStreamEvent) => void
  openAiClientFactory?: OpenAiClientFactory
  mockProvider?: MockAiProvider
}

interface ActiveGenerationHandle {
  answerId: string
  controller: AbortController
}

export class AnswerGenerationService {
  private readonly db: CueDatabase
  private readonly settingsService: SettingsService
  private readonly credentialStore: CredentialStore
  private readonly contextService: ContextService
  private readonly getTranscriptEntries: (sessionId: string) => TranscriptEntry[]
  private readonly onStreamEvent?: (event: AiStreamEvent) => void
  private readonly openAiClientFactory?: OpenAiClientFactory
  private readonly mockProvider: MockAiProvider

  private activeGeneration: ActiveGenerationHandle | null = null

  constructor(options: AnswerGenerationServiceOptions) {
    this.db = options.db
    this.settingsService = options.settingsService
    this.credentialStore = options.credentialStore
    this.contextService = options.contextService
    this.getTranscriptEntries =
      options.getTranscriptEntries ?? ((sessionId) => this.db.getSessionTranscripts(sessionId))
    this.onStreamEvent = options.onStreamEvent
    this.openAiClientFactory = options.openAiClientFactory
    this.mockProvider = options.mockProvider ?? new MockAiProvider()
  }

  isGenerating(): boolean {
    return this.activeGeneration !== null
  }

  listAnswers(sessionId: string | null): GeneratedAnswerRecord[] {
    return this.db.listGeneratedAnswers(sessionId)
  }

  cancelGeneration(answerId?: string): boolean {
    if (!this.activeGeneration) return false
    if (answerId && this.activeGeneration.answerId !== answerId) return false
    this.activeGeneration.controller.abort()
    return true
  }

  private resolveProvider(): { provider: AiAnswerProvider; model: string } {
    const settings = this.settingsService.getSettings()
    if (settings.mockAiMode) {
      return {
        provider: this.mockProvider,
        model: 'mock-local-simulator'
      }
    }

    // Never silently fall back to mock responses when real OpenAI is selected.
    const apiKey = this.credentialStore.getProviderApiKey('openai')
    if (!apiKey) {
      throw new AiProviderError({
        code: 'missing_api_key',
        message:
          'OpenAI API key is not configured. Add your API key in Settings → AI Generation, or explicitly enable Mock AI Mode for testing.',
        retryable: false
      })
    }

    return {
      provider: new OpenAiAnswerProvider(apiKey, this.openAiClientFactory),
      model: settings.openaiModel.trim()
    }
  }

  private resolveQuestion(request: GenerateAnswerRequest): {
    questionText: string
    sourceTranscriptEntryId: string | null
    transcriptEntries: TranscriptEntry[]
  } {
    const transcriptEntries = request.sessionId
      ? this.getTranscriptEntries(request.sessionId)
      : []

    if (request.questionSource === 'manual_question') {
      const text = (request.manualQuestion ?? '').trim()
      if (!text) {
        throw new AiProviderError({
          code: 'no_question',
          message: 'Enter a question before generating an answer.',
          retryable: false
        })
      }
      return {
        questionText: text,
        sourceTranscriptEntryId: null,
        transcriptEntries
      }
    }

    if (!request.sessionId || transcriptEntries.length === 0) {
      throw new AiProviderError({
        code: 'no_question',
        message:
          'No finalized transcript entries are available yet. Enter a question manually or inject a transcript fixture to test.',
        retryable: false
      })
    }

    if (request.questionSource === 'selected_transcript') {
      if (!request.selectedTranscriptEntryId) {
        throw new AiProviderError({
          code: 'no_question',
          message: 'Select a transcript segment first before generating from a selection.',
          retryable: false
        })
      }
      const match = transcriptEntries.find((e) => e.id === request.selectedTranscriptEntryId)
      if (!match) {
        throw new AiProviderError({
          code: 'no_question',
          message: 'The selected transcript segment could not be found in this session.',
          retryable: false
        })
      }
      return {
        questionText: match.text.trim(),
        sourceTranscriptEntryId: match.id,
        transcriptEntries
      }
    }

    // latest_interviewer: pick the most recent finalized entry from the interviewer/system audio.
    for (let i = transcriptEntries.length - 1; i >= 0; i--) {
      const entry = transcriptEntries[i]
      if (entry.speaker === 'interviewer' && entry.text.trim().length > 0) {
        return {
          questionText: entry.text.trim(),
          sourceTranscriptEntryId: entry.id,
          transcriptEntries
        }
      }
    }

    throw new AiProviderError({
      code: 'no_question',
      message:
        'No interviewer utterance was found in the transcript yet. You can manually select any transcript row or type a question.',
      retryable: false
    })
  }

  private resolveAnswerLength(
    sessionId: string | null,
    explicitOverride?: AnswerLengthPreset
  ): AnswerLengthPreset {
    if (explicitOverride) return explicitOverride
    if (sessionId) {
      const sessionMeta = this.db.getSessionContextMetadata(sessionId)
      if (sessionMeta?.answerLengthOverride) {
        return sessionMeta.answerLengthOverride
      }
    }
    return this.settingsService.getSettings().defaultAnswerLength
  }

  async generateAnswer(request: GenerateAnswerRequest): Promise<GeneratedAnswerRecord> {
    if (this.activeGeneration) {
      throw new AiProviderError({
        code: 'request_in_progress',
        message: 'An answer is already being generated. Stop it before starting a new request.',
        retryable: true
      })
    }

    const { provider, model } = this.resolveProvider()
    const { questionText, sourceTranscriptEntryId, transcriptEntries } =
      this.resolveQuestion(request)
    const answerLength = this.resolveAnswerLength(request.sessionId, request.answerLengthOverride)

    return this.runGeneration({
      sessionId: request.sessionId,
      questionText,
      questionSource: request.questionSource,
      sourceTranscriptEntryId,
      transcriptEntries,
      answerLength,
      provider,
      model
    })
  }

  async regenerateAnswer(request: RegenerateAnswerRequest): Promise<GeneratedAnswerRecord> {
    if (this.activeGeneration) {
      throw new AiProviderError({
        code: 'request_in_progress',
        message: 'An answer is already being generated. Stop it before regenerating.',
        retryable: true
      })
    }

    const previous = this.db.getGeneratedAnswer(request.answerId)
    if (!previous) {
      throw new AiProviderError({
        code: 'no_question',
        message: 'The previous answer could not be found to regenerate.',
        retryable: false
      })
    }

    const { provider, model } = this.resolveProvider()
    const transcriptEntries = previous.sessionId
      ? this.getTranscriptEntries(previous.sessionId)
      : []
    const answerLength = this.resolveAnswerLength(
      previous.sessionId,
      request.answerLengthOverride ?? previous.answerLength
    )

    return this.runGeneration({
      sessionId: previous.sessionId,
      questionText: previous.questionText,
      questionSource: previous.questionSource,
      sourceTranscriptEntryId: previous.sourceTranscriptEntryId,
      transcriptEntries,
      answerLength,
      provider,
      model
    })
  }

  private async runGeneration(params: {
    sessionId: string | null
    questionText: string
    questionSource: GenerateAnswerRequest['questionSource']
    sourceTranscriptEntryId: string | null
    transcriptEntries: TranscriptEntry[]
    answerLength: AnswerLengthPreset
    provider: AiAnswerProvider
    model: string
  }): Promise<GeneratedAnswerRecord> {
    const effectiveContext = this.contextService.getEffectiveContext(params.sessionId)
    const prompt = buildInterviewPrompt({
      effectiveContext,
      transcriptEntries: params.transcriptEntries,
      targetQuestion: params.questionText,
      questionSource: params.questionSource,
      selectedTranscriptEntryId: params.sourceTranscriptEntryId,
      answerLength: params.answerLength
    })

    const hasResume = effectiveContext.persistentItems.some(
      (item) => item.kind === 'resume' && item.content.trim().length > 0
    )
    const hasJobDescription = effectiveContext.sessionItems.some(
      (item) => item.kind === 'job_description' && item.content.trim().length > 0
    )

    const answerId = randomUUID()
    const controller = new AbortController()
    this.activeGeneration = { answerId, controller }

    const now = new Date().toISOString()
    let record: GeneratedAnswerRecord = {
      id: answerId,
      sessionId: params.sessionId,
      questionText: params.questionText,
      questionSource: params.questionSource,
      sourceTranscriptEntryId: params.sourceTranscriptEntryId,
      answerText: '',
      answerLength: params.answerLength,
      provider: params.provider.id,
      model: params.model,
      status: 'streaming',
      isPartial: false,
      isMock: params.provider.isMock,
      errorCode: null,
      errorMessage: null,
      contextWarnings: prompt.warnings,
      createdAt: now,
      completedAt: null
    }

    this.onStreamEvent?.({ type: 'started', answer: { ...record } })

    let accumulated = ''
    try {
      await params.provider.streamAnswer({
        model: params.model,
        prompt,
        answerLength: params.answerLength,
        questionText: params.questionText,
        hasResume,
        hasJobDescription,
        liveContextCount: effectiveContext.liveItems.length,
        signal: controller.signal,
        onDelta: (delta) => {
          accumulated += delta
          this.onStreamEvent?.({
            type: 'delta',
            answerId,
            sessionId: params.sessionId,
            delta,
            text: accumulated
          })
        }
      })

      record = {
        ...record,
        answerText: accumulated,
        status: 'completed',
        isPartial: false,
        completedAt: new Date().toISOString()
      }
      this.persistIfSessionValid(record)
      this.onStreamEvent?.({ type: 'completed', answer: { ...record } })
      return record
    } catch (error) {
      const normalized: AiNormalizedError = normalizeAiError(error)
      const isCancelled = normalized.code === 'cancelled' || controller.signal.aborted
      record = {
        ...record,
        answerText: accumulated,
        status: isCancelled ? 'cancelled' : 'error',
        isPartial: accumulated.length > 0,
        errorCode: isCancelled ? 'cancelled' : normalized.code,
        errorMessage: isCancelled ? 'Generation stopped.' : normalized.message,
        completedAt: new Date().toISOString()
      }
      this.persistIfSessionValid(record)

      if (isCancelled) {
        this.onStreamEvent?.({ type: 'cancelled', answer: { ...record } })
      } else {
        this.onStreamEvent?.({
          type: 'error',
          answer: { ...record },
          error: normalized
        })
      }
      return record
    } finally {
      if (this.activeGeneration?.answerId === answerId) {
        this.activeGeneration = null
      }
    }
  }

  private persistIfSessionValid(record: GeneratedAnswerRecord): void {
    // Only persist if sessionId is null or still exists in SQLite (avoids FK error if deleted mid-stream).
    if (record.sessionId && !this.db.getSession(record.sessionId)) {
      return
    }
    this.db.saveGeneratedAnswer(record)
  }
}
