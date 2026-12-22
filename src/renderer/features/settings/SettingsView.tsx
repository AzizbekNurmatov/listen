import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  Trash2,
  Wifi
} from 'lucide-react'
import { SUPPORTED_LANGUAGES, TRANSCRIPTION_DEFAULTS } from '@shared/constants/transcription'
import type { AppearanceMode } from '@shared/types/settings'
import { useAppStore, type SettingsTab } from '@/stores/useAppStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

export function SettingsView() {
  const settingsTab = useAppStore((s) => s.settingsTab)
  const openSettingsTab = useAppStore((s) => s.openSettingsTab)
  const runtimeInfo = useAppStore((s) => s.runtimeInfo)

  const settings = useSettingsStore((s) => s.settings)
  const credentialStatus = useSettingsStore((s) => s.credentialStatus)
  const testingConnection = useSettingsStore((s) => s.testingConnection)
  const connectionTestResult = useSettingsStore((s) => s.connectionTestResult)
  const error = useSettingsStore((s) => s.error)
  const updateSettings = useSettingsStore((s) => s.updateSettings)
  const saveApiKey = useSettingsStore((s) => s.saveApiKey)
  const deleteApiKey = useSettingsStore((s) => s.deleteApiKey)
  const testConnection = useSettingsStore((s) => s.testConnection)

  const [apiKeyInput, setApiKeyInput] = useState('')
  const [apiKeyMessage, setApiKeyMessage] = useState<string | null>(null)
  const [sessionNameDraft, setSessionNameDraft] = useState(settings.defaultSessionNameTemplate)

  const handleSaveApiKey = async () => {
    const trimmed = apiKeyInput.trim()
    if (!trimmed) return
    setApiKeyMessage(null)
    try {
      await saveApiKey(trimmed)
      setApiKeyInput('')
      setApiKeyMessage('Deepgram API key encrypted and saved.')
    } catch (err) {
      setApiKeyMessage(err instanceof Error ? err.message : 'Failed to save API key.')
    }
  }

  const handleDeleteApiKey = async () => {
    setApiKeyMessage(null)
    await deleteApiKey()
    setApiKeyMessage('Deepgram API key removed.')
  }

  const handleSaveSessionTemplate = async () => {
    const trimmed = sessionNameDraft.trim()
    if (!trimmed) return
    await updateSettings({ defaultSessionNameTemplate: trimmed })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex h-11 shrink-0 items-center border-b border-border bg-surface/60 px-5">
        <h1 className="text-[13px] font-semibold tracking-tight">Settings</h1>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <div className="mx-auto max-w-2xl">
          <Tabs
            value={settingsTab}
            onValueChange={(value) => openSettingsTab(value as SettingsTab)}
          >
            <TabsList>
              <TabsTrigger value="transcription">Transcription &amp; API</TabsTrigger>
              <TabsTrigger value="audio">Audio &amp; Diagnostics</TabsTrigger>
              <TabsTrigger value="storage">Sessions &amp; Storage</TabsTrigger>
              <TabsTrigger value="appearance">Appearance</TabsTrigger>
            </TabsList>

            {/* Transcription & API */}
            <TabsContent value="transcription" className="space-y-5">
              {error && (
                <div className="rounded-md border border-danger/30 bg-danger-muted px-3 py-2 text-xs text-danger">
                  {error}
                </div>
              )}

              <div className="rounded-lg border border-border bg-surface p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-semibold flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-accent" />
                      Deepgram API Key
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Encrypted locally using OS credential storage (Electron safeStorage). Keys
                      stay inside the main process.
                    </p>
                  </div>
                  <Badge variant={credentialStatus.hasApiKey ? 'success' : 'neutral'}>
                    {credentialStatus.hasApiKey ? 'Configured' : 'Not set'}
                  </Badge>
                </div>

                {!credentialStatus.encryptionAvailable && (
                  <div className="flex items-start gap-2 rounded-md border border-danger/35 bg-danger-muted px-3 py-2 text-[11px] text-danger">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{credentialStatus.error}</span>
                  </div>
                )}

                {credentialStatus.hasApiKey && (
                  <div className="flex items-center justify-between rounded-md border border-border bg-surface-elevated px-3 py-2">
                    <span className="font-mono text-xs text-foreground">
                      {credentialStatus.maskedHint}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={testingConnection}
                        onClick={() => void testConnection()}
                      >
                        {testingConnection ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Wifi className="h-3 w-3" />
                        )}
                        Test Connection
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void handleDeleteApiKey()}
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Input
                    type="password"
                    autoComplete="off"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={
                      credentialStatus.hasApiKey
                        ? 'Enter new API key to replace…'
                        : 'Paste your Deepgram API key…'
                    }
                    disabled={!credentialStatus.encryptionAvailable}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSaveApiKey()
                    }}
                  />
                  <Button
                    disabled={!apiKeyInput.trim() || !credentialStatus.encryptionAvailable}
                    onClick={() => void handleSaveApiKey()}
                  >
                    Save Key
                  </Button>
                </div>

                {apiKeyMessage && (
                  <p className="text-[11px] text-muted-foreground">{apiKeyMessage}</p>
                )}

                {connectionTestResult && (
                  <div
                    className={`flex items-start gap-2 rounded-md border px-3 py-2 text-[11px] ${
                      connectionTestResult.ok
                        ? 'border-success/30 bg-success/10 text-success'
                        : 'border-danger/30 bg-danger-muted text-danger'
                    }`}
                  >
                    {connectionTestResult.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {connectionTestResult.message}
                      {connectionTestResult.latencyMs !== null && (
                        <span className="ml-1.5 font-mono opacity-80">
                          ({connectionTestResult.latencyMs}ms)
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Transcription language</Label>
                    <Select
                      value={settings.language}
                      onValueChange={(value) => void updateSettings({ language: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_LANGUAGES.map((lang) => (
                          <SelectItem key={lang.value} value={lang.value}>
                            {lang.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="endpointing-input">
                      Endpointing silence (ms)
                    </Label>
                    <Input
                      id="endpointing-input"
                      type="number"
                      min={TRANSCRIPTION_DEFAULTS.minEndpointingMs}
                      max={TRANSCRIPTION_DEFAULTS.maxEndpointingMs}
                      step={50}
                      value={settings.endpointingMs}
                      onChange={(e) => {
                        const value = Number(e.target.value)
                        if (
                          Number.isFinite(value) &&
                          value >= TRANSCRIPTION_DEFAULTS.minEndpointingMs &&
                          value <= TRANSCRIPTION_DEFAULTS.maxEndpointingMs
                        ) {
                          void updateSettings({ endpointingMs: Math.round(value) })
                        }
                      }}
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Deepgram Nova-3 default: {TRANSCRIPTION_DEFAULTS.defaultEndpointingMs}ms
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-warning/30 bg-warning/5 p-4 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Label className="text-foreground">Mock transcription mode</Label>
                    <Badge variant="warning">Testing Only</Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Simulates dual-source live transcription locally without a Deepgram API key.
                    Clearly marked in the UI and saved session records.
                  </p>
                </div>
                <Switch
                  checked={settings.mockTranscriptionMode}
                  onCheckedChange={(checked) =>
                    void updateSettings({ mockTranscriptionMode: checked })
                  }
                />
              </div>
            </TabsContent>

            {/* Audio & Diagnostics (upgraded in Commit 3) */}
            <TabsContent value="audio">
              <div className="rounded-lg border border-border bg-surface p-5 text-xs text-muted-foreground">
                Audio capture device selection and live diagnostics panel are being enabled.
              </div>
            </TabsContent>

            {/* Sessions & Storage */}
            <TabsContent value="storage" className="space-y-4">
              <div className="rounded-lg border border-border bg-surface p-4 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <Label>Retain finalized transcripts</Label>
                  <p className="text-[11px] text-muted-foreground">
                    When disabled, sessions are still logged as metadata, but transcript entries are
                    discarded when the session ends.
                  </p>
                </div>
                <Switch
                  checked={settings.retainTranscripts}
                  onCheckedChange={(checked) =>
                    void updateSettings({ retainTranscripts: checked })
                  }
                />
              </div>

              <div className="rounded-lg border border-border bg-surface p-4 space-y-2">
                <Label htmlFor="session-name-template">Default session naming template</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="session-name-template"
                    value={sessionNameDraft}
                    onChange={(e) => setSessionNameDraft(e.target.value)}
                    onBlur={() => void handleSaveSessionTemplate()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSaveSessionTemplate()
                    }}
                  />
                  <Button
                    variant="secondary"
                    onClick={() => void handleSaveSessionTemplate()}
                    disabled={sessionNameDraft.trim() === settings.defaultSessionNameTemplate}
                  >
                    Save
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Available placeholders: <code className="font-mono">{'{date}'}</code> and{' '}
                  <code className="font-mono">{'{time}'}</code>
                </p>
              </div>

              <div className="rounded-lg border border-border bg-surface p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <Database className="h-3.5 w-3.5 text-muted-foreground" />
                  Local SQLite Database
                </div>
                <p className="font-mono text-[11px] text-muted-foreground break-all">
                  {runtimeInfo?.databasePath ?? 'Loading…'}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Runtime data stays in your OS userData directory, never in the source repository.
                </p>
              </div>
            </TabsContent>

            {/* Appearance */}
            <TabsContent value="appearance" className="space-y-4">
              <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                <div>
                  <Label>Theme</Label>
                  <p className="text-[11px] text-muted-foreground">
                    Dark charcoal theme is enabled by default.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['dark', 'light', 'system'] as AppearanceMode[]).map((mode) => {
                    const active = settings.appearance === mode
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => void updateSettings({ appearance: mode })}
                        className={`rounded-md border px-3 py-2 text-xs font-medium capitalize transition-colors cursor-pointer ${
                          active
                            ? 'border-accent bg-accent-muted text-foreground'
                            : 'border-border bg-surface-elevated text-muted-foreground hover:border-border-strong hover:text-foreground'
                        }`}
                      >
                        {mode}
                      </button>
                    )
                  })}
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}
