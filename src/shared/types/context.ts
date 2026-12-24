export type AnswerLengthPreset = 'short' | 'standard' | 'detailed'

export type ContextCategory = 'persistent' | 'session' | 'live'

export type PersistentContextKind =
  | 'resume'
  | 'background'
  | 'personal_instructions'
  | 'answering_preferences'
  | 'supporting_document'

export type SessionContextKind =
  | 'job_description'
  | 'preparation_notes'
  | 'session_instructions'
  | 'supporting_document'

export type LiveContextKind =
  | 'live_detail'
  | 'live_clarification'
  | 'live_requirement'
  | 'live_correction'
  | 'live_instruction'

export type ContextItemKind =
  | PersistentContextKind
  | SessionContextKind
  | LiveContextKind

export type ContextSource = 'manual' | 'document_upload' | 'paste'

export type AllowedDocumentExtension = '.pdf' | '.docx' | '.txt'

export interface DocumentMetadata {
  fileName: string
  fileExtension: AllowedDocumentExtension
  mimeType: string
  fileSizeBytes: number
  charCount: number
  pageCount?: number
  warnings?: string[]
  parsedAt: string
}

export interface ContextItem {
  id: string
  category: ContextCategory
  kind: ContextItemKind
  sessionId: string | null
  title: string
  content: string
  source: ContextSource
  enabled: boolean
  documentMeta: DocumentMetadata | null
  createdAt: string
  updatedAt: string
}

export interface SessionContextMetadata {
  sessionId: string
  companyName: string
  positionTitle: string
  interviewType: string
  answerLengthOverride: AnswerLengthPreset | null
  updatedAt: string
}

export interface SessionContextBundle {
  sessionId: string
  metadata: SessionContextMetadata
  sessionItems: ContextItem[]
  liveItems: ContextItem[]
}

export interface PreSessionSupportingDocument {
  id: string
  title: string
  content: string
  source: ContextSource
  documentMeta: DocumentMetadata | null
}

export interface PreSessionContextDraft {
  companyName: string
  positionTitle: string
  interviewType: string
  jobDescription: string
  preparationNotes: string
  sessionInstructions: string
  answerLengthOverride: AnswerLengthPreset | null
  supportingDocuments: PreSessionSupportingDocument[]
}

export interface CreateContextItemInput {
  category: ContextCategory
  kind: ContextItemKind
  sessionId?: string | null
  title: string
  content: string
  source: ContextSource
  enabled?: boolean
  documentMeta?: DocumentMetadata | null
}

export interface UpdateContextItemInput {
  id: string
  title?: string
  content?: string
  source?: ContextSource
  enabled?: boolean
  documentMeta?: DocumentMetadata | null
}

export interface UpsertSessionMetadataInput {
  sessionId: string
  companyName?: string
  positionTitle?: string
  interviewType?: string
  answerLengthOverride?: AnswerLengthPreset | null
}

export interface ContextUpdatedEvent {
  scope: 'persistent' | 'session'
  sessionId: string | null
}

export type DocumentParseErrorCode =
  | 'UNSUPPORTED_TYPE'
  | 'FILE_TOO_LARGE'
  | 'EMPTY_FILE'
  | 'CORRUPTED_FILE'
  | 'SCANNED_OR_EMPTY_PDF'
  | 'PARSE_FAILED'

export interface ParsedDocumentResult {
  text: string
  metadata: DocumentMetadata
  suggestedTitle: string
}

export type PickAndParseDocumentResponse =
  | { cancelled: true }
  | { cancelled: false; ok: true; result: ParsedDocumentResult }
  | { cancelled: false; ok: false; error: string; errorCode: DocumentParseErrorCode }

export type ParseDocumentBufferResponse =
  | { ok: true; result: ParsedDocumentResult }
  | { ok: false; error: string; errorCode: DocumentParseErrorCode }

export const DOCUMENT_LIMITS = {
  maxFileSizeBytes: 10 * 1024 * 1024,
  maxExtractedChars: 250_000,
  allowedExtensions: ['.pdf', '.docx', '.txt'] as readonly AllowedDocumentExtension[]
} as const

export const INTERVIEW_TYPES = [
  'Behavioral',
  'Technical',
  'System Design',
  'Coding / Live Pairing',
  'Hiring Manager',
  'Recruiter Screen',
  'Panel',
  'Final Round',
  'Other'
] as const

export const LIVE_CONTEXT_KIND_META: Record<
  LiveContextKind,
  { label: string; description: string; placeholder: string }
> = {
  live_detail: {
    label: 'Position Detail',
    description: 'Additional context shared about the role or team',
    placeholder: 'e.g., This team owns the checkout latency pipeline in Go and Postgres.'
  },
  live_clarification: {
    label: 'Interviewer Clarification',
    description: 'Clarifications on scope, constraints, or expectations',
    placeholder: 'e.g., Assume single-region deployment with 50k RPS peak traffic.'
  },
  live_requirement: {
    label: 'Technical Requirement',
    description: 'Specific tools, stacks, or constraints raised live',
    placeholder: 'e.g., Must support zero-downtime schema migrations.'
  },
  live_correction: {
    label: 'Correction',
    description: 'Corrects earlier context or assumptions',
    placeholder: 'e.g., Role focuses on React frontend architecture, not backend services.'
  },
  live_instruction: {
    label: 'Temporary Instruction',
    description: 'Short-term answering guidance for upcoming questions',
    placeholder: 'e.g., Emphasize hands-on TypeScript testing experience.'
  }
}

export function createEmptyPreSessionDraft(): PreSessionContextDraft {
  return {
    companyName: '',
    positionTitle: '',
    interviewType: '',
    jobDescription: '',
    preparationNotes: '',
    sessionInstructions: '',
    answerLengthOverride: null,
    supportingDocuments: []
  }
}
