import { create } from 'zustand'
import type { AppRuntimeInfo } from '@shared/types/settings'

export type ActiveView = 'live' | 'context' | 'history' | 'settings'
export type SettingsTab = 'transcription' | 'ai' | 'audio' | 'storage' | 'appearance'

interface AppStore {
  activeView: ActiveView
  settingsTab: SettingsTab
  assistantPanelOpen: boolean
  sessionInfoExpanded: boolean
  runtimeInfo: AppRuntimeInfo | null
  setActiveView: (view: ActiveView) => void
  openSettingsTab: (tab: SettingsTab) => void
  setAssistantPanelOpen: (open: boolean) => void
  setSessionInfoExpanded: (expanded: boolean) => void
  loadRuntimeInfo: () => Promise<void>
}

export const useAppStore = create<AppStore>((set) => ({
  activeView: 'live',
  settingsTab: 'transcription',
  assistantPanelOpen: true,
  sessionInfoExpanded: true,
  runtimeInfo: null,
  setActiveView: (view) => set({ activeView: view }),
  openSettingsTab: (tab) => set({ activeView: 'settings', settingsTab: tab }),
  setAssistantPanelOpen: (open) => set({ assistantPanelOpen: open }),
  setSessionInfoExpanded: (expanded) => set({ sessionInfoExpanded: expanded }),
  loadRuntimeInfo: async () => {
    const info = await window.cue.getAppInfo()
    set({ runtimeInfo: info })
  }
}))
