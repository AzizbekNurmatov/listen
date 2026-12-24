import { create } from 'zustand'
import { DEFAULT_APP_SETTINGS } from '@shared/constants/transcription'
import type { AiConnectionTestResult } from '@shared/types/ai'
import type { AppSettings, ConnectionTestResult, CredentialStatus } from '@shared/types/settings'

interface SettingsStore {
  settings: AppSettings
  credentialStatus: CredentialStatus
  openAiCredentialStatus: CredentialStatus
  loaded: boolean
  saving: boolean
  testingConnection: boolean
  connectionTestResult: ConnectionTestResult | null
  testingOpenAiConnection: boolean
  openAiConnectionTestResult: AiConnectionTestResult | null
  error: string | null
  load: () => Promise<void>
  applyExternalSettings: (settings: AppSettings) => void
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>
  saveApiKey: (apiKey: string) => Promise<void>
  deleteApiKey: () => Promise<void>
  testConnection: () => Promise<ConnectionTestResult>
  clearConnectionTest: () => void
  saveOpenAiApiKey: (apiKey: string) => Promise<void>
  deleteOpenAiApiKey: () => Promise<void>
  testOpenAiConnection: () => Promise<AiConnectionTestResult>
  clearOpenAiConnectionTest: () => void
}

const EMPTY_CREDENTIAL_STATUS: CredentialStatus = {
  hasApiKey: false,
  encryptionAvailable: true,
  maskedHint: null,
  error: null
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: { ...DEFAULT_APP_SETTINGS },
  credentialStatus: { ...EMPTY_CREDENTIAL_STATUS },
  openAiCredentialStatus: { ...EMPTY_CREDENTIAL_STATUS },
  loaded: false,
  saving: false,
  testingConnection: false,
  connectionTestResult: null,
  testingOpenAiConnection: false,
  openAiConnectionTestResult: null,
  error: null,

  load: async () => {
    const [settings, credentialStatus, openAiCredentialStatus] = await Promise.all([
      window.cue.settings.get(),
      window.cue.credentials.getStatus(),
      window.cue.credentials.getOpenAiStatus()
    ])
    set({ settings, credentialStatus, openAiCredentialStatus, loaded: true, error: null })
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

  clearConnectionTest: () => set({ connectionTestResult: null }),

  saveOpenAiApiKey: async (apiKey) => {
    set({ saving: true, error: null, openAiConnectionTestResult: null })
    try {
      const status = await window.cue.credentials.setOpenAiApiKey(apiKey)
      set({ openAiCredentialStatus: status, saving: false })
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : 'Failed to store OpenAI API key.'
      })
      throw error
    }
  },

  deleteOpenAiApiKey: async () => {
    set({ saving: true, error: null, openAiConnectionTestResult: null })
    try {
      const status = await window.cue.credentials.deleteOpenAiApiKey()
      set({ openAiCredentialStatus: status, saving: false })
    } catch (error) {
      set({
        saving: false,
        error: error instanceof Error ? error.message : 'Failed to remove OpenAI API key.'
      })
      throw error
    }
  },

  testOpenAiConnection: async () => {
    set({ testingOpenAiConnection: true, openAiConnectionTestResult: null })
    try {
      const result = await window.cue.credentials.testOpenAiConnection()
      set({ testingOpenAiConnection: false, openAiConnectionTestResult: result })
      return result
    } catch (error) {
      const fallback: AiConnectionTestResult = {
        ok: false,
        provider: get().settings.mockAiMode ? 'mock' : 'openai',
        model: get().settings.openaiModel,
        latencyMs: null,
        message: error instanceof Error ? error.message : 'OpenAI connection test failed.',
        code: 'unknown'
      }
      set({ testingOpenAiConnection: false, openAiConnectionTestResult: fallback })
      return fallback
    }
  },

  clearOpenAiConnectionTest: () => set({ openAiConnectionTestResult: null })
}))
