import { dialog, ipcMain, type BrowserWindow } from 'electron'
import { APP_NAME, APP_VERSION } from '@shared/constants/app'
import { IPC_CHANNELS } from '@shared/constants/ipc'
import {
  audioChunkSchema,
  audioSourceErrorSchema,
  cancelGenerationSchema,
  createContextItemSchema,
  deleteContextItemSchema,
  generateAnswerSchema,
  injectFixtureSchema,
  listAnswersSchema,
  parseDocumentBufferSchema,
  regenerateAnswerSchema,
  renameSessionSchema,
  sessionIdSchema,
  setApiKeySchema,
  settingsUpdateSchema,
  startSessionSchema,
  updateContextItemSchema,
  upsertSessionMetadataSchema
} from '@shared/validation/ipcSchemas'
import type { AiConnectionTestResult } from '@shared/types/ai'
import type {
  ParseDocumentBufferResponse,
  PickAndParseDocumentResponse
} from '@shared/types/context'
import type { AppRuntimeInfo, AppearanceMode, ConnectionTestResult } from '@shared/types/settings'
import type {
  AudioSource,
  SourceTranscriptionStatus,
  TranscriptEntry,
  TranscriptFixtureSummary
} from '@shared/types/transcript'
import type { AnswerGenerationService } from '../services/ai/answerGenerationService'
import { AiProviderError } from '../services/ai/aiProvider'
import { MockAiProvider } from '../services/ai/mockAiProvider'
import { OpenAiAnswerProvider } from '../services/ai/openAiProvider'
import type { ContextService } from '../services/context/contextService'
import {
  DocumentParseError,
  parseDocumentBuffer,
  parseDocumentFile
} from '../services/context/documentParser'
import type { CredentialStore } from '../services/settings/credentialStore'
import type { SettingsService } from '../services/settings/settingsService'
import type { SessionManager } from '../services/sessions/sessionManager'

export interface IpcDependencies {
  getMainWindow: () => BrowserWindow | null
  settingsService: SettingsService
  credentialStore: CredentialStore
  sessionManager: SessionManager
  contextService: ContextService
  answerGenerationService: AnswerGenerationService
  sqliteAvailable: boolean
  onAppearanceChanged?: (appearance: AppearanceMode) => void
  onSystemSourceChanged?: (sourceId: string | null) => void
  onAudioChunk?: (sessionId: string, source: AudioSource, pcm: Uint8Array | ArrayBuffer) => void
  onAudioSourceError?: (
    sessionId: string | null,
    source: AudioSource,
    error: string,
    code: string
  ) => void
  testDeepgramConnection?: (apiKey: string) => Promise<ConnectionTestResult>
  testOpenAiConnection?: (apiKey: string, model: string) => Promise<AiConnectionTestResult>
  getTranscriptionStatuses?: () => SourceTranscriptionStatus[]
  listTranscriptFixtures?: () => TranscriptFixtureSummary[]
  injectTranscriptFixture?: (sessionId: string, fixtureId: string) => TranscriptEntry[]
}

