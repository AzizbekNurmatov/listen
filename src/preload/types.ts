import type { CaptureCommand } from '../shared/constants/ipc'
import type {
  AiConnectionTestResult,
  AiNormalizedError,
  AiStreamEvent,
  GenerateAnswerRequest,
  GeneratedAnswerRecord,
  RegenerateAnswerRequest
} from '../shared/types/ai'
import type { AudioChunkPayload } from '../shared/types/audio'
import type {
  ContextItem,
  ContextUpdatedEvent,
  CreateContextItemInput,
  ParseDocumentBufferResponse,
  PickAndParseDocumentResponse,
  SessionContextBundle,
  SessionContextMetadata,
  UpdateContextItemInput,
  UpsertSessionMetadataInput
} from '../shared/types/context'
import type {
  ActiveSessionState,
  SessionDetailResponse,
  SessionRecord,
  StartSessionRequest
} from '../shared/types/session'
import type {
  AppRuntimeInfo,
  AppSettings,
  ConnectionTestResult,
  CredentialStatus,
  SystemAudioSource
} from '../shared/types/settings'
import type {
  AudioSource,
  SourceTranscriptionStatus,
  TranscriptEntry,
  TranscriptEvent,
  TranscriptFixtureSummary
} from '../shared/types/transcript'

export type Unsubscribe = () => void

export interface CueBridge {
  getAppInfo: () => Promise<AppRuntimeInfo>

  settings: {
    get: () => Promise<AppSettings>
    update: (partial: Partial<AppSettings>) => Promise<AppSettings>
  }

  credentials: {
    getStatus: () => Promise<CredentialStatus>
    setApiKey: (apiKey: string) => Promise<CredentialStatus>
    deleteApiKey: () => Promise<CredentialStatus>
    testConnection: () => Promise<ConnectionTestResult>
    getOpenAiStatus: () => Promise<CredentialStatus>
    setOpenAiApiKey: (apiKey: string) => Promise<CredentialStatus>
    deleteOpenAiApiKey: () => Promise<CredentialStatus>
    testOpenAiConnection: () => Promise<AiConnectionTestResult>
  }

  sessions: {
    getActive: () => Promise<ActiveSessionState>
    start: (request: StartSessionRequest) => Promise<ActiveSessionState>
    pause: () => Promise<ActiveSessionState>
    resume: () => Promise<ActiveSessionState>
    end: () => Promise<ActiveSessionState>
    rename: (sessionId: string, title: string) => Promise<SessionRecord | null>
    list: () => Promise<SessionRecord[]>
    getDetail: (sessionId: string) => Promise<SessionDetailResponse | null>
    delete: (sessionId: string) => Promise<boolean>
  }

  audio: {
    listSystemSources: () => Promise<SystemAudioSource[]>
    selectSystemSource: (sourceId: string | null) => Promise<boolean>
    sendChunk: (payload: AudioChunkPayload) => void
    reportSourceError: (payload: {
      sessionId: string | null
      source: AudioSource
      error: string
      code: string
    }) => void
  }

  transcription: {
    getStatus: () => Promise<SourceTranscriptionStatus[]>
    listFixtures: () => Promise<TranscriptFixtureSummary[]>
    injectFixture: (sessionId: string, fixtureId: string) => Promise<TranscriptEntry[]>
  }

  context: {
    listPersistent: () => Promise<ContextItem[]>
    getSession: (sessionId: string) => Promise<SessionContextBundle>
    createItem: (input: CreateContextItemInput) => Promise<ContextItem>
    updateItem: (input: UpdateContextItemInput) => Promise<ContextItem | null>
    deleteItem: (id: string) => Promise<boolean>
    upsertSessionMetadata: (input: UpsertSessionMetadataInput) => Promise<SessionContextMetadata>
    pickAndParseDocument: () => Promise<PickAndParseDocumentResponse>
    parseDocumentBuffer: (input: {
      fileName: string
      mimeType?: string
      data: Uint8Array | ArrayBuffer
    }) => Promise<ParseDocumentBufferResponse>
  }

  ai: {
    generate: (
      request: GenerateAnswerRequest
    ) => Promise<
      | { ok: true; answer: GeneratedAnswerRecord }
      | { ok: false; error: AiNormalizedError }
    >
    regenerate: (
      request: RegenerateAnswerRequest
    ) => Promise<
      | { ok: true; answer: GeneratedAnswerRecord }
      | { ok: false; error: AiNormalizedError }
    >
    cancel: (answerId?: string) => Promise<boolean>
    listAnswers: (sessionId: string | null) => Promise<GeneratedAnswerRecord[]>
  }

  events: {
    onSessionState: (listener: (state: ActiveSessionState) => void) => Unsubscribe
    onSessionsListUpdated: (listener: (sessions: SessionRecord[]) => void) => Unsubscribe
    onSettingsUpdated: (listener: (settings: AppSettings) => void) => Unsubscribe
    onTranscript: (listener: (event: TranscriptEvent) => void) => Unsubscribe
    onTranscriptionStatus: (listener: (statuses: SourceTranscriptionStatus[]) => void) => Unsubscribe
    onCaptureCommand: (listener: (command: CaptureCommand) => void) => Unsubscribe
    onContextUpdated: (listener: (event: ContextUpdatedEvent) => void) => Unsubscribe
    onAiStream: (listener: (event: AiStreamEvent) => void) => Unsubscribe
  }
}

declare global {
  interface Window {
    cue: CueBridge
  }
}
