import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AnswerGenerationService } from '@main/services/ai/answerGenerationService'
import { normalizeAiError } from '@main/services/ai/aiProvider'
import { MockAiProvider } from '@main/services/ai/mockAiProvider'
import {
  OpenAiAnswerProvider,
  type OpenAiClientFactory,
  type OpenAiStreamEventLike
} from '@main/services/ai/openAiProvider'
import { ContextService } from '@main/services/context/contextService'
import { CredentialStore, type SafeStorageAdapter } from '@main/services/settings/credentialStore'
import { SettingsService } from '@main/services/settings/settingsService'
import { CueDatabase } from '@main/services/storage/database'
import type { AiStreamEvent } from '@shared/types/ai'

function createSafeStorage(): SafeStorageAdapter {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(text, 'utf8'),
    decryptString: (buf) => buf.toString('utf8')
  }
}

async function* yieldEvents(
  events: OpenAiStreamEventLike[],
  throwAfter?: Error
): AsyncIterable<OpenAiStreamEventLike> {
  for (const event of events) {
    yield event
  }
  if (throwAfter) {
    throw throwAfter
  }
}

describe('AI generation, OpenAI provider, and error handling', () => {
  let tempDir: string
  let db: CueDatabase
  let settingsService: SettingsService
  let credentialStore: CredentialStore
  let contextService: ContextService
  let streamEvents: AiStreamEvent[]

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'cue-ai-test-'))
    db = new CueDatabase(':memory:')
    settingsService = new SettingsService(db)
    credentialStore = new CredentialStore(tempDir, createSafeStorage())
    contextService = new ContextService(db)
    streamEvents = []
  })

  afterEach(() => {
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('refuses generation with missing_api_key when no OpenAI key is configured and mock mode is off', async () => {
    const service = new AnswerGenerationService({
      db,
      settingsService,
      credentialStore,
      contextService,
      onStreamEvent: (e) => streamEvents.push(e)
    })

    await expect(
      service.generateAnswer({
        sessionId: null,
        questionSource: 'manual_question',
        manualQuestion: 'What is your strongest technical skill?'
      })
    ).rejects.toMatchObject({
      normalized: { code: 'missing_api_key' }
    })

    expect(streamEvents).toHaveLength(0)
  })

  it('streams mock responses, preserves partial text on cancellation, and blocks overlapping requests', async () => {
    settingsService.updateSettings({ mockAiMode: true })
    const service = new AnswerGenerationService({
      db,
      settingsService,
      credentialStore,
      contextService,
      mockProvider: new MockAiProvider({ chunkDelayMs: 15 }),
      onStreamEvent: (e) => streamEvents.push(e)
    })

    const promise = service.generateAnswer({
      sessionId: null,
      questionSource: 'manual_question',
      manualQuestion: 'How do you handle debugging race conditions?',
      answerLengthOverride: 'detailed'
    })

    // Overlapping call must be rejected while active
    await expect(
      service.generateAnswer({
        sessionId: null,
        questionSource: 'manual_question',
        manualQuestion: 'Another question?'
      })
    ).rejects.toMatchObject({
      normalized: { code: 'request_in_progress' }
    })

    // Wait for at least 3 streamed deltas then cancel
    await new Promise<void>((resolve) => {
      const interval = setInterval(() => {
        if (streamEvents.filter((e) => e.type === 'delta').length >= 3) {
          clearInterval(interval)
          service.cancelGeneration()
          resolve()
        }
      }, 10)
    })

    const cancelled = await promise
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.isPartial).toBe(true)
    expect(cancelled.isMock).toBe(true)
    expect(cancelled.answerText.length).toBeGreaterThan(0)
    expect(streamEvents.at(-1)?.type).toBe('cancelled')

    const persisted = db.listGeneratedAnswers(null)
    expect(persisted).toHaveLength(1)
    expect(persisted[0].answerText).toBe(cancelled.answerText)
  })

  it('streams OpenAI Responses API deltas and preserves partial text if stream fails mid-way', async () => {
    let capturedInstructions = ''
    let capturedInput = ''
    const mockFactory: OpenAiClientFactory = () => ({
      responses: {
        create: async (params) => {
          capturedInstructions = params.instructions
          capturedInput = params.input
          return yieldEvents(
            [
              { type: 'response.output_text.delta', delta: 'I start by ' },
              { type: 'response.output_text.delta', delta: 'isolating the bottleneck.' }
            ],
            Object.assign(new Error('network reset'), { code: 'ECONNRESET' })
          )
        }
      },
      models: {
        retrieve: async (model) => ({ id: model })
      }
    })

    credentialStore.setProviderApiKey('openai', 'sk-test-openai-key-123456')
    contextService.createItem({
      category: 'persistent',
      kind: 'resume',
      title: 'Default Resume',
      content: 'Built Electron and TypeScript developer tools.',
      source: 'manual'
    })

    const service = new AnswerGenerationService({
      db,
      settingsService,
      credentialStore,
      contextService,
      openAiClientFactory: mockFactory,
      onStreamEvent: (e) => streamEvents.push(e)
    })

    const result = await service.generateAnswer({
      sessionId: null,
      questionSource: 'manual_question',
      manualQuestion: 'How do you optimize Electron startup?'
    })

    expect(capturedInstructions).toMatch(/first person/i)
    expect(capturedInput).toContain('Built Electron and TypeScript developer tools.')
    expect(result.status).toBe('error')
    expect(result.isPartial).toBe(true)
    expect(result.answerText).toBe('I start by isolating the bottleneck.')
    expect(result.errorCode).toBe('network_error')
    expect(streamEvents.at(-1)?.type).toBe('error')
  })

  it('tests OpenAI model connectivity and normalizes common HTTP errors without leaking keys', async () => {
    const okProvider = new OpenAiAnswerProvider('sk-secret-key-999999', () => ({
      responses: {
        create: async () => yieldEvents([])
      },
      models: {
        retrieve: async (model) => ({ id: model })
      }
    }))
    const okTest = await okProvider.testConnection('gpt-4.1-mini')
    expect(okTest.ok).toBe(true)
    expect(okTest.model).toBe('gpt-4.1-mini')

    const unauthorized = normalizeAiError({
      status: 401,
      message: 'Incorrect API key provided: sk-secret-key-999999'
    })
    expect(unauthorized.code).toBe('unauthorized')
    expect(unauthorized.message).not.toContain('sk-secret-key-999999')

    expect(normalizeAiError({ status: 404, message: 'model not found' }).code).toBe(
      'model_unavailable'
    )
    expect(normalizeAiError({ status: 429, message: 'rate limit' }).code).toBe('rate_limited')
    expect(normalizeAiError({ status: 503, message: 'unavailable' }).code).toBe('provider_error')
  })

  it('regenerates an answer with updated live context while preserving the original question', async () => {
    const seenPrompts: string[] = []
    const mockFactory: OpenAiClientFactory = () => ({
      responses: {
        create: async (params) => {
          seenPrompts.push(params.input)
          return yieldEvents([
            { type: 'response.output_text.delta', delta: 'Grounded answer text.' }
          ])
        }
      },
      models: {
        retrieve: async (model) => ({ id: model })
      }
    })

    const session = db.createSession({
      id: '33333333-3333-4333-8333-333333333333',
      title: 'System Design Screen',
      status: 'active',
      mode: 'manual',
      startedAt: '2026-12-23T12:00:00.000Z',
      retainTranscripts: true
    })

    credentialStore.setProviderApiKey('openai', 'sk-test-openai-key-abcdef')
    const service = new AnswerGenerationService({
      db,
      settingsService,
      credentialStore,
      contextService,
      openAiClientFactory: mockFactory
    })

    const first = await service.generateAnswer({
      sessionId: session.id,
      questionSource: 'manual_question',
      manualQuestion: 'How would you scale webhooks?'
    })
    expect(first.status).toBe('completed')
    expect(seenPrompts[0]).not.toContain('Idempotency keys are mandatory')

    // Add live context mid-session without restarting
    contextService.createItem({
      category: 'live',
      kind: 'live_requirement',
      sessionId: session.id,
      title: 'Delivery Requirement',
      content: 'Idempotency keys are mandatory and retries use exponential backoff.',
      source: 'manual'
    })

    const second = await service.regenerateAnswer({
      answerId: first.id,
      answerLengthOverride: 'detailed'
    })

    expect(second.questionText).toBe('How would you scale webhooks?')
    expect(second.answerLength).toBe('detailed')
    expect(seenPrompts[1]).toContain('Idempotency keys are mandatory')
    expect(db.listGeneratedAnswers(session.id)).toHaveLength(2)
  })
})
