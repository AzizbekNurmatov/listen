import { z } from 'zod'
import { TRANSCRIPTION_DEFAULTS } from '../constants/transcription'

export const audioSourceSchema = z.enum(['system', 'microphone'])

export const appearanceModeSchema = z.enum(['dark', 'light', 'system'])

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
    mockTranscriptionMode: z.boolean()
  })
  .partial()

export const setApiKeySchema = z.object({
  apiKey: z.string().trim().min(10, 'API key appears too short').max(512)
})

export const startSessionSchema = z.object({
  title: z.string().trim().max(120).optional(),
  enableMicrophone: z.boolean(),
  enableSystemAudio: z.boolean(),
  consentConfirmed: z.boolean()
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
