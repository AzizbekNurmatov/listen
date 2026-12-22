import { create } from 'zustand'
import { DEFAULT_APP_SETTINGS } from '@shared/constants/transcription'
import type { AppSettings, ConnectionTestResult, CredentialStatus } from '@shared/types/settings'

interface SettingsStore {
  settings: AppSettings
  credentialStatus: CredentialStatus
  loaded: boolean
  saving: boolean
  testingConnection: boolean
  connectionTestResult: ConnectionTestResult | null
  error: string | null
  load: () => Promise<void>
  applyExternalSettings: (settings: AppSettings) => void
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>
  saveApiKey: (apiKey: string) => Promise<void>
  deleteApiKey: () => Promise<void>
  testConnection: () => Promise<ConnectionTestResult>
  clearConnectionTest: () => void
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  settings: { ...DEFAULT_APP_SETTINGS },
  credentialStatus: {
    hasApiKey: false,
    encryptionAvailable: true,
    maskedHint: null,
    error: null
  },
  loaded: false,
  saving: false,
  testingConnection: false,
  connectionTestResult: null,
  error: null,

  load: async () => {
    const [settings, credentialStatus] = await Promise.all([
      window.cue.settings.get(),
      window.cue.credentials.getStatus()
    ])
    set({ settings, credentialStatus, loaded: true, error: null })
  },

  applyExternalSettings: (settings) => set({ settings }),

  updateSettings: async (partial) => {
    set({ saving: true, error: null })
    try {
      const updated = await window.cue.settings.update(partial)
      set({ settings: updated, saving: false })
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : 'Failed to save settings.'
      })
      throw error
    }
  },

  saveApiKey: async (apiKey) => {
    set({ saving: true, error: null, connectionTestResult: null })
    try {
      const status = await window.cue.credentials.setApiKey(apiKey)
      set({ credentialStatus: status, saving: false })
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : 'Failed to store API key.'
      })
      throw error
    }
  },

  deleteApiKey: async () => {
    set({ saving: true, error: null, connectionTestResult: null })
    try {
      const status = await window.cue.credentials.deleteApiKey()
      set({ credentialStatus: status, saving: false })
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : 'Failed to remove API key.'
      })
      throw error
    }
  },

  testConnection: async () => {
    set({ testingConnection: true, connectionTestResult: null })
    try {
      const result = await window.cue.credentials.testConnection()
      set({ testingConnection: false, connectionTestResult: result })
      return result
    } catch (error) {
      const fallback: ConnectionTestResult = {
        ok: false,
        latencyMs: null,
        message: error instanceof Error ? error.message : 'Connection test failed.',
        code: 'unknown'
      }
      set({ testingConnection: false, connectionTestResult: fallback })
      return fallback
    }
  },

  clearConnectionTest: () => set({ connectionTestResult: null })
}))
