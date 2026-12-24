import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AnswerGenerationService } from '@main/services/ai/answerGenerationService'
import { MockAiProvider } from '@main/services/ai/mockAiProvider'
import type { OpenAiClientFactory, OpenAiStreamEventLike } from '@main/services/ai/openAiProvider'
import { ContextService } from '@main/services/context/contextService'
import { parseDocumentBuffer } from '@main/services/context/documentParser'
import { TranscriptEventBus } from '@main/services/events/transcriptEventBus'
import { SessionManager } from '@main/services/sessions/sessionManager'
import { CredentialStore, type SafeStorageAdapter } from '@main/services/settings/credentialStore'
import { SettingsService } from '@main/services/settings/settingsService'
import { CueDatabase } from '@main/services/storage/database'
import { TranscriptionManager } from '@main/services/transcription/transcriptionManager'
import type { AiStreamEvent } from '@shared/types/ai'
import type { TranscriptEvent } from '@shared/types/transcript'

function createSafeStorage(): SafeStorageAdapter {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(`enc:${text}`, 'utf8'),
    decryptString: (buf) => buf.toString('utf8').replace(/^enc:/, '')
  }
}

async function* yieldDeltas(chunks: string[]): AsyncIterable<OpenAiStreamEventLike> {
  for (const delta of chunks) {
    yield { type: 'response.output_text.delta', delta }
  }
}

