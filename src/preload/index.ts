import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC_CHANNELS } from '@shared/constants/ipc'
import type { AudioChunkPayload } from '@shared/types/audio'
import type {
  ActiveSessionState,
  SessionDetailResponse,
  SessionRecord,
  StartSessionRequest
} from '@shared/types/session'
import type {
  AppRuntimeInfo,
  AppSettings,
  ConnectionTestResult,
  CredentialStatus,
  SystemAudioSource
} from '@shared/types/settings'
import type { AudioSource, SourceTranscriptionStatus } from '@shared/types/transcript'
import type { CueBridge, Unsubscribe } from './types'

function subscribe<T>(channel: string, listener: (payload: T) => void): Unsubscribe {
  const wrapped = (_event: IpcRendererEvent, payload: T) => {
    listener(payload)
  }
  ipcRenderer.on(channel, wrapped)
  return () => {
    ipcRenderer.removeListener(channel, wrapped)
  }
}

const bridge: CueBridge = {
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_INFO) as Promise<AppRuntimeInfo>,

  settings: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET) as Promise<AppSettings>,
    update: (partial: Partial<AppSettings>) =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, partial) as Promise<AppSettings>
  },

  credentials: {
    getStatus: () =>
      ipcRenderer.invoke(IPC_CHANNELS.CREDENTIALS_GET_STATUS) as Promise<CredentialStatus>,
    setApiKey: (apiKey: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.CREDENTIALS_SET_API_KEY, {
        apiKey
      }) as Promise<CredentialStatus>,
    deleteApiKey: () =>
      ipcRenderer.invoke(IPC_CHANNELS.CREDENTIALS_DELETE_API_KEY) as Promise<CredentialStatus>,
    testConnection: () =>
      ipcRenderer.invoke(IPC_CHANNELS.CREDENTIALS_TEST_CONNECTION) as Promise<ConnectionTestResult>
  },

  sessions: {
    getActive: () =>
      ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_GET_ACTIVE) as Promise<ActiveSessionState>,
    start: (request: StartSessionRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_START, request) as Promise<ActiveSessionState>,
    pause: () => ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_PAUSE) as Promise<ActiveSessionState>,
    resume: () => ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_RESUME) as Promise<ActiveSessionState>,
    end: () => ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_END) as Promise<ActiveSessionState>,
    rename: (sessionId: string, title: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_RENAME, {
        sessionId,
        title
      }) as Promise<SessionRecord | null>,
    list: () => ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_LIST) as Promise<SessionRecord[]>,
    getDetail: (sessionId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_GET_DETAIL, {
        sessionId
      }) as Promise<SessionDetailResponse | null>,
    delete: (sessionId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SESSIONS_DELETE, { sessionId }) as Promise<boolean>
  },

  audio: {
    listSystemSources: () =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_LIST_SYSTEM_SOURCES) as Promise<SystemAudioSource[]>,
    selectSystemSource: (sourceId: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIO_SELECT_SYSTEM_SOURCE, {
        sourceId
      }) as Promise<boolean>,
    sendChunk: (payload: AudioChunkPayload) => {
      ipcRenderer.send(IPC_CHANNELS.AUDIO_CHUNK, payload)
    },
    reportSourceError: (payload: {
      sessionId: string | null
      source: AudioSource
      error: string
      code: string
    }) => {
      ipcRenderer.send(IPC_CHANNELS.AUDIO_SOURCE_ERROR, payload)
    }
  },

  transcription: {
    getStatus: () =>
      ipcRenderer.invoke(IPC_CHANNELS.TRANSCRIPTION_GET_STATUS) as Promise<
        SourceTranscriptionStatus[]
      >
  },

  events: {
    onSessionState: (listener) => subscribe(IPC_CHANNELS.EVENT_SESSION_STATE, listener),
    onSessionsListUpdated: (listener) =>
      subscribe(IPC_CHANNELS.EVENT_SESSIONS_LIST_UPDATED, listener),
    onSettingsUpdated: (listener) => subscribe(IPC_CHANNELS.EVENT_SETTINGS_UPDATED, listener),
    onTranscript: (listener) => subscribe(IPC_CHANNELS.EVENT_TRANSCRIPT, listener),
    onTranscriptionStatus: (listener) =>
      subscribe(IPC_CHANNELS.EVENT_TRANSCRIPTION_STATUS, listener),
    onCaptureCommand: (listener) => subscribe(IPC_CHANNELS.EVENT_CAPTURE_COMMAND, listener)
  }
}

contextBridge.exposeInMainWorld('cue', bridge)
