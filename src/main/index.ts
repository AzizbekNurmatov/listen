import { join } from 'node:path'
import { app, BrowserWindow, nativeTheme, safeStorage } from 'electron'
import { APP_ID, APP_NAME, WINDOW_DEFAULTS } from '@shared/constants/app'
import { IPC_CHANNELS } from '@shared/constants/ipc'
import type { AppearanceMode } from '@shared/types/settings'
import { registerIpcHandlers } from './ipc/registerIpcHandlers'
import { AnswerGenerationService } from './services/ai/answerGenerationService'
import { SystemAudioService } from './services/audio/systemAudioService'
import { ContextService } from './services/context/contextService'
import { TranscriptEventBus } from './services/events/transcriptEventBus'
import { SessionManager } from './services/sessions/sessionManager'
import { CredentialStore } from './services/settings/credentialStore'
import { SettingsService } from './services/settings/settingsService'
import { CueDatabase } from './services/storage/database'
import { testDeepgramConnection } from './services/transcription/deepgramConnectionTest'
import { listTranscriptFixtures } from './services/transcription/transcriptFixtures'
import { TranscriptionManager } from './services/transcription/transcriptionManager'

let mainWindow: BrowserWindow | null = null
let database: CueDatabase | null = null
let sessionManager: SessionManager | null = null
let eventBus: TranscriptEventBus | null = null
let isQuitting = false

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload)
  }
}

function resolveIsDark(appearance: AppearanceMode): boolean {
  return appearance === 'dark' || (appearance === 'system' && nativeTheme.shouldUseDarkColors)
}

function syncWindowThemeOverlay(win: BrowserWindow | null, appearance: AppearanceMode): void {
  if (process.platform !== 'win32' || !win || win.isDestroyed()) return
  const isDark = resolveIsDark(appearance)
  if (typeof win.setTitleBarOverlay === 'function') {
    win.setTitleBarOverlay({
      color: '#00000000',
      symbolColor: isDark ? '#cbd5e1' : '#27272a',
      height: 44
    })
  }
  win.setBackgroundColor(isDark ? '#0c0e13' : '#f4f2ec')
}

function createWindow(initialAppearance: AppearanceMode): BrowserWindow {
  const isWindows = process.platform === 'win32'
  const isDark = resolveIsDark(initialAppearance)

  const win = new BrowserWindow({
    width: WINDOW_DEFAULTS.width,
    height: WINDOW_DEFAULTS.height,
    minWidth: WINDOW_DEFAULTS.minWidth,
    minHeight: WINDOW_DEFAULTS.minHeight,
    title: APP_NAME,
    show: false,
    backgroundColor: isDark ? '#0c0e13' : '#f4f2ec',
    titleBarStyle: isWindows ? 'hidden' : 'default',
    titleBarOverlay: isWindows
      ? {
          color: '#00000000',
          symbolColor: isDark ? '#cbd5e1' : '#27272a',
          height: 44
        }
      : undefined,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => {
    win.show()
  })

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null
    }
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void win.loadURL(rendererUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

app.setAppUserModelId(APP_ID)

app.whenReady().then(() => {
  const userDataDir = app.getPath('userData')
  const dbPath = join(userDataDir, 'cue.db')

  try {
    database = new CueDatabase(dbPath)
    database.recoverInterruptedSessions()
  } catch (error) {
    console.error('[sqlite] Failed to initialize CueDatabase:', error)
    throw error
  }
  const sqliteAvailable = true

  const settingsService = new SettingsService(database)
  const credentialStore = new CredentialStore(userDataDir, safeStorage)
  const contextService = new ContextService(database, {
    onContextChanged: (event) => sendToRenderer(IPC_CHANNELS.EVENT_CONTEXT_UPDATED, event)
  })
  const systemAudioService = new SystemAudioService(
    settingsService.getSettings().selectedSystemSourceId
  )
  systemAudioService.installDisplayMediaHandler()
  systemAudioService.registerIpcHandlers()
  eventBus = new TranscriptEventBus()

  const transcriptionManager = new TranscriptionManager(
    database,
    settingsService,
    credentialStore,
    eventBus,
    {
      onTranscriptEvent: (event) => sendToRenderer(IPC_CHANNELS.EVENT_TRANSCRIPT, event),
      onStatusesChange: (statuses) =>
        sendToRenderer(IPC_CHANNELS.EVENT_TRANSCRIPTION_STATUS, statuses)
    }
  )

  const answerGenerationService = new AnswerGenerationService({
    db: database,
    settingsService,
    credentialStore,
    contextService,
    getTranscriptEntries: (sessionId) => transcriptionManager.getSessionTranscriptEntries(sessionId),
    onStreamEvent: (event) => sendToRenderer(IPC_CHANNELS.EVENT_AI_STREAM, event)
  })

  sessionManager = new SessionManager(database, settingsService, eventBus, {
    onStateChange: (state) => sendToRenderer(IPC_CHANNELS.EVENT_SESSION_STATE, state),
    onSessionsListChange: (sessions) =>
      sendToRenderer(IPC_CHANNELS.EVENT_SESSIONS_LIST_UPDATED, sessions),
    onCaptureCommand: (command) => sendToRenderer(IPC_CHANNELS.EVENT_CAPTURE_COMMAND, command)
  })
  sessionManager.setTranscriptionHooks(transcriptionManager)
  sessionManager.setContextService(contextService)

  registerIpcHandlers({
    getMainWindow: () => mainWindow,
    settingsService,
    credentialStore,
    sessionManager,
    contextService,
    answerGenerationService,
    sqliteAvailable,
    onAppearanceChanged: (appearance) => syncWindowThemeOverlay(mainWindow, appearance),
    onSystemSourceChanged: (sourceId) => systemAudioService.selectSource(sourceId),
    onAudioChunk: (sessionId, source, pcm) =>
      transcriptionManager.handleAudioChunk(sessionId, source, pcm),
    onAudioSourceError: (sessionId, source, error, code) =>
      transcriptionManager.handleAudioSourceError(sessionId, source, error, code),
    testDeepgramConnection,
    getTranscriptionStatuses: () => transcriptionManager.getStatuses(),
    listTranscriptFixtures,
    injectTranscriptFixture: (sessionId, fixtureId) =>
      transcriptionManager.injectFixture(sessionId, fixtureId)
  })

  const initialAppearance = settingsService.getSettings().appearance
  mainWindow = createWindow(initialAppearance)

  nativeTheme.on('updated', () => {
    syncWindowThemeOverlay(mainWindow, settingsService.getSettings().appearance)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const initialAppearance = settingsService.getSettings().appearance
  mainWindow = createWindow(initialAppearance)

  nativeTheme.on('updated', () => {
    syncWindowThemeOverlay(mainWindow, settingsService.getSettings().appearance)
  })
    }
  })
})

app.on('before-quit', (event) => {
  if (isQuitting) return
  event.preventDefault()
  isQuitting = true

  void (async () => {
    try {
      await sessionManager?.handleAppQuit()
    } finally {
      eventBus?.removeAllListeners()
      database?.close()
      database = null
      app.quit()
    }
  })()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