describe('Phase 03 End-to-End Workflows (A–F)', () => {
  let tempDir: string
  let dbPath: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'cue-phase03-workflows-'))
    dbPath = join(tempDir, 'cue.db')
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('Workflow A — persists uploaded resume and personal instructions across restart', async () => {
    const parsedResume = await parseDocumentBuffer({
      fileName: 'alex_resume.txt',
      buffer: Buffer.from('Alex Rivera\n- Built Electron + TypeScript desktop apps\n- Improved startup speed by 30%', 'utf8')
    })

    const db1 = new CueDatabase(dbPath)
    const context1 = new ContextService(db1)
    context1.createItem({
      category: 'persistent',
      kind: 'resume',
      title: 'Default Resume',
      content: parsedResume.text,
      source: 'document_upload',
      documentMeta: parsedResume.metadata
    })
    context1.createItem({
      category: 'persistent',
      kind: 'personal_instructions',
      title: 'Personal Instructions',
      content: 'Prefer concrete engineering tradeoffs over buzzwords.',
      source: 'manual'
    })
    db1.close()

    // Simulate application restart
    const db2 = new CueDatabase(dbPath)
    const context2 = new ContextService(db2)
    const persistent = context2.listPersistentItems()

    expect(persistent).toHaveLength(2)
    expect(persistent.find((i) => i.kind === 'resume')?.content).toContain('Alex Rivera')
    expect(persistent.find((i) => i.kind === 'resume')?.documentMeta?.fileName).toBe(
      'alex_resume.txt'
    )
    expect(persistent.find((i) => i.kind === 'personal_instructions')?.content).toContain(
      'concrete engineering tradeoffs'
    )

    db2.close()
  })

  it('Workflow B — isolates session-specific context across unrelated interview sessions', async () => {
    const db = new CueDatabase(':memory:')
    const settingsService = new SettingsService(db)
    const eventBus = new TranscriptEventBus()
    const contextService = new ContextService(db)
    const sessionManager = new SessionManager(db, settingsService, eventBus)
    sessionManager.setContextService(contextService)

    contextService.createItem({
      category: 'persistent',
      kind: 'resume',
      title: 'Default Resume',
      content: 'Shared candidate resume content.',
      source: 'manual'
    })

    const session1 = await sessionManager.start({
      title: 'Acme Interview',
      enableMicrophone: false,
      enableSystemAudio: false,
      consentConfirmed: true,
      manualOnly: true,
      sessionContext: {
        companyName: 'Acme Corp',
        positionTitle: 'Senior Engineer',
        interviewType: 'Technical',
        jobDescription: 'Seeking distributed systems and Go experience.',
        preparationNotes: 'Mention queue backpressure design.',
        sessionInstructions: 'Focus on reliability.',
        answerLengthOverride: 'detailed',
        supportingDocuments: [
          {
            id: 'sup-1',
            title: 'Acme Research',
            content: 'Acme processes 1M webhooks daily.',
            source: 'manual',
            documentMeta: null
          }
        ]
      }
    })
    await sessionManager.end()

    const session2 = await sessionManager.start({
      title: 'Beta Interview',
      enableMicrophone: false,
      enableSystemAudio: false,
      consentConfirmed: true,
      manualOnly: true
    })

    const ctx1 = contextService.getEffectiveContext(session1.sessionId!)
    const ctx2 = contextService.getEffectiveContext(session2.sessionId!)

    expect(ctx1.sessionMetadata?.companyName).toBe('Acme Corp')
    expect(ctx1.sessionItems.some((i) => i.content.includes('distributed systems'))).toBe(true)
    expect(ctx1.sessionItems.some((i) => i.content.includes('1M webhooks daily'))).toBe(true)

    expect(ctx2.persistentItems).toHaveLength(1)
    expect(ctx2.sessionMetadata).toBeNull()
    expect(ctx2.sessionItems).toHaveLength(0)

    db.close()
  })

  it('Workflow C — streams answer for a manually entered question and persists linkage', async () => {
    const db = new CueDatabase(':memory:')
    const settingsService = new SettingsService(db)
    settingsService.updateSettings({ mockAiMode: true })
    const credentialStore = new CredentialStore(tempDir, createSafeStorage())
    const contextService = new ContextService(db)
    const eventBus = new TranscriptEventBus()
    const sessionManager = new SessionManager(db, settingsService, eventBus)
    sessionManager.setContextService(contextService)

    contextService.createItem({
      category: 'persistent',
      kind: 'resume',
      title: 'Default Resume',
      content: 'Senior TypeScript and React engineer.',
      source: 'manual'
    })

    const active = await sessionManager.start({
      title: 'Manual Question Test',
      enableMicrophone: false,
      enableSystemAudio: false,
      consentConfirmed: true,
      manualOnly: true,
      sessionContext: {
        companyName: 'Orbit',
        positionTitle: 'Frontend Lead',
        interviewType: 'Technical',
        jobDescription: 'Own React rendering performance and desktop UI architecture.',
        preparationNotes: '',
        sessionInstructions: '',
        answerLengthOverride: 'short',
        supportingDocuments: []
      }
    })

    const events: AiStreamEvent[] = []
    const aiService = new AnswerGenerationService({
      db,
      settingsService,
      credentialStore,
      contextService,
      mockProvider: new MockAiProvider({ chunkDelayMs: 0 }),
      onStreamEvent: (event) => events.push(event)
    })

    const answer = await aiService.generateAnswer({
      sessionId: active.sessionId,
      questionSource: 'manual_question',
      manualQuestion: 'How do you keep a streaming React UI responsive?'
    })

    expect(answer.status).toBe('completed')
    expect(answer.isMock).toBe(true)
    expect(answer.answerLength).toBe('short')
    expect(answer.questionSource).toBe('manual_question')
    expect(answer.answerText).toContain('resume')
    expect(answer.answerText).toContain('job description')
    expect(events.some((e) => e.type === 'delta')).toBe(true)
    expect(events[0].type).toBe('started')
    expect(events.at(-1)?.type).toBe('completed')

    const detail = sessionManager.getSessionDetail(active.sessionId!)
    expect(detail?.answers).toHaveLength(1)
    expect(detail?.answers?.[0].questionText).toBe(
      'How do you keep a streaming React UI responsive?'
    )
    expect(detail?.contextMetadata?.companyName).toBe('Orbit')

    db.close()
  })

  it('Workflow D — injects prerecorded transcript fixture and generates from latest or selected segment', async () => {
    const db = new CueDatabase(':memory:')
    const settingsService = new SettingsService(db)
    const credentialStore = new CredentialStore(tempDir, createSafeStorage())
    credentialStore.setProviderApiKey('openai', 'sk-workflow-d-test-key')
    const contextService = new ContextService(db)
    const eventBus = new TranscriptEventBus()
    const transcriptEvents: TranscriptEvent[] = []

    const transcriptionManager = new TranscriptionManager(
      db,
      settingsService,
      credentialStore,
      eventBus,
      { onTranscriptEvent: (e) => transcriptEvents.push(e) }
    )
    const sessionManager = new SessionManager(db, settingsService, eventBus)
    sessionManager.setTranscriptionHooks(transcriptionManager)
    sessionManager.setContextService(contextService)

    const seenPrompts: string[] = []
    const mockFactory: OpenAiClientFactory = () => ({
      responses: {
        create: async (params) => {
          seenPrompts.push(params.input)
          return yieldDeltas(['Answer grounded in transcript.'])
        }
      },
      models: {
        retrieve: async (model) => ({ id: model })
      }
    })

    const aiService = new AnswerGenerationService({
      db,
      settingsService,
      credentialStore,
      contextService,
      getTranscriptEntries: (sessionId) =>
        transcriptionManager.getSessionTranscriptEntries(sessionId),
      openAiClientFactory: mockFactory
    })

    const active = await sessionManager.start({
      title: 'Fixture Interview',
      enableMicrophone: false,
      enableSystemAudio: false,
      consentConfirmed: true,
      manualOnly: true
    })

    const injected = transcriptionManager.injectFixture(active.sessionId!, 'fullstack-technical')
    expect(injected.length).toBeGreaterThanOrEqual(3)
    expect(transcriptEvents.filter((e) => e.type === 'final')).toHaveLength(injected.length)

    // Generate from latest interviewer utterance
    const latestAnswer = await aiService.generateAnswer({
      sessionId: active.sessionId,
      questionSource: 'latest_interviewer'
    })
    expect(latestAnswer.sourceTranscriptEntryId).toBe(injected[injected.length - 1].id)
    expect(seenPrompts[0]).toContain('[Interviewer]:')
    expect(seenPrompts[0]).toContain('IPC security')

    // Generate from a manually selected earlier segment
    const selectedAnswer = await aiService.generateAnswer({
      sessionId: active.sessionId,
      questionSource: 'selected_transcript',
      selectedTranscriptEntryId: injected[2].id
    })
    expect(selectedAnswer.sourceTranscriptEntryId).toBe(injected[2].id)
    expect(selectedAnswer.questionText).toBe(injected[2].text)

    db.close()
  })

  it('Workflow E — reflects live context additions and edits immediately without restarting session', async () => {
    const db = new CueDatabase(':memory:')
    const settingsService = new SettingsService(db)
    const credentialStore = new CredentialStore(tempDir, createSafeStorage())
    credentialStore.setProviderApiKey('openai', 'sk-workflow-e-test-key')
    const contextService = new ContextService(db)
    const eventBus = new TranscriptEventBus()
    const sessionManager = new SessionManager(db, settingsService, eventBus)
    sessionManager.setContextService(contextService)

    const seenPrompts: string[] = []
    const mockFactory: OpenAiClientFactory = () => ({
      responses: {
        create: async (params) => {
          seenPrompts.push(params.input)
          return yieldDeltas(['Updated response.'])
        }
      },
      models: {
        retrieve: async (model) => ({ id: model })
      }
    })

    const aiService = new AnswerGenerationService({
      db,
      settingsService,
      credentialStore,
      contextService,
      openAiClientFactory: mockFactory
    })

    const active = await sessionManager.start({
      title: 'Live Context Interview',
      enableMicrophone: false,
      enableSystemAudio: false,
      consentConfirmed: true,
      manualOnly: true
    })

    const liveNote = contextService.createItem({
      category: 'live',
      kind: 'live_detail',
      sessionId: active.sessionId,
      title: 'Traffic Scale',
      content: 'Peak traffic is 10k RPS.',
      source: 'manual'
    })

    await aiService.generateAnswer({
      sessionId: active.sessionId,
      questionSource: 'manual_question',
      manualQuestion: 'How would you cache hot reads?'
    })
    expect(seenPrompts[0]).toContain('Peak traffic is 10k RPS.')

    // Edit live context mid-session without restarting
    contextService.updateItem({
      id: liveNote.id,
      content: 'Correction: Peak traffic is 120k RPS across two regions.'
    })

    await aiService.generateAnswer({
      sessionId: active.sessionId,
      questionSource: 'manual_question',
      manualQuestion: 'How would you handle multi-region cache invalidation?'
    })
    expect(seenPrompts[1]).toContain('120k RPS across two regions.')
    expect(seenPrompts[1]).not.toContain('Peak traffic is 10k RPS.')

    db.close()
  })

  it('Workflow F — stays stable with neither API key configured and never falls back to mock AI', async () => {
    const db = new CueDatabase(':memory:')
    const settingsService = new SettingsService(db)
    const credentialStore = new CredentialStore(tempDir, createSafeStorage())
    const contextService = new ContextService(db)
    const eventBus = new TranscriptEventBus()
    const transcriptionManager = new TranscriptionManager(
      db,
      settingsService,
      credentialStore,
      eventBus
    )
    const sessionManager = new SessionManager(db, settingsService, eventBus)
    sessionManager.setTranscriptionHooks(transcriptionManager)
    sessionManager.setContextService(contextService)

    expect(credentialStore.getProviderStatus('deepgram').hasApiKey).toBe(false)
    expect(credentialStore.getProviderStatus('openai').hasApiKey).toBe(false)

    // Live audio session fails cleanly with actionable Deepgram message
    await expect(
      sessionManager.start({
        title: 'Live Attempt Without Key',
        enableMicrophone: true,
        enableSystemAudio: false,
        consentConfirmed: true
      })
    ).rejects.toThrow(/Deepgram API key is missing/i)

    // Manual text-only session still starts cleanly without any API keys
    const manualSession = await sessionManager.start({
      title: 'Manual Session Without Keys',
      enableMicrophone: false,
      enableSystemAudio: false,
      consentConfirmed: true,
      manualOnly: true
    })
    expect(manualSession.status).toBe('active')
    expect(manualSession.mode).toBe('manual')

    // AI generation fails explicitly with missing_api_key (no silent mock fallback)
    const aiService = new AnswerGenerationService({
      db,
      settingsService,
      credentialStore,
      contextService
    })
    await expect(
      aiService.generateAnswer({
        sessionId: manualSession.sessionId,
        questionSource: 'manual_question',
        manualQuestion: 'Tell me about yourself.'
      })
    ).rejects.toMatchObject({
      normalized: { code: 'missing_api_key' }
    })

    expect(db.listGeneratedAnswers(manualSession.sessionId)).toHaveLength(0)

    db.close()
  })
})
