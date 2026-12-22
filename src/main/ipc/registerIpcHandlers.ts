import { ipcMain, type BrowserWindow } from 'electron'
import { APP_NAME, APP_VERSION } from '@shared/constants/app'
import { IPC_CHANNELS } from '@shared/constants/ipc'
import {
  audioChunkSchema,
  audioSourceErrorSchema,
  renameSessionSchema,
  sessionIdSchema,
  setApiKeySchema,
  settingsUpdateSchema,
  startSessionSchema
} from '@shared/validation/ipcSchemas'
import type { AppRuntimeInfo, ConnectionTestResult } from '@shared/types/settings'
import type { AudioSource, SourceTranscriptionStatus } from '@shared/types/transcript'
import type { CredentialStore } from '../services/settings/credentialStore'
import type { SettingsService } from '../services/settings/settingsService'
import type { SessionManager } from '../services/sessions/sessionManager'

export interface IpcDependencies {
  getMainWindow: () => BrowserWindow | null
  settingsService: SettingsService
  credentialStore: CredentialStore
  sessionManager: SessionManager
  sqliteAvailable: boolean
  onSystemSourceChanged?: (sourceId: string | null) => void
  onAudioChunk?: (sessionId: string, source: AudioSource, pcm: Uint8Array | ArrayBuffer) => void
  onAudioSourceError?: (
    sessionId: string | null,
    source: AudioSource,
    error: string,
    code: string
  ) => void
  testDeepgramConnection?: (apiKey: string) => Promise<ConnectionTestResult>
  getTranscriptionStatuses?: () => SourceTranscriptionStatus[]
}

export function registerIpcHandlers(deps: IpcDependencies): void {
  const { settingsService, credentialStore, sessionManager } = deps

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
