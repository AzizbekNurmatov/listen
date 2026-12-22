import WebSocket from 'ws'
import { TRANSCRIPTION_DEFAULTS } from '@shared/constants/transcription'
import type { AudioSource, SourceTranscriptionStatus } from '@shared/types/transcript'
import { buildDeepgramListenUrl } from './deepgramConnectionTest'

export interface WebSocketLike {
  readyState: number
  send: (data: string | Buffer | Uint8Array) => void
  close: (code?: number, reason?: string) => void
  terminate: () => void
  on: (event: string, listener: (...args: unknown[]) => void) => unknown
  once: (event: string, listener: (...args: unknown[]) => void) => unknown
  removeAllListeners: () => unknown
}

export type WebSocketFactory = (
  url: string,
  options: { headers: Record<string, string>; handshakeTimeout: number }
) => WebSocketLike

const WS_CONNECTING = 0
const WS_OPEN = 1

export interface DeepgramResultMessage {
  type: 'Results'
  start?: number
  duration?: number
  is_final?: boolean
  speech_final?: boolean
  channel?: {
    alternatives?: Array<{
      transcript?: string
      confidence?: number
    }>
  }
}

export interface DeepgramUtteranceEndMessage {
  type: 'UtteranceEnd'
  last_word_end?: number
}

export type DeepgramIncomingMessage =
  | DeepgramResultMessage
  | DeepgramUtteranceEndMessage
  | { type: string; [key: string]: unknown }

export interface DeepgramStreamOptions {
  source: AudioSource
  apiKey: string
  language: string
  endpointingMs: number
  getElapsedMs: () => number
  onMessage: (message: DeepgramIncomingMessage, anchorOffsetMs: number) => void
  onStatusChange: (status: SourceTranscriptionStatus) => void
  wsFactory?: WebSocketFactory
}

/**
 * Manages a single independent Deepgram live streaming WebSocket connection for one audio source.
 * Handles KeepAlive frames, bounded pre-open buffering, graceful Finalize + CloseStream shutdown,
 * and bounded exponential backoff reconnection for transient failures only.
 */
export class DeepgramStream {
  private readonly options: DeepgramStreamOptions
  private readonly wsFactory: WebSocketFactory
  private readonly maxReconnectAttempts = TRANSCRIPTION_DEFAULTS.reconnectBackoffMs.length

  private ws: WebSocketLike | null = null
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private preOpenBuffer: Buffer[] = []

  private shouldStayConnected = false
  private reconnectAttempt = 0
  private anchorOffsetMs = 0
  private lastAudioSentAtMs = 0
  private fatalError = false
  private lastStatus: SourceTranscriptionStatus

  constructor(options: DeepgramStreamOptions) {
    this.options = options
    this.wsFactory =
      options.wsFactory ??
      ((url, wsOptions) => new WebSocket(url, wsOptions) as unknown as WebSocketLike)

    this.lastStatus = {
      source: options.source,
      state: 'disconnected',
      reconnectAttempt: 0,
      maxReconnectAttempts: this.maxReconnectAttempts,
      error: null,
      errorCode: null,
      isMock: false,
      lastEventAt: null
    }
  }

  getStatus(): SourceTranscriptionStatus {
    return { ...this.lastStatus }
  }

  open(): Promise<void> {
    this.shouldStayConnected = true
    this.fatalError = false
    this.reconnectAttempt = 0
    this.clearTimers()

    return this.connect(false)
  }

  private connect(isReconnect: boolean): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (!this.shouldStayConnected) {
        resolve()
        return
      }

      this.cleanupSocket()

      const url = buildDeepgramListenUrl({
        language: this.options.language,
        endpointingMs: this.options.endpointingMs
      })

      this.emitStatus({
        state: isReconnect ? 'reconnecting' : 'connecting',
        reconnectAttempt: this.reconnectAttempt,
        error: isReconnect
          ? `Reconnecting to Deepgram (attempt ${this.reconnectAttempt}/${this.maxReconnectAttempts})…`
          : null,
        errorCode: null
      })

      let settled = false
      const settleResolve = () => {
        if (settled) return
        settled = true
        resolve()
      }
      const settleReject = (err: Error) => {
        if (settled) return
        settled = true
        reject(err)
      }

      let socket: WebSocketLike
      try {
        socket = this.wsFactory(url, {
          headers: { Authorization: `Token ${this.options.apiKey}` },
          handshakeTimeout: TRANSCRIPTION_DEFAULTS.connectionTestTimeoutMs
        })
      } catch (error) {
        const err = error instanceof Error ? error : new Error('Failed to create Deepgram WebSocket')
        this.emitStatus({
          state: 'error',
          error: err.message,
          errorCode: 'connect_failed'
        })
        settleReject(err)
        return
      }