export function registerIpcHandlers(deps: IpcDependencies): void {
  const { settingsService, credentialStore, sessionManager, contextService, answerGenerationService } =
    deps

  ipcMain.handle(
    IPC_CHANNELS.APP_GET_INFO,
    (): AppRuntimeInfo => ({
      name: APP_NAME,
      version: APP_VERSION,
      platform: process.platform,
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      sqliteAvailable: deps.sqliteAvailable,
      databasePath: settingsService.getDatabasePath()
    })
  )

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => settingsService.getSettings())

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, (_event, rawPartial: unknown) => {
    const parsed = settingsUpdateSchema.parse(rawPartial)
    const updated = settingsService.updateSettings(parsed)
    if (parsed.selectedSystemSourceId !== undefined) {
      deps.onSystemSourceChanged?.(updated.selectedSystemSourceId)
    }
    if (parsed.appearance !== undefined) {
      deps.onAppearanceChanged?.(updated.appearance)
    }
    const win = deps.getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.EVENT_SETTINGS_UPDATED, updated)
    }
    return updated
  })

  ipcMain.handle(IPC_CHANNELS.CREDENTIALS_GET_STATUS, () => credentialStore.getStatus())

  ipcMain.handle(IPC_CHANNELS.CREDENTIALS_SET_API_KEY, (_event, rawInput: unknown) => {
    const { apiKey } = setApiKeySchema.parse(rawInput)
    return credentialStore.setApiKey(apiKey)
  })

  ipcMain.handle(IPC_CHANNELS.CREDENTIALS_DELETE_API_KEY, () => credentialStore.deleteApiKey())

  ipcMain.handle(
    IPC_CHANNELS.CREDENTIALS_TEST_CONNECTION,
    async (): Promise<ConnectionTestResult> => {
      const apiKey = credentialStore.getApiKey()
      if (!apiKey) {
        return {
          ok: false,
          latencyMs: null,
          message: 'No Deepgram API key is saved. Add your API key in Settings first.',
          code: 'missing_key'
        }
      }
      if (!deps.testDeepgramConnection) {
        return {
          ok: false,
          latencyMs: null,
          message: 'Deepgram connection tester is not configured yet.',
          code: 'unknown'
        }
      }
      return deps.testDeepgramConnection(apiKey)
    }
  )

  ipcMain.handle(IPC_CHANNELS.CREDENTIALS_GET_OPENAI_STATUS, () =>
    credentialStore.getProviderStatus('openai')
  )

  ipcMain.handle(IPC_CHANNELS.CREDENTIALS_SET_OPENAI_KEY, (_event, rawInput: unknown) => {
    const { apiKey } = setApiKeySchema.parse(rawInput)
    return credentialStore.setProviderApiKey('openai', apiKey)
  })

  ipcMain.handle(IPC_CHANNELS.CREDENTIALS_DELETE_OPENAI_KEY, () =>
    credentialStore.deleteProviderApiKey('openai')
  )

  ipcMain.handle(
    IPC_CHANNELS.CREDENTIALS_TEST_OPENAI_CONNECTION,
    async (): Promise<AiConnectionTestResult> => {
      const settings = settingsService.getSettings()
      if (settings.mockAiMode) {
        return new MockAiProvider().testConnection(settings.openaiModel)
      }
      const apiKey = credentialStore.getProviderApiKey('openai')
      if (!apiKey) {
        return {
          ok: false,
          provider: 'openai',
          model: settings.openaiModel,
          latencyMs: null,
          message: 'No OpenAI API key is saved. Add your API key in Settings first.',
          code: 'missing_key'
        }
      }
      if (deps.testOpenAiConnection) {
        return deps.testOpenAiConnection(apiKey, settings.openaiModel)
      }
      return new OpenAiAnswerProvider(apiKey).testConnection(settings.openaiModel)
    }
  )

  ipcMain.handle(IPC_CHANNELS.SESSIONS_GET_ACTIVE, () => sessionManager.getActiveState())

  ipcMain.handle(IPC_CHANNELS.SESSIONS_START, (_event, rawInput: unknown) => {
    const parsed = startSessionSchema.parse(rawInput)
    return sessionManager.start(parsed)
  })

  ipcMain.handle(IPC_CHANNELS.SESSIONS_PAUSE, () => sessionManager.pause())

  ipcMain.handle(IPC_CHANNELS.SESSIONS_RESUME, () => sessionManager.resume())

  ipcMain.handle(IPC_CHANNELS.SESSIONS_END, () => sessionManager.end())

  ipcMain.handle(IPC_CHANNELS.SESSIONS_RENAME, (_event, rawInput: unknown) => {
    const { sessionId, title } = renameSessionSchema.parse(rawInput)
    return sessionManager.renameSession(sessionId, title)
  })

  ipcMain.handle(IPC_CHANNELS.SESSIONS_LIST, () => sessionManager.listSessions())

  ipcMain.handle(IPC_CHANNELS.SESSIONS_GET_DETAIL, (_event, rawInput: unknown) => {
    const { sessionId } = sessionIdSchema.parse(rawInput)
    return sessionManager.getSessionDetail(sessionId)
  })

  ipcMain.handle(IPC_CHANNELS.SESSIONS_DELETE, (_event, rawInput: unknown) => {
    const { sessionId } = sessionIdSchema.parse(rawInput)
    return sessionManager.deleteSession(sessionId)
  })

  ipcMain.handle(IPC_CHANNELS.TRANSCRIPTION_GET_STATUS, () => {
    return deps.getTranscriptionStatuses ? deps.getTranscriptionStatuses() : []
  })

  ipcMain.handle(IPC_CHANNELS.TRANSCRIPTION_LIST_FIXTURES, () => {
    return deps.listTranscriptFixtures ? deps.listTranscriptFixtures() : []
  })

  ipcMain.handle(IPC_CHANNELS.TRANSCRIPTION_INJECT_FIXTURE, (_event, rawInput: unknown) => {
    const parsed = injectFixtureSchema.parse(rawInput)
    if (!deps.injectTranscriptFixture) {
      throw new Error('Transcript fixture injection is not available.')
    }
    return deps.injectTranscriptFixture(parsed.sessionId, parsed.fixtureId)
  })

  ipcMain.handle(IPC_CHANNELS.CONTEXT_LIST_PERSISTENT, () => contextService.listPersistentItems())

  ipcMain.handle(IPC_CHANNELS.CONTEXT_GET_SESSION, (_event, rawInput: unknown) => {
    const { sessionId } = sessionIdSchema.parse(rawInput)
    return contextService.getSessionContext(sessionId)
  })

  ipcMain.handle(IPC_CHANNELS.CONTEXT_CREATE_ITEM, (_event, rawInput: unknown) => {
    const parsed = createContextItemSchema.parse(rawInput)
    return contextService.createItem(parsed)
  })

  ipcMain.handle(IPC_CHANNELS.CONTEXT_UPDATE_ITEM, (_event, rawInput: unknown) => {
    const parsed = updateContextItemSchema.parse(rawInput)
    return contextService.updateItem(parsed)
  })

  ipcMain.handle(IPC_CHANNELS.CONTEXT_DELETE_ITEM, (_event, rawInput: unknown) => {
    const { id } = deleteContextItemSchema.parse(rawInput)
    return contextService.deleteItem(id)
  })

  ipcMain.handle(IPC_CHANNELS.CONTEXT_UPSERT_SESSION_META, (_event, rawInput: unknown) => {
    const parsed = upsertSessionMetadataSchema.parse(rawInput)
    return contextService.upsertSessionMetadata(parsed)
  })

  ipcMain.handle(
    IPC_CHANNELS.CONTEXT_PICK_AND_PARSE_DOCUMENT,
    async (): Promise<PickAndParseDocumentResponse> => {
      const win = deps.getMainWindow()
      const dialogOptions: Electron.OpenDialogOptions = {
        title: 'Select document',
        properties: ['openFile'],
        filters: [
          { name: 'Supported Documents (PDF, DOCX, TXT)', extensions: ['pdf', 'docx', 'txt'] }
        ]
      }
      const selection = win
        ? await dialog.showOpenDialog(win, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions)

      if (selection.canceled || selection.filePaths.length === 0) {
        return { cancelled: true }
      }

      try {
        const result = await parseDocumentFile(selection.filePaths[0])
        return { cancelled: false, ok: true, result }
      } catch (error) {
        if (error instanceof DocumentParseError) {
          return { cancelled: false, ok: false, error: error.message, errorCode: error.code }
        }
        return {
          cancelled: false,
          ok: false,
          error: error instanceof Error ? error.message : 'Unable to parse the selected document.',
          errorCode: 'PARSE_FAILED'
        }
      }
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.CONTEXT_PARSE_DOCUMENT_BUFFER,
    async (_event, rawInput: unknown): Promise<ParseDocumentBufferResponse> => {
      const parsed = parseDocumentBufferSchema.parse(rawInput)
      try {
        const result = await parseDocumentBuffer({
          fileName: parsed.fileName,
          mimeType: parsed.mimeType,
          buffer: parsed.data
        })
        return { ok: true, result }
      } catch (error) {
        if (error instanceof DocumentParseError) {
          return { ok: false, error: error.message, errorCode: error.code }
        }
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Unable to parse the uploaded document.',
          errorCode: 'PARSE_FAILED'
        }
      }
    }
  )

  ipcMain.handle(IPC_CHANNELS.AI_GENERATE_ANSWER, async (_event, rawInput: unknown) => {
    const parsed = generateAnswerSchema.parse(rawInput)
    try {
      const answer = await answerGenerationService.generateAnswer(parsed)
      return { ok: true as const, answer }
    } catch (error) {
      if (error instanceof AiProviderError) {
        return { ok: false as const, error: error.normalized }
      }
      return {
        ok: false as const,
        error: {
          code: 'unknown' as const,
          message: error instanceof Error ? error.message : 'Failed to generate answer.',
          retryable: false
        }
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.AI_REGENERATE_ANSWER, async (_event, rawInput: unknown) => {
    const parsed = regenerateAnswerSchema.parse(rawInput)
    try {
      const answer = await answerGenerationService.regenerateAnswer(parsed)
      return { ok: true as const, answer }
    } catch (error) {
      if (error instanceof AiProviderError) {
        return { ok: false as const, error: error.normalized }
      }
      return {
        ok: false as const,
        error: {
          code: 'unknown' as const,
          message: error instanceof Error ? error.message : 'Failed to regenerate answer.',
          retryable: false
        }
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.AI_CANCEL_GENERATION, (_event, rawInput: unknown) => {
    const parsed = cancelGenerationSchema.parse(rawInput ?? {})
    return answerGenerationService.cancelGeneration(parsed.answerId)
  })

  ipcMain.handle(IPC_CHANNELS.AI_LIST_ANSWERS, (_event, rawInput: unknown) => {
    const parsed = listAnswersSchema.parse(rawInput)
    return answerGenerationService.listAnswers(parsed.sessionId)
  })

  ipcMain.on(IPC_CHANNELS.AUDIO_CHUNK, (_event, rawPayload: unknown) => {
    const parsed = audioChunkSchema.safeParse(rawPayload)
    if (!parsed.success) return
    deps.onAudioChunk?.(parsed.data.sessionId, parsed.data.source, parsed.data.pcm)
  })

  ipcMain.on(IPC_CHANNELS.AUDIO_SOURCE_ERROR, (_event, rawPayload: unknown) => {
    const parsed = audioSourceErrorSchema.safeParse(rawPayload)
    if (!parsed.success) return
    deps.onAudioSourceError?.(
      parsed.data.sessionId,
      parsed.data.source,
      parsed.data.error,
      parsed.data.code
    )
  })
}
