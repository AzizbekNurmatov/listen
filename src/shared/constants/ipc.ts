export const IPC_CHANNELS = {
  APP_GET_INFO: 'app:get-info',

  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',

  CREDENTIALS_GET_STATUS: 'credentials:get-status',
  CREDENTIALS_SET_API_KEY: 'credentials:set-api-key',
  CREDENTIALS_DELETE_API_KEY: 'credentials:delete-api-key',
  CREDENTIALS_TEST_CONNECTION: 'credentials:test-connection',

  SESSIONS_GET_ACTIVE: 'sessions:get-active',
  SESSIONS_START: 'sessions:start',
  SESSIONS_PAUSE: 'sessions:pause',
  SESSIONS_RESUME: 'sessions:resume',
  SESSIONS_END: 'sessions:end',
  SESSIONS_RENAME: 'sessions:rename',
  SESSIONS_LIST: 'sessions:list',
  SESSIONS_GET_DETAIL: 'sessions:get-detail',
  SESSIONS_DELETE: 'sessions:delete',

  AUDIO_LIST_SYSTEM_SOURCES: 'audio:list-system-sources',
  AUDIO_SELECT_SYSTEM_SOURCE: 'audio:select-system-source',
  AUDIO_CHUNK: 'audio:chunk',
  AUDIO_SOURCE_ERROR: 'audio:source-error',

  TRANSCRIPTION_GET_STATUS: 'transcription:get-status',

  // Main -> Renderer push events
  EVENT_SESSION_STATE: 'event:session-state',
  EVENT_TRANSCRIPT: 'event:transcript',
  EVENT_TRANSCRIPTION_STATUS: 'event:transcription-status',
  EVENT_SETTINGS_UPDATED: 'event:settings-updated',
  EVENT_SESSIONS_LIST_UPDATED: 'event:sessions-list-updated',
  EVENT_CAPTURE_COMMAND: 'event:capture-command'
} as const

export type CaptureCommand =
  | {
      action: 'start'
      sessionId: string
      enableMicrophone: boolean
      enableSystemAudio: boolean
      selectedMicrophoneId: string | null
      selectedSystemSourceId: string | null
    }
  | { action: 'stop'; sessionId: string | null; reason: 'pause' | 'end' | 'error' }
