import WebSocket from 'ws'
import { TRANSCRIPTION_DEFAULTS } from '@shared/constants/transcription'
import type { ConnectionTestResult } from '@shared/types/settings'

export function buildDeepgramListenUrl(options: {
  language: string
  endpointingMs: number
  model?: string
  sampleRate?: number
  channels?: number
  utteranceEndMs?: number
}): string {
  const params = new URLSearchParams({
    model: options.model ?? TRANSCRIPTION_DEFAULTS.model,
    language: options.language,
    encoding: TRANSCRIPTION_DEFAULTS.encoding,
    sample_rate: String(options.sampleRate ?? TRANSCRIPTION_DEFAULTS.sampleRate),
    channels: String(options.channels ?? TRANSCRIPTION_DEFAULTS.channels),
    interim_results: String(TRANSCRIPTION_DEFAULTS.interimResults),
    punctuate: String(TRANSCRIPTION_DEFAULTS.punctuate),
    smart_format: String(TRANSCRIPTION_DEFAULTS.smartFormat),
    endpointing: String(options.endpointingMs),
    utterance_end_ms: String(options.utteranceEndMs ?? TRANSCRIPTION_DEFAULTS.utteranceEndMs),
    vad_events: String(TRANSCRIPTION_DEFAULTS.vadEvents)
  })
  return `${TRANSCRIPTION_DEFAULTS.wsBaseUrl}?${params.toString()}`
}

export async function testDeepgramConnection(
  apiKey: string,
  timeoutMs: number = TRANSCRIPTION_DEFAULTS.connectionTestTimeoutMs
): Promise<ConnectionTestResult> {
  const trimmed = apiKey.trim()
  if (!trimmed) {
    return {
      ok: false,
      latencyMs: null,
      message: 'No Deepgram API key provided.',
      code: 'missing_key'
    }
  }

  const startedAt = Date.now()
  const params = new URLSearchParams({
    model: TRANSCRIPTION_DEFAULTS.model,
    encoding: TRANSCRIPTION_DEFAULTS.encoding,
    sample_rate: String(TRANSCRIPTION_DEFAULTS.sampleRate),
    channels: String(TRANSCRIPTION_DEFAULTS.channels)
  })
  const url = `${TRANSCRIPTION_DEFAULTS.wsBaseUrl}?${params.toString()}`

  return new Promise<ConnectionTestResult>((resolve) => {
    let settled = false
    const finish = (result: ConnectionTestResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        ws.removeAllListeners()
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.terminate()
        }
      } catch {
        // Ignore cleanup errors.
      }
      resolve(result)
    }

    const ws = new WebSocket(url, {
      headers: {
        Authorization: `Token ${trimmed}`
      },
      handshakeTimeout: timeoutMs
    })

    const timer = setTimeout(() => {
      finish({
        ok: false,
        latencyMs: null,
        message: 'Connection test timed out. Check your network connection or firewall.',
        code: 'timeout'
      })
    }, timeoutMs)

    ws.once('open', () => {
      const latencyMs = Date.now() - startedAt
      try {
        ws.send(JSON.stringify({ type: 'CloseStream' }))
      } catch {
        // Ignore send error during immediate close.
      }
      finish({
        ok: true,
        latencyMs,
        message: 'Connected to Deepgram Nova-3 streaming API successfully.',
        code: 'ok'
      })
    })

    ws.once('unexpected-response', (_req, res) => {
      const status = res.statusCode ?? 0
      res.resume()
      if (status === 401) {
        finish({
          ok: false,
          latencyMs: null,
          message: 'Deepgram rejected this API key (401 Unauthorized). Check that the key is valid.',
          code: 'unauthorized'
        })
      } else if (status === 403) {
        finish({
          ok: false,
          latencyMs: null,
          message: 'Access denied (403 Forbidden). Ensure this API key has streaming permissions.',
          code: 'forbidden'
        })
      } else if (status === 429) {
        finish({
          ok: false,
          latencyMs: null,
          message: 'Deepgram rate limit reached (429). Wait a moment and retry.',
          code: 'rate_limited'
        })
      } else {
        finish({
          ok: false,
          latencyMs: null,
          message: `Deepgram returned HTTP ${status}.`,
          code: 'unknown'
        })
      }
    })

    ws.once('error', (error) => {
      finish({
        ok: false,
        latencyMs: null,
        message: `Network error connecting to Deepgram: ${error.message}`,
        code: 'network_error'
      })
    })

    ws.once('close', (code) => {
      finish({
        ok: false,
        latencyMs: null,
        message: `Connection closed unexpectedly before handshake completed (code ${code}).`,
        code: 'network_error'
      })
    })
  })
}
