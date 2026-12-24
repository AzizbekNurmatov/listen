export const IPC_CHANNELS = {
  APP_GET_INFO: 'app:get-info',

  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',

  CREDENTIALS_GET_STATUS: 'credentials:get-status',
  CREDENTIALS_SET_API_KEY: 'credentials:set-api-key',
  CREDENTIALS_DELETE_API_KEY: 'credentials:delete-api-key',
  CREDENTIALS_TEST_CONNECTION: 'credentials:test-connection',

  CREDENTIALS_GET_OPENAI_STATUS: 'credentials:get-openai-status',
  CREDENTIALS_SET_OPENAI_KEY: 'credentials:set-openai-key',
  CREDENTIALS_DELETE_OPENAI_KEY: 'credentials:delete-openai-key',
  CREDENTIALS_TEST_OPENAI_CONNECTION: 'credentials:test-openai-connection',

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
  TRANSCRIPTION_LIST_FIXTURES: 'transcription:list-fixtures',
  TRANSCRIPTION_INJECT_FIXTURE: 'transcription:inject-fixture',

  CONTEXT_LIST_PERSISTENT: 'context:list-persistent',
  CONTEXT_GET_SESSION: 'context:get-session',
  CONTEXT_CREATE_ITEM: 'context:create-item',
  CONTEXT_UPDATE_ITEM: 'context:update-item',
  CONTEXT_DELETE_ITEM: 'context:delete-item',
  CONTEXT_UPSERT_SESSION_META: 'context:upsert-session-meta',
  CONTEXT_PICK_AND_PARSE_DOCUMENT: 'context:pick-and-parse-document',
  CONTEXT_PARSE_DOCUMENT_BUFFER: 'context:parse-document-buffer',

  AI_GENERATE_ANSWER: 'ai:generate-answer',
  AI_CANCEL_GENERATION: 'ai:cancel-generation',
  AI_REGENERATE_ANSWER: 'ai:regenerate-answer',
  AI_LIST_ANSWERS: 'ai:list-answers',

  // Main -> Renderer push events
  EVENT_SESSION_STATE: 'event:session-state',
  EVENT_TRANSCRIPT: 'event:transcript',
  EVENT_TRANSCRIPTION_STATUS: 'event:transcription-status',
  EVENT_SETTINGS_UPDATED: 'event:settings-updated',
  EVENT_SESSIONS_LIST_UPDATED: 'event:sessions-list-updated',
  EVENT_CAPTURE_COMMAND: 'event:capture-command',
  EVENT_CONTEXT_UPDATED: 'event:context-updated',
  EVENT_AI_STREAM: 'event:ai-stream'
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
