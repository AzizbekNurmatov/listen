export interface AppInfo {
  name: string
  version: string
  platform: string
  electronVersion: string
  nodeVersion: string
  sqliteAvailable: boolean
}

export interface CueBridge {
  getAppInfo: () => Promise<AppInfo>
}

declare global {
  interface Window {
    cue: CueBridge
  }
}
