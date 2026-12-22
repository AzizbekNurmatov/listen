import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { app, BrowserWindow, ipcMain } from 'electron'
import { APP_ID, APP_NAME, APP_VERSION, WINDOW_DEFAULTS } from '@shared/constants/app'
import type { AppInfo } from '../preload/types'

let mainWindow: BrowserWindow | null = null

function checkSqliteAvailable(): boolean {
  try {
    const db = new DatabaseSync(':memory:')
    db.exec('SELECT 1')
    db.close()
    return true
  } catch (error) {
    console.error('[sqlite] Failed to initialize node:sqlite:', error)
    return false
  }
}

function createWindow(): BrowserWindow {
  const isWindows = process.platform === 'win32'

  const win = new BrowserWindow({
    width: WINDOW_DEFAULTS.width,
    height: WINDOW_DEFAULTS.height,
    minWidth: WINDOW_DEFAULTS.minWidth,
    minHeight: WINDOW_DEFAULTS.minHeight,
    title: APP_NAME,
    show: false,
    backgroundColor: WINDOW_DEFAULTS.backgroundColor,
    titleBarStyle: isWindows ? 'hidden' : 'default',
    titleBarOverlay: isWindows
      ? {
          color: '#111215',
          symbolColor: '#8A8F98',
          height: 38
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
  const sqliteAvailable = checkSqliteAvailable()

  ipcMain.handle('app:get-info', (): AppInfo => ({
    name: APP_NAME,
    version: APP_VERSION,
    platform: process.platform,
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
    sqliteAvailable
  }))

  mainWindow = createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
