import { useEffect } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AppShell } from '@/components/layout/AppShell'
import { ContextView } from '@/features/context/ContextView'
import { LiveSessionView } from '@/features/sessions/LiveSessionView'
import { SessionHistoryView } from '@/features/sessions/SessionHistoryView'
import { SettingsView } from '@/features/settings/SettingsView'
import { dualAudioCaptureManager } from '@/features/audio/dualAudioCaptureManager'
import { useAppStore } from '@/stores/useAppStore'
import { useAssistantStore } from '@/stores/useAssistantStore'
import { useContextStore } from '@/stores/useContextStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useSessionStore } from '@/stores/useSessionStore'
import { useTranscriptStore } from '@/stores/useTranscriptStore'

export function App() {
  const activeView = useAppStore((s) => s.activeView)
  const loadRuntimeInfo = useAppStore((s) => s.loadRuntimeInfo)
  const appearance = useSettingsStore((s) => s.settings.appearance)
  const loadSettings = useSettingsStore((s) => s.load)
  const applyExternalSettings = useSettingsStore((s) => s.applyExternalSettings)
  const loadSessions = useSessionStore((s) => s.loadInitial)
  const activeSessionId = useSessionStore((s) => s.activeSession.sessionId)
  const applyActiveState = useSessionStore((s) => s.applyActiveState)
  const applySessionsList = useSessionStore((s) => s.applySessionsList)
  const applyTranscriptEvent = useTranscriptStore((s) => s.applyEvent)
  const applyStatuses = useTranscriptStore((s) => s.applyStatuses)
  const loadStatuses = useTranscriptStore((s) => s.loadStatuses)
  const loadPersistentContext = useContextStore((s) => s.loadPersistent)
  const loadSessionContext = useContextStore((s) => s.loadSessionContext)
  const handleContextUpdatedEvent = useContextStore((s) => s.handleContextUpdatedEvent)
  const applyAiStreamEvent = useAssistantStore((s) => s.applyStreamEvent)
  const loadAnswers = useAssistantStore((s) => s.loadAnswers)
  const resetAssistantForSession = useAssistantStore((s) => s.resetForSession)
  const clearTranscript = useTranscriptStore((s) => s.clear)

  // Initial hydration + IPC event subscriptions
  useEffect(() => {
    void Promise.all([
      loadRuntimeInfo(),
      loadSettings(),
      loadSessions(),
      loadStatuses(),
      loadPersistentContext()
    ])

    const unsubscribers = [
      window.cue.events.onSessionState(applyActiveState),
      window.cue.events.onSessionsListUpdated(applySessionsList),
      window.cue.events.onSettingsUpdated(applyExternalSettings),
      window.cue.events.onTranscript(applyTranscriptEvent),
      window.cue.events.onTranscriptionStatus(applyStatuses),
      window.cue.events.onContextUpdated((event) => {
        void handleContextUpdatedEvent(event, useSessionStore.getState().activeSession.sessionId)
      }),
      window.cue.events.onAiStream(applyAiStreamEvent),
      window.cue.events.onCaptureCommand((command) => {
        if (command.action === 'start') {
          void dualAudioCaptureManager.startSessionCapture({
            sessionId: command.sessionId,
            enableMicrophone: command.enableMicrophone,
            enableSystemAudio: command.enableSystemAudio,
            selectedMicrophoneId: command.selectedMicrophoneId,
            selectedSystemSourceId: command.selectedSystemSourceId
          })
        } else {
          void dualAudioCaptureManager.stopAll()
        }
      })
    ]

    const handleBeforeUnload = () => {
      void dualAudioCaptureManager.stopAll()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      void dualAudioCaptureManager.stopAll()
      for (const unsub of unsubscribers) {
        unsub()
      }
    }
  }, [
    loadRuntimeInfo,
    loadSettings,
    loadSessions,
    loadStatuses,
    loadPersistentContext,
    handleContextUpdatedEvent,
    applyAiStreamEvent,
    applyActiveState,
    applySessionsList,
    applyExternalSettings,
    applyTranscriptEvent,
    applyStatuses
  ])

  useEffect(() => {
    void loadSessionContext(activeSessionId)
    void loadAnswers(activeSessionId)
    resetAssistantForSession()
    if (activeSessionId && useTranscriptStore.getState().sessionId !== activeSessionId) {
      clearTranscript()
    }
  }, [
    activeSessionId,
    loadSessionContext,
    loadAnswers,
    resetAssistantForSession,
    clearTranscript
  ])

  // Apply theme class to document root
  useEffect(() => {
    const root = document.documentElement
    const apply = (isDark: boolean) => {
      root.classList.toggle('dark', isDark)
      root.classList.toggle('light', !isDark)
    }

    if (appearance === 'system') {
      const media = window.matchMedia('(prefers-color-scheme: dark)')
      apply(media.matches)
      const listener = (event: MediaQueryListEvent) => apply(event.matches)
      media.addEventListener('change', listener)
      return () => media.removeEventListener('change', listener)
    }

    apply(appearance === 'dark')
    return undefined
  }, [appearance])

  return (
    <TooltipProvider delayDuration={300}>
      <AppShell>
        {activeView === 'live' && <LiveSessionView />}
        {activeView === 'context' && <ContextView />}
        {activeView === 'history' && <SessionHistoryView />}
        {activeView === 'settings' && <SettingsView />}
      </AppShell>
    </TooltipProvider>
  )
}
