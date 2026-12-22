import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DeepgramStream,
  type WebSocketFactory,
  type WebSocketLike
} from '@main/services/transcription/deepgramStream'
import { TRANSCRIPTION_DEFAULTS } from '@shared/constants/transcription'
import type { SourceTranscriptionStatus } from '@shared/types/transcript'

class FakeWebSocket extends EventEmitter implements WebSocketLike {
  readyState = 0
  sent: Array<string | Buffer | Uint8Array> = []
  terminated = false
  closed = false
  url: string
  options: { headers: Record<string, string>; handshakeTimeout: number }

  constructor(url: string, options: { headers: Record<string, string>; handshakeTimeout: number }) {
    super()
    this.url = url
    this.options = options
  }

  send(data: string | Buffer | Uint8Array): void {
    this.sent.push(data)
  }

  close(): void {
    this.closed = true
    this.readyState = 3
    this.emit('close', 1000, Buffer.from(''))
  }

  terminate(): void {
    this.terminated = true
    this.readyState = 3
    this.emit('close', 1006, Buffer.from(''))
  }

  simulateOpen(): void {
    this.readyState = 1
    this.emit('open')
  }

  simulateUnexpectedResponse(statusCode: number): void {
    this.readyState = 3
    this.emit('unexpected-response', {}, { statusCode, resume: () => {} })
  }

  simulateDrop(): void {
    this.readyState = 3
    this.emit('close', 1006, Buffer.from(''))
  }
}

describe('DeepgramStream', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('connects with Nova-3 Linear16 query params, Token header, KeepAlive, and graceful close', async () => {
    const sockets: FakeWebSocket[] = []
    const statuses: SourceTranscriptionStatus[] = []
    const factory: WebSocketFactory = (url, options) => {
      const ws = new FakeWebSocket(url, options)
      sockets.push(ws)
      return ws
    }

    const stream = new DeepgramStream({
      source: 'microphone',
      apiKey: 'dg_test_key_123',
      language: 'en-US',
      endpointingMs: 400,
      getElapsedMs: () => 2500,
      onMessage: () => {},
      onStatusChange: (s) => statuses.push(s),
      wsFactory: factory
    })

    // Pre-open buffered chunk should be flushed on open
    const openPromise = stream.open()
    stream.sendAudio(Buffer.from([1, 2, 3, 4]))

    expect(sockets).toHaveLength(1)
    expect(sockets[0].url).toContain('model=nova-3')
    expect(sockets[0].url).toContain('encoding=linear16')
    expect(sockets[0].url).toContain('sample_rate=16000')
    expect(sockets[0].url).toContain('channels=1')
    expect(sockets[0].url).toContain('language=en-US')
    expect(sockets[0].url).toContain('endpointing=400')
    expect(sockets[0].options.headers.Authorization).toBe('Token dg_test_key_123')

    sockets[0].simulateOpen()
    await openPromise

    expect(statuses.at(-1)?.state).toBe('connected')
    expect(sockets[0].sent).toHaveLength(1)
    expect(Buffer.isBuffer(sockets[0].sent[0])).toBe(true)

    // Advance past KeepAlive interval while idle
    vi.advanceTimersByTime(TRANSCRIPTION_DEFAULTS.keepAliveIntervalMs)
    expect(sockets[0].sent.at(-1)).toBe(JSON.stringify({ type: 'KeepAlive' }))

    // Graceful close sends Finalize and CloseStream
    const closePromise = stream.close(true)
    expect(sockets[0].sent).toContain(JSON.stringify({ type: 'Finalize' }))
    expect(sockets[0].sent).toContain(JSON.stringify({ type: 'CloseStream' }))
    sockets[0].simulateDrop()
    await closePromise

    expect(statuses.at(-1)?.state).toBe('disconnected')
  })

  it('reconnects with bounded exponential backoff on unexpected drop and stops on close()', async () => {
    const sockets: FakeWebSocket[] = []
    const statuses: SourceTranscriptionStatus[] = []
    const factory: WebSocketFactory = (url, options) => {
      const ws = new FakeWebSocket(url, options)
      sockets.push(ws)
      return ws
    }

    const stream = new DeepgramStream({
      source: 'system',
      apiKey: 'dg_test_key',
      language: 'en',
      endpointingMs: 400,
      getElapsedMs: () => 5000,
      onMessage: () => {},
      onStatusChange: (s) => statuses.push(s),
      wsFactory: factory
    })

    const openPromise = stream.open()
    sockets[0].simulateOpen()
    await openPromise

    // Unexpected drop triggers first reconnect after 1s
    sockets[0].simulateDrop()
    expect(statuses.at(-1)?.state).toBe('reconnecting')
    expect(statuses.at(-1)?.reconnectAttempt).toBe(1)

    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)

    // Second drop triggers reconnect after 2s
    sockets[1].simulateDrop()
    expect(statuses.at(-1)?.reconnectAttempt).toBe(2)

    // Intentional close cancels pending reconnect timer
    await stream.close(false)
    vi.advanceTimersByTime(10_000)
    expect(sockets).toHaveLength(2)
    expect(statuses.at(-1)?.state).toBe('disconnected')
  })

  it('does not retry permanent authentication failures (401/403)', async () => {
    const sockets: FakeWebSocket[] = []
    const statuses: SourceTranscriptionStatus[] = []
    const factory: WebSocketFactory = (url, options) => {
      const ws = new FakeWebSocket(url, options)
      sockets.push(ws)
      return ws
    }

    const stream = new DeepgramStream({
      source: 'microphone',
      apiKey: 'invalid_key',
      language: 'en',
      endpointingMs: 400,
      getElapsedMs: () => 0,
      onMessage: () => {},
      onStatusChange: (s) => statuses.push(s),
      wsFactory: factory
    })

    const openPromise = stream.open()
    sockets[0].simulateUnexpectedResponse(401)
    await expect(openPromise).rejects.toThrow(/401 Unauthorized/)

    expect(statuses.at(-1)?.state).toBe('error')
    expect(statuses.at(-1)?.errorCode).toBe('unauthorized')

    vi.advanceTimersByTime(30_000)
    expect(sockets).toHaveLength(1)
  })
})
