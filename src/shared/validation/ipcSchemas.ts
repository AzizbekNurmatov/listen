import { z } from 'zod'
import { TRANSCRIPTION_DEFAULTS } from '../constants/transcription'
import { DOCUMENT_LIMITS } from '../types/context'

export const audioSourceSchema = z.enum(['system', 'microphone'])

export const appearanceModeSchema = z.enum(['dark', 'light', 'system'])

export const answerLengthPresetSchema = z.enum(['short', 'standard', 'detailed'])

export const contextCategorySchema = z.enum(['persistent', 'session', 'live'])

export const contextItemKindSchema = z.enum([
  'resume',
  'background',
  'personal_instructions',
  'answering_preferences',
  'job_description',
  'preparation_notes',
  'session_instructions',
  'supporting_document',
  'live_detail',
  'live_clarification',
  'live_requirement',
  'live_correction',
  'live_instruction'
])

export const contextSourceSchema = z.enum(['manual', 'document_upload', 'paste'])

export const documentMetadataSchema = z.object({
  fileName: z.string().min(1).max(260),
  fileExtension: z.enum(['.pdf', '.docx', '.txt']),
  mimeType: z.string().min(1).max(120),
  fileSizeBytes: z.number().int().nonnegative().max(DOCUMENT_LIMITS.maxFileSizeBytes),
  charCount: z.number().int().nonnegative(),
  pageCount: z.number().int().positive().optional(),
  warnings: z.array(z.string().max(400)).max(20).optional(),
  parsedAt: z.string().min(1).max(64)
})

export const preSessionSupportingDocSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  content: z.string().max(DOCUMENT_LIMITS.maxExtractedChars),
  source: contextSourceSchema,
  documentMeta: documentMetadataSchema.nullable()
})

export const preSessionContextDraftSchema = z.object({
  companyName: z.string().max(200),
  positionTitle: z.string().max(200),
  interviewType: z.string().max(100),
  jobDescription: z.string().max(DOCUMENT_LIMITS.maxExtractedChars),
  preparationNotes: z.string().max(100_000),
  sessionInstructions: z.string().max(50_000),
  answerLengthOverride: answerLengthPresetSchema.nullable(),
  supportingDocuments: z.array(preSessionSupportingDocSchema).max(20)
})

export const settingsUpdateSchema = z
  .object({
    language: z.string().min(2).max(20),
    retainTranscripts: z.boolean(),
    defaultSessionNameTemplate: z.string().trim().min(1).max(100),
    appearance: appearanceModeSchema,
    selectedMicrophoneId: z.string().max(256).nullable(),
    selectedSystemSourceId: z.string().max(256).nullable(),
    enableMicrophone: z.boolean(),
    enableSystemAudio: z.boolean(),
    endpointingMs: z
      .number()
      .int()
      .min(TRANSCRIPTION_DEFAULTS.minEndpointingMs)
      .max(TRANSCRIPTION_DEFAULTS.maxEndpointingMs),
    mockTranscriptionMode: z.boolean(),
    defaultAnswerLength: answerLengthPresetSchema,
    openaiModel: z.string().trim().min(1).max(120),
    mockAiMode: z.boolean()
  })
  .partial()

export const setApiKeySchema = z.object({
  apiKey: z.string().trim().min(10, 'API key appears too short').max(512)
})

export const startSessionSchema = z.object({
  title: z.string().trim().max(120).optional(),
  enableMicrophone: z.boolean(),
  enableSystemAudio: z.boolean(),
  consentConfirmed: z.boolean(),
  manualOnly: z.boolean().optional(),
  sessionContext: preSessionContextDraftSchema.optional()
})

export const renameSessionSchema = z.object({
  sessionId: z.string().uuid(),
  title: z.string().trim().min(1, 'Title cannot be empty').max(120)
})

export const sessionIdSchema = z.object({
  sessionId: z.string().uuid()
})

export const selectSystemSourceSchema = z.object({
  sourceId: z.string().max(256).nullable()
})

export const audioChunkSchema = z.object({
  sessionId: z.string().uuid(),
  source: audioSourceSchema,
  pcm: z.custom<Uint8Array | ArrayBuffer>(
    (value) => value instanceof Uint8Array || value instanceof ArrayBuffer,
    'PCM payload must be a Uint8Array or ArrayBuffer'
  ),
  sampleRate: z.number().int().positive(),
  channels: z.number().int().positive(),
  timestampMs: z.number().nonnegative()
})

export const audioSourceErrorSchema = z.object({
  sessionId: z.string().uuid().nullable(),
  source: audioSourceSchema,
  error: z.string().min(1).max(500),
  code: z.string().min(1).max(80)
})

export const createContextItemSchema = z.object({
  category: contextCategorySchema,
  kind: contextItemKindSchema,
  sessionId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1, 'Title cannot be empty').max(200),
  content: z.string().max(DOCUMENT_LIMITS.maxExtractedChars),
  source: contextSourceSchema,
  enabled: z.boolean().optional(),
  documentMeta: documentMetadataSchema.nullable().optional()
})

export const updateContextItemSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1, 'Title cannot be empty').max(200).optional(),
  content: z.string().max(DOCUMENT_LIMITS.maxExtractedChars).optional(),
  source: contextSourceSchema.optional(),
  enabled: z.boolean().optional(),
  documentMeta: documentMetadataSchema.nullable().optional()
})

export const deleteContextItemSchema = z.object({
  id: z.string().uuid()
})

export const upsertSessionMetadataSchema = z.object({
  sessionId: z.string().uuid(),
  companyName: z.string().max(200).optional(),
  positionTitle: z.string().max(200).optional(),
  interviewType: z.string().max(100).optional(),
  answerLengthOverride: answerLengthPresetSchema.nullable().optional()
})

export const parseDocumentBufferSchema = z.object({
  fileName: z.string().trim().min(1).max(260),
  mimeType: z.string().max(120).optional(),
  data: z.custom<Uint8Array | ArrayBuffer>(
    (value) => value instanceof Uint8Array || value instanceof ArrayBuffer,
    'Document data must be a Uint8Array or ArrayBuffer'
  )
})

export const questionSourceTypeSchema = z.enum([
  'latest_interviewer',
  'selected_transcript',
  'manual_question'
])

export const generateAnswerSchema = z.object({
  sessionId: z.string().uuid().nullable(),
  questionSource: questionSourceTypeSchema,
  manualQuestion: z.string().trim().max(4_000).optional(),
  selectedTranscriptEntryId: z.string().min(1).max(160).optional(),
  answerLengthOverride: answerLengthPresetSchema.optional()
})

export const regenerateAnswerSchema = z.object({
  answerId: z.string().uuid(),
  answerLengthOverride: answerLengthPresetSchema.optional()
})

export const cancelGenerationSchema = z.object({
  answerId: z.string().uuid().optional()
})

export const listAnswersSchema = z.object({
  sessionId: z.string().uuid().nullable()
})

export const injectFixtureSchema = z.object({
  sessionId: z.string().uuid(),
  fixtureId: z.string().trim().min(1).max(80)
})