      this.ws = socket

      socket.on('open', () => {
        if (this.ws !== socket || !this.shouldStayConnected) {
          socket.terminate()
          settleResolve()
          return
        }

        // Capture session timeline anchor when this stream opens/reconnects.
        this.anchorOffsetMs = this.options.getElapsedMs()
        this.reconnectAttempt = 0
        this.lastAudioSentAtMs = Date.now()
        this.startKeepAlive()
        this.flushPreOpenBuffer()

        this.emitStatus({
          state: 'connected',
          reconnectAttempt: 0,
          error: null,
          errorCode: null,
          lastEventAt: new Date().toISOString()
        })
        settleResolve()
      })

      socket.on('message', (raw: unknown) => {
        if (this.ws !== socket) return
        try {
          const text =
            typeof raw === 'string'
              ? raw
              : Buffer.isBuffer(raw)
                ? raw.toString('utf8')
                : raw instanceof ArrayBuffer
                  ? Buffer.from(raw).toString('utf8')
                  : Array.isArray(raw)
                    ? Buffer.concat(raw).toString('utf8')
                    : String(raw)
          const parsed = JSON.parse(text) as DeepgramIncomingMessage
          this.lastStatus.lastEventAt = new Date().toISOString()
          this.options.onMessage(parsed, this.anchorOffsetMs)
        } catch {
          // Ignore malformed server frames.
        }
      })

      socket.on('unexpected-response', (_req: unknown, res: unknown) => {
        if (this.ws !== socket) return
        const response = res as { statusCode?: number; resume?: () => void } | undefined
        const status = response?.statusCode ?? 0
        response?.resume?.()

        const classified = this.classifyHttpStatus(status)
        this.fatalError = !classified.retryable
        this.clearKeepAlive()
        this.cleanupSocket()

        if (!classified.retryable || !this.shouldStayConnected) {
          this.shouldStayConnected = false
          this.emitStatus({
            state: 'error',
            error: classified.message,
            errorCode: classified.code
          })
          settleReject(new Error(classified.message))
          return
        }

        this.scheduleReconnect(classified.message, classified.code)
        settleResolve()
      })

      socket.on('error', (rawError: unknown) => {
        if (this.ws !== socket) return
        const message =
          rawError instanceof Error ? rawError.message : 'Deepgram WebSocket connection error.'
        if (!settled && !isReconnect) {
          // Defer rejection/status to close handler if it follows, or record error now.
          this.emitStatus({
            state: 'error',
            error: message,
            errorCode: 'network_error'
          })
        }
      })

