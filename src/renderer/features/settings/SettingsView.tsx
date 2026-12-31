import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  Monitor,
  Moon,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Wifi
} from 'lucide-react'
import {
  ANSWER_LENGTH_ORDER,
  ANSWER_LENGTH_PRESETS,
  OPENAI_MODEL_SUGGESTIONS
} from '@shared/constants/ai'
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
import { AudioDiagnosticsPanel } from '@/features/audio/AudioDiagnosticsPanel'

export function SettingsView() {
  const settingsTab = useAppStore((s) => s.settingsTab)
  const openSettingsTab = useAppStore((s) => s.openSettingsTab)
  const runtimeInfo = useAppStore((s) => s.runtimeInfo)

  const settings = useSettingsStore((s) => s.settings)
  const credentialStatus = useSettingsStore((s) => s.credentialStatus)
  const openAiCredentialStatus = useSettingsStore((s) => s.openAiCredentialStatus)
  const testingConnection = useSettingsStore((s) => s.testingConnection)
  const connectionTestResult = useSettingsStore((s) => s.connectionTestResult)
  const testingOpenAiConnection = useSettingsStore((s) => s.testingOpenAiConnection)
  const openAiConnectionTestResult = useSettingsStore((s) => s.openAiConnectionTestResult)
  const error = useSettingsStore((s) => s.error)
  const updateSettings = useSettingsStore((s) => s.updateSettings)
  const saveApiKey = useSettingsStore((s) => s.saveApiKey)
  const deleteApiKey = useSettingsStore((s) => s.deleteApiKey)
  const testConnection = useSettingsStore((s) => s.testConnection)
  const saveOpenAiApiKey = useSettingsStore((s) => s.saveOpenAiApiKey)
  const deleteOpenAiApiKey = useSettingsStore((s) => s.deleteOpenAiApiKey)
  const testOpenAiConnection = useSettingsStore((s) => s.testOpenAiConnection)

  const [apiKeyInput, setApiKeyInput] = useState('')
  const [apiKeyMessage, setApiKeyMessage] = useState<string | null>(null)
  const [openAiKeyInput, setOpenAiKeyInput] = useState('')
  const [openAiKeyMessage, setOpenAiKeyMessage] = useState<string | null>(null)
  const [customModelDraft, setCustomModelDraft] = useState<string | null>(null)
  const [sessionNameDraft, setSessionNameDraft] = useState(settings.defaultSessionNameTemplate)

  const isPresetModel = OPENAI_MODEL_SUGGESTIONS.some((m) => m.id === settings.openaiModel)
  const displayedModelDraft = customModelDraft ?? settings.openaiModel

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

  const handleSaveOpenAiKey = async () => {
    const trimmed = openAiKeyInput.trim()
    if (!trimmed) return
    setOpenAiKeyMessage(null)
    try {
      await saveOpenAiApiKey(trimmed)
      setOpenAiKeyInput('')
      setOpenAiKeyMessage('OpenAI API key encrypted and saved.')
    } catch (err) {
      setOpenAiKeyMessage(err instanceof Error ? err.message : 'Failed to save OpenAI API key.')
    }
  }

  const handleDeleteOpenAiKey = async () => {
    setOpenAiKeyMessage(null)
    await deleteOpenAiApiKey()
    setOpenAiKeyMessage('OpenAI API key removed.')
  }

  const handleSaveCustomModel = async () => {
    const trimmed = displayedModelDraft.trim()
    if (!trimmed) return
    await updateSettings({ openaiModel: trimmed })
    setCustomModelDraft(null)
  }

  const handleSaveSessionTemplate = async () => {
    const trimmed = sessionNameDraft.trim()
    if (!trimmed) return
    await updateSettings({ defaultSessionNameTemplate: trimmed })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <header className="flex shrink-0 items-center justify-between rounded-[20px] glass-panel px-5 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-6.5 w-6.5 items-center justify-center rounded-xl bg-accent/14 text-accent">
            <Settings className="h-3.5 w-3.5" />
          </span>
          <h1 className="text-[14px] font-semibold tracking-tight">Settings</h1>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1 pb-2">
        <div className="mx-auto max-w-2xl">
          <Tabs
            value={settingsTab}
            onValueChange={(value) => openSettingsTab(value as SettingsTab)}
          >
            <TabsList>
              <TabsTrigger value="transcription">Transcription &amp; API</TabsTrigger>
              <TabsTrigger value="ai">AI Generation</TabsTrigger>
              <TabsTrigger value="audio">Audio &amp; Diagnostics</TabsTrigger>
              <TabsTrigger value="storage">Sessions &amp; Storage</TabsTrigger>
              <TabsTrigger value="appearance">Appearance</TabsTrigger>
            </TabsList>

            {/* Transcription & API */}
            <TabsContent value="transcription" className="space-y-5">
              {error && (
                <div className="rounded-xl border border-danger/25 bg-danger-muted px-3.5 py-2.5 text-xs text-danger">
                  {error}
                </div>
              )}

              <div className="rounded-[22px] glass-panel p-5 space-y-3.5">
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
                  <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-muted px-3 py-2 text-[11px] text-danger">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{credentialStatus.error}</span>
                  </div>
                )}

                {credentialStatus.hasApiKey && (
                  <div className="flex items-center justify-between rounded-2xl glass-card px-3.5 py-2.5">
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
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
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

              <div className="rounded-[22px] glass-panel p-5 space-y-4">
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

              <div className="rounded-[22px] glass-panel border-warning/35 bg-[linear-gradient(135deg,rgba(245,158,11,0.10)_0%,var(--glass-panel-bg)_75%)] p-5 flex items-center justify-between gap-4">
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

            {/* AI Generation */}
            <TabsContent value="ai" className="space-y-5">
              {error && (
                <div className="rounded-xl border border-danger/25 bg-danger-muted px-3.5 py-2.5 text-xs text-danger">
                  {error}
                </div>
              )}

              <div className="rounded-[22px] glass-panel p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-semibold flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-accent" />
                      OpenAI API Key
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Stored independently from Deepgram and encrypted via Electron safeStorage.
                      Only relevant context and recent transcript excerpts are sent during manual
                      answer generation.
                    </p>
                  </div>
                  <Badge
                    variant={
                      settings.mockAiMode
                        ? 'warning'
                        : openAiCredentialStatus.hasApiKey
                          ? 'success'
                          : 'neutral'
                    }
                  >
                    {settings.mockAiMode
                      ? 'Mock AI Active'
                      : openAiCredentialStatus.hasApiKey
                        ? 'Configured'
                        : 'Not set'}
                  </Badge>
                </div>

                {!openAiCredentialStatus.encryptionAvailable && (
                  <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-muted px-3 py-2 text-[11px] text-danger">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{openAiCredentialStatus.error}</span>
                  </div>
                )}

                {openAiCredentialStatus.hasApiKey && (
                  <div className="flex items-center justify-between rounded-2xl glass-card px-3.5 py-2.5">
                    <span className="font-mono text-xs text-foreground">
                      {openAiCredentialStatus.maskedHint}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={testingOpenAiConnection}
                        onClick={() => void testOpenAiConnection()}
                      >
                        {testingOpenAiConnection ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Wifi className="h-3 w-3" />
                        )}
                        Test Connection
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void handleDeleteOpenAiKey()}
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
                    value={openAiKeyInput}
                    onChange={(e) => setOpenAiKeyInput(e.target.value)}
                    placeholder={
                      openAiCredentialStatus.hasApiKey
                        ? 'Enter new OpenAI API key to replace…'
                        : 'Paste your OpenAI API key (sk-…)…'
                    }
                    disabled={!openAiCredentialStatus.encryptionAvailable}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSaveOpenAiKey()
                    }}
                  />
                  <Button
                    disabled={!openAiKeyInput.trim() || !openAiCredentialStatus.encryptionAvailable}
                    onClick={() => void handleSaveOpenAiKey()}
                  >
                    Save Key
                  </Button>
                </div>

                {openAiKeyMessage && (
                  <p className="text-[11px] text-muted-foreground">{openAiKeyMessage}</p>
                )}

                {!openAiCredentialStatus.hasApiKey && (
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={testingOpenAiConnection}
                      onClick={() => void testOpenAiConnection()}
                    >
                      {testingOpenAiConnection ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Wifi className="h-3 w-3" />
                      )}
                      Test Connection
                    </Button>
                  </div>
                )}

                {openAiConnectionTestResult && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                      openAiConnectionTestResult.ok
                        ? 'border-success/30 bg-success/10 text-success'
                        : 'border-danger/30 bg-danger-muted text-danger'
                    }`}
                  >
                    {openAiConnectionTestResult.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {openAiConnectionTestResult.message}
                      {openAiConnectionTestResult.latencyMs !== null && (
                        <span className="ml-1.5 font-mono opacity-80">
                          ({openAiConnectionTestResult.latencyMs}ms)
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-[22px] glass-panel p-5 space-y-4">
                <div className="space-y-1.5">
                  <Label>OpenAI Model</Label>
                  <Select
                    value={isPresetModel ? settings.openaiModel : '__custom__'}
                    onValueChange={(value) => {
                      if (value !== '__custom__') {
                        setCustomModelDraft(null)
                        void updateSettings({ openaiModel: value })
                      } else if (!customModelDraft) {
                        setCustomModelDraft(settings.openaiModel)
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {OPENAI_MODEL_SUGGESTIONS.map((model) => (
                        <SelectItem key={model.id} value={model.id}>
                          {model.label} ({model.id})
                        </SelectItem>
                      ))}
                      <SelectItem value="__custom__">Custom model ID…</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[10px] text-muted-foreground">
                    {OPENAI_MODEL_SUGGESTIONS.find((m) => m.id === settings.openaiModel)
                      ?.description ?? 'Using a custom OpenAI model identifier.'}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="custom-openai-model">Model identifier (editable)</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="custom-openai-model"
                      className="font-mono"
                      value={displayedModelDraft}
                      onChange={(e) => setCustomModelDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleSaveCustomModel()
                      }}
                      placeholder="e.g., gpt-4.1-mini"
                    />
                    <Button
                      variant="secondary"
                      disabled={
                        !displayedModelDraft.trim() ||
                        displayedModelDraft.trim() === settings.openaiModel
                      }
                      onClick={() => void handleSaveCustomModel()}
                    >
                      Apply
                    </Button>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <Label>Default answer length</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {ANSWER_LENGTH_ORDER.map((presetId) => {
                      const preset = ANSWER_LENGTH_PRESETS[presetId]
                      const active = settings.defaultAnswerLength === presetId
                      return (
                        <button
                          key={presetId}
                          type="button"
                          onClick={() => void updateSettings({ defaultAnswerLength: presetId })}
                          className={`rounded-2xl border px-3.5 py-3 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-accent/45 bg-accent-muted text-foreground shadow-[var(--shadow-control)]'
                              : 'glass-card text-muted-foreground hover:border-border-strong hover:text-foreground'
                          }`}
                        >
                          <p className="text-xs font-medium">{preset.label}</p>
                          <p className="text-[10px] opacity-80">{preset.durationRange}</p>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div className="rounded-[22px] glass-panel border-warning/35 bg-[linear-gradient(135deg,rgba(245,158,11,0.10)_0%,var(--glass-panel-bg)_75%)] p-5 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Label className="text-foreground">Mock AI mode</Label>
                    <Badge variant="warning">Testing Only</Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Simulates streamed answers locally without an OpenAI API key. Real OpenAI
                    requests never fall back to mock mode when they fail.
                  </p>
                </div>
                <Switch
                  checked={settings.mockAiMode}
                  onCheckedChange={(checked) => void updateSettings({ mockAiMode: checked })}
                />
              </div>
            </TabsContent>

            {/* Audio & Diagnostics */}
            <TabsContent value="audio">
              <AudioDiagnosticsPanel />
            </TabsContent>

            {/* Sessions & Storage */}
            <TabsContent value="storage" className="space-y-4">
              <div className="rounded-[22px] glass-panel p-5 flex items-center justify-between gap-4">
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

              <div className="rounded-[22px] glass-panel p-5 space-y-2">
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

              <div className="rounded-[22px] glass-panel p-5 space-y-1.5">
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
              <div className="rounded-[22px] glass-panel p-5 space-y-3.5">
                <div>
                  <Label>Theme</Label>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Switch between warm pearl light glass, smoked graphite dark glass, or your OS preference.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {([
                    { mode: 'light' as AppearanceMode, label: 'Light', icon: Sun },
                    { mode: 'dark' as AppearanceMode, label: 'Dark', icon: Moon },
                    { mode: 'system' as AppearanceMode, label: 'System', icon: Monitor }
                  ]).map(({ mode, label, icon: ModeIcon }) => {
                    const active = settings.appearance === mode
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => void updateSettings({ appearance: mode })}
                        className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-3.5 py-4 text-xs font-medium transition-all cursor-pointer ${
                          active
                            ? 'border-accent/45 bg-accent-muted text-foreground shadow-[var(--shadow-control)]'
                            : 'glass-card text-muted-foreground hover:border-border-strong hover:text-foreground'
                        }`}
                      >
                        <ModeIcon className={`h-4 w-4 ${active ? 'text-accent' : ''}`} />
                        <span>{label}</span>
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
