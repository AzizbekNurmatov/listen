import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TranscriptEventBus } from '@main/services/events/transcriptEventBus'
import { SessionManager } from '@main/services/sessions/sessionManager'
import { CredentialStore, type SafeStorageAdapter } from '@main/services/settings/credentialStore'
import { SettingsService } from '@main/services/settings/settingsService'
import { CueDatabase } from '@main/services/storage/database'
import type { WebSocketFactory, WebSocketLike } from '@main/services/transcription/deepgramStream'
import { TranscriptionManager } from '@main/services/transcription/transcriptionManager'
import type { CaptureCommand } from '@shared/constants/ipc'
import type {
  SourceTranscriptionStatus,
  TranscriptEntry,
  TranscriptEvent
} from '@shared/types/transcript'

class TestSocket extends EventEmitter implements WebSocketLike {
  readyState = 0
  url: string
  sent: Array<string | Buffer | Uint8Array> = []

  constructor(url: string) {
    super()
    this.url = url
  }

  send(data: string | Buffer | Uint8Array): void {
    this.sent.push(data)
  }

  close(): void {
    this.readyState = 3
    this.emit('close', 1000, Buffer.from(''))
  }

  terminate(): void {
    this.readyState = 3
    this.emit('close', 1006, Buffer.from(''))
  }

  openNow(): void {
    this.readyState = 1
    this.emit('open')
  }

  emitJson(payload: unknown): void {
    this.emit('message', JSON.stringify(payload))
  }

  rejectHttp(statusCode: number): void {
    this.readyState = 3
    this.emit('unexpected-response', {}, { statusCode, resume: () => {} })
  }
}

function createSafeStorage(): SafeStorageAdapter {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(text, 'utf8'),
    decryptString: (buf) => buf.toString('utf8')
  }
}

