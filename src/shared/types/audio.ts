import type { AudioSource } from './transcript'

export interface AudioChunkPayload {
  sessionId: string
  source: AudioSource
  pcm: Uint8Array | ArrayBuffer
  sampleRate: number
  channels: number
  timestampMs: number
}

export interface AudioDiagnosticsNotice {
  source: AudioSource
  code: 'silence_detected' | 'permission_denied' | 'device_unavailable' | 'stream_ended' | 'unsupported'
  message: string
}

export interface AudioSourceCaptureSnapshot {
  source: AudioSource
  status: 'idle' | 'starting' | 'active' | 'error' | 'disconnected' | 'unsupported'
  error: string | null
  deviceLabel: string | null
  inputSampleRate: number | null
  outputFormat: string
  levelRms: number
  levelPeak: number
  droppedChunks: number
  isSilentWarning: boolean
}