      socket.on('close', () => {
        if (this.ws !== socket) return
        this.clearKeepAlive()
        this.ws = null

        if (!this.shouldStayConnected || this.fatalError) {
          if (!this.fatalError) {
            this.emitStatus({
              state: 'disconnected',
              reconnectAttempt: 0,
              error: null,
              errorCode: null
            })
          }
          settleResolve()
          return
        }

        this.scheduleReconnect(
          'Deepgram connection dropped unexpectedly.',
          'connection_closed'
        )
        settleResolve()
      })
    })
  }

  sendAudio(chunk: Buffer): void {
    if (!this.shouldStayConnected || chunk.byteLength === 0) return

    if (this.ws && this.ws.readyState === WS_OPEN) {
      try {
        this.ws.send(chunk)
        this.lastAudioSentAtMs = Date.now()
      } catch {
        // Socket error/close listener handles reconnection.
      }
      return
    }

    if (this.preOpenBuffer.length >= TRANSCRIPTION_DEFAULTS.maxPreOpenBufferChunks) {
      this.preOpenBuffer.shift()
    }
    this.preOpenBuffer.push(chunk)
  }

  async close(graceful = true): Promise<void> {
    this.shouldStayConnected = false
    this.clearTimers()
    this.preOpenBuffer = []

    const socket = this.ws
    if (!socket) {
      if (!this.fatalError) {
        this.emitStatus({
          state: 'disconnected',
          reconnectAttempt: 0,
          error: null,
          errorCode: null
        })
      }
      return
    }

    if (graceful && socket.readyState === WS_OPEN) {
      try {
        socket.send(JSON.stringify({ type: 'Finalize' }))
        socket.send(JSON.stringify({ type: 'CloseStream' }))
      } catch {
        // Proceed to close immediately.
      }

      await new Promise<void>((resolve) => {
        const timeout = setTimeout(() => {
          resolve()
        }, TRANSCRIPTION_DEFAULTS.gracefulCloseTimeoutMs)

        socket.once('close', () => {
          clearTimeout(timeout)
          resolve()
        })
      })
    }

    if (this.ws === socket) {
      this.cleanupSocket()
    } else if (socket.readyState === WS_OPEN || socket.readyState === WS_CONNECTING) {
      try {
        socket.removeAllListeners()
        socket.terminate()
      } catch {
        // Ignore.
      }
    }

    this.emitStatus({
      state: 'disconnected',
      reconnectAttempt: 0,
      error: null,
      errorCode: null
    })
  }

  private classifyHttpStatus(status: number): {
    retryable: boolean
    code: string
    message: string
  } {
    if (status === 401) {
      return {
        retryable: false,
        code: 'unauthorized',
        message: 'Invalid Deepgram API key (401 Unauthorized). Update your key in Settings.'
      }
    }
    if (status === 403) {
      return {
        retryable: false,
        code: 'forbidden',
        message: 'Deepgram denied access (403 Forbidden). Verify API key permissions.'
      }
    }
    if (status === 400) {
      return {
        retryable: false,
        code: 'bad_request',
        message: 'Deepgram rejected the stream configuration (400 Bad Request).'
      }
    }
    if (status === 429) {
      return {
        retryable: true,
        code: 'rate_limited',
        message: 'Deepgram rate limit reached (429). Retrying with backoff.'
      }
    }
    return {
      retryable: true,
      code: `http_${status}`,
      message: `Deepgram returned HTTP ${status}.`
    }
  }

  private scheduleReconnect(reason: string, code: string): void {
    if (!this.shouldStayConnected || this.fatalError) return
    if (this.reconnectAttempt >= this.maxReconnectAttempts) {
      this.shouldStayConnected = false
      this.emitStatus({
        state: 'error',
        reconnectAttempt: this.reconnectAttempt,
        error: `${reason} Maximum reconnection attempts (${this.maxReconnectAttempts}) reached.`,
        errorCode: code
      })
      return
    }

    const delayMs =
      TRANSCRIPTION_DEFAULTS.reconnectBackoffMs[this.reconnectAttempt] ??
      TRANSCRIPTION_DEFAULTS.reconnectBackoffMs[this.maxReconnectAttempts - 1]
    this.reconnectAttempt++

    this.emitStatus({
      state: 'reconnecting',
      reconnectAttempt: this.reconnectAttempt,
      error: `${reason} Retrying in ${Math.round(delayMs / 1000)}s (attempt ${this.reconnectAttempt}/${this.maxReconnectAttempts})…`,
      errorCode: code
    })

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.shouldStayConnected) return
      void this.connect(true).catch(() => {})
    }, delayMs)
  }

  private startKeepAlive(): void {
    this.clearKeepAlive()
    this.keepAliveTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WS_OPEN || !this.shouldStayConnected) return
      const idleMs = Date.now() - this.lastAudioSentAtMs
      if (idleMs >= TRANSCRIPTION_DEFAULTS.keepAliveIntervalMs - 500) {
        try {
          this.ws.send(JSON.stringify({ type: 'KeepAlive' }))
        } catch {
          // Ignore; close handler will react.
        }
      }
    }, TRANSCRIPTION_DEFAULTS.keepAliveIntervalMs)
  }

  private flushPreOpenBuffer(): void {
    if (!this.ws || this.ws.readyState !== WS_OPEN || this.preOpenBuffer.length === 0) return
    const chunks = this.preOpenBuffer.splice(0, this.preOpenBuffer.length)
    for (const chunk of chunks) {
      try {
        this.ws.send(chunk)
        this.lastAudioSentAtMs = Date.now()
      } catch {
        break
      }
    }
  }

  private clearKeepAlive(): void {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer)
      this.keepAliveTimer = null
    }
  }

  private clearTimers(): void {
    this.clearKeepAlive()
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private cleanupSocket(): void {
    const socket = this.ws
    this.ws = null
    if (!socket) return
    try {
      socket.removeAllListeners()
      if (socket.readyState === WS_OPEN || socket.readyState === WS_CONNECTING) {
        socket.terminate()
      }
    } catch {
      // Ignore cleanup errors.
    }
  }

  private emitStatus(patch: Partial<SourceTranscriptionStatus>): void {
    this.lastStatus = {
      ...this.lastStatus,
      ...patch
    }
    this.options.onStatusChange({ ...this.lastStatus })
  }
}