describe('Session lifecycle & transcription integration', () => {
  let tempDir: string
  let db: CueDatabase
  let settingsService: SettingsService
  let credentialStore: CredentialStore
  let eventBus: TranscriptEventBus
  let sockets: TestSocket[]
  let transcriptEvents: TranscriptEvent[]
  let statusesHistory: SourceTranscriptionStatus[][]
  let captureCommands: CaptureCommand[]
  let busFinals: TranscriptEntry[]
  let busUtteranceEnds: string[]
  let autoBehavior: 'open' | 'manual' | 'first_fails'
  let transcriptionManager: TranscriptionManager
  let sessionManager: SessionManager

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'cue-integration-'))
    db = new CueDatabase(':memory:')
    settingsService = new SettingsService(db)
    credentialStore = new CredentialStore(tempDir, createSafeStorage())
    credentialStore.setApiKey('dg_integration_test_key_12345')
    eventBus = new TranscriptEventBus()

    sockets = []
    transcriptEvents = []
    statusesHistory = []
    captureCommands = []
    busFinals = []
    busUtteranceEnds = []
    autoBehavior = 'open'

    eventBus.onFinalTranscript((entry) => busFinals.push(entry))
    eventBus.onUtteranceEnd((payload) => busUtteranceEnds.push(payload.entry.id))

    const wsFactory: WebSocketFactory = (url) => {
      const ws = new TestSocket(url)
      sockets.push(ws)
      const index = sockets.length
      if (autoBehavior === 'open') {
        queueMicrotask(() => ws.openNow())
      } else if (autoBehavior === 'first_fails') {
        queueMicrotask(() => {
          if (index === 1) {
            ws.rejectHttp(401)
          } else {
            ws.openNow()
          }
        })
      }
      return ws
    }

    transcriptionManager = new TranscriptionManager(
      db,
      settingsService,
      credentialStore,
      eventBus,
      {
        onTranscriptEvent: (event) => transcriptEvents.push(event),
        onStatusesChange: (statuses) => statusesHistory.push(statuses)
      },
      wsFactory
    )

    sessionManager = new SessionManager(db, settingsService, eventBus, {
      onCaptureCommand: (cmd) => captureCommands.push(cmd)
    })
    sessionManager.setTranscriptionHooks(transcriptionManager)
  })

  afterEach(() => {
    eventBus.removeAllListeners()
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('runs full start -> interim -> final -> utterance-end -> pause -> resume -> end -> reload', async () => {
    const active = await sessionManager.start({
      title: 'Full Loop Test',
      enableMicrophone: true,
      enableSystemAudio: true,
      consentConfirmed: true
    })

    expect(active.status).toBe('active')
    expect(sockets).toHaveLength(2)
    expect(captureCommands.at(-1)?.action).toBe('start')

    const [micSocket, sysSocket] = sockets

    sysSocket.emitJson({
      type: 'Results',
      start: 0.5,
      duration: 1.0,
      is_final: false,
      speech_final: false,
      channel: { alternatives: [{ transcript: 'Tell me about' }] }
    })
    sysSocket.emitJson({
      type: 'Results',
      start: 0.5,
      duration: 2.0,
      is_final: true,
      speech_final: false,
      channel: { alternatives: [{ transcript: 'Tell me about your background.' }] }
    })
    sysSocket.emitJson({ type: 'UtteranceEnd' })

    expect(transcriptEvents.some((e) => e.type === 'interim')).toBe(true)
    expect(busFinals).toHaveLength(1)
    expect(busUtteranceEnds).toHaveLength(1)

    // Pause stops capture and closes sockets without losing entries
    const paused = await sessionManager.pause()
    expect(paused.status).toBe('paused')
    expect(captureCommands.at(-1)?.action).toBe('stop')

    // Resume opens fresh sockets inside the same session ID
    const resumed = await sessionManager.resume()
    expect(resumed.status).toBe('active')
    expect(resumed.sessionId).toBe(active.sessionId)
    expect(sockets).toHaveLength(4)

    sockets[2].emitJson({
      type: 'Results',
      start: 2.0,
      duration: 1.5,
      is_final: true,
      speech_final: true,
      channel: { alternatives: [{ transcript: 'I focus on local-first desktop apps.' }] }
    })

    // End persists session and clears streams
    const ended = await sessionManager.end()
    expect(ended.status).toBe('completed')

    const detail = sessionManager.getSessionDetail(active.sessionId!)
    expect(detail).not.toBeNull()
    expect(detail?.session.status).toBe('completed')
    expect(detail?.transcripts).toHaveLength(2)
    expect(detail?.transcripts[0].speaker).toBe('interviewer')
    expect(detail?.transcripts[0].isUtteranceEnd).toBe(true)
    expect(detail?.transcripts[1].speaker).toBe('self')
    expect(detail?.transcripts[1].isUtteranceEnd).toBe(true)
    expect(micSocket.sent).toContain(JSON.stringify({ type: 'CloseStream' }))
  })

  it('cancels cleanly if paused while starting', async () => {
    autoBehavior = 'manual'
    const startPromise = sessionManager.start({
      title: 'Pause During Start',
      enableMicrophone: true,
      enableSystemAudio: true,
      consentConfirmed: true
    })

    expect(sessionManager.getActiveState().status).toBe('starting')
    await sessionManager.pause()

    // Now unblock sockets created during start
    for (const ws of sockets) {
      ws.openNow()
    }
    await startPromise

    expect(sessionManager.getActiveState().status).toBe('paused')
    expect(captureCommands.every((cmd) => cmd.action !== 'start')).toBe(true)
  })

  it('discards transcript entries when retainTranscripts is disabled', async () => {
    settingsService.updateSettings({ retainTranscripts: false })

    const active = await sessionManager.start({
      title: 'Ephemeral Call',
      enableMicrophone: true,
      enableSystemAudio: false,
      consentConfirmed: true
    })

    sockets[0].emitJson({
      type: 'Results',
      start: 0.1,
      duration: 1.0,
      is_final: true,
      speech_final: true,
      channel: { alternatives: [{ transcript: 'Do not save this.' }] }
    })

    await sessionManager.end()

    const detail = sessionManager.getSessionDetail(active.sessionId!)
    expect(detail?.session.retainTranscripts).toBe(false)
    expect(detail?.transcripts).toHaveLength(0)
  })

  it('keeps working in degraded mode when one source fails and the sibling connects', async () => {
    autoBehavior = 'first_fails'

    const active = await sessionManager.start({
      title: 'Degraded Mode Call',
      enableMicrophone: true,
      enableSystemAudio: true,
      consentConfirmed: true
    })

    expect(active.status).toBe('active')
    const latestStatuses = statusesHistory.at(-1) ?? []
    expect(latestStatuses.find((s) => s.source === 'microphone')?.state).toBe('error')
    expect(latestStatuses.find((s) => s.source === 'system')?.state).toBe('connected')

    sockets[1].emitJson({
      type: 'Results',
      start: 0.5,
      duration: 1.0,
      is_final: true,
      speech_final: true,
      channel: { alternatives: [{ transcript: 'Remote speaker still works.' }] }
    })

    await sessionManager.end()
    const detail = sessionManager.getSessionDetail(active.sessionId!)
    expect(detail?.transcripts).toHaveLength(1)
    expect(detail?.transcripts[0].source).toBe('system')
  })

  it('gracefully closes active session on app quit', async () => {
    const active = await sessionManager.start({
      title: 'Quit Mid-Call',
      enableMicrophone: true,
      enableSystemAudio: false,
      consentConfirmed: true
    })

    await sessionManager.handleAppQuit()

    const saved = db.getSession(active.sessionId!)
    expect(saved?.status).toBe('completed')
    expect(saved?.endedAt).not.toBeNull()
    expect(captureCommands.at(-1)?.action).toBe('stop')
  })

  it('cascades transcript deletion when deleting a session', async () => {
    const active = await sessionManager.start({
      title: 'Cascade Delete Test',
      enableMicrophone: true,
      enableSystemAudio: false,
      consentConfirmed: true
    })

    sockets[0].emitJson({
      type: 'Results',
      start: 0.2,
      duration: 1.0,
      is_final: true,
      speech_final: true,
      channel: { alternatives: [{ transcript: 'Delete me.' }] }
    })

    await sessionManager.end()
    expect(db.getSessionTranscripts(active.sessionId!)).toHaveLength(1)

    expect(sessionManager.deleteSession(active.sessionId!)).toBe(true)
    expect(db.getSession(active.sessionId!)).toBeNull()
    expect(db.getSessionTranscripts(active.sessionId!)).toHaveLength(0)
  })

  it('persists grouped interviewer segments as one turn and flushes trailing interim on session end', async () => {
    const active = await sessionManager.start({
      title: 'Turn Grouping Persistence Test',
      enableMicrophone: true,
      enableSystemAudio: true,
      consentConfirmed: true
    })

    const [, sysSocket] = sockets

    sysSocket.emitJson({
      type: 'Results',
      start: 0.5,
      duration: 1.4,
      is_final: true,
      speech_final: true,
      channel: { alternatives: [{ transcript: 'Can you walk me through' }] }
    })
    sysSocket.emitJson({
      type: 'Results',
      start: 2.2,
      duration: 1.6,
      is_final: true,
      speech_final: false,
      channel: { alternatives: [{ transcript: 'a scaling challenge you faced' }] }
    })
    // Leave trailing unfinalized interim when session ends.
    sysSocket.emitJson({
      type: 'Results',
      start: 4.1,
      duration: 1.0,
      is_final: false,
      speech_final: false,
      channel: { alternatives: [{ transcript: 'in production recently?' }] }
    })

    const cachedBeforeEnd = transcriptionManager.getSessionTranscriptEntries(active.sessionId!)
    expect(cachedBeforeEnd).toHaveLength(1)
    expect(cachedBeforeEnd[0].text).toBe('Can you walk me through a scaling challenge you faced')

    await sessionManager.end()

    const cachedAfterEnd = transcriptionManager.getSessionTranscriptEntries(active.sessionId!)
    expect(cachedAfterEnd).toHaveLength(1)
    expect(cachedAfterEnd[0].text).toBe(
      'Can you walk me through a scaling challenge you faced in production recently?'
    )
    expect(cachedAfterEnd[0].isUtteranceEnd).toBe(true)

    const detail = sessionManager.getSessionDetail(active.sessionId!)
    expect(detail?.transcripts).toHaveLength(1)
    expect(detail?.transcripts[0].id).toBe(cachedAfterEnd[0].id)
    expect(detail?.transcripts[0].text).toBe(
      'Can you walk me through a scaling challenge you faced in production recently?'
    )
    expect(detail?.transcripts[0].isUtteranceEnd).toBe(true)
  })
})
