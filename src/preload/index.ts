import { contextBridge, ipcRenderer } from 'electron'
import type { AppInfo, CueBridge } from './types'

const bridge: CueBridge = {
  getAppInfo: () => ipcRenderer.invoke('app:get-info') as Promise<AppInfo>
}

contextBridge.exposeInMainWorld('cue', bridge)
