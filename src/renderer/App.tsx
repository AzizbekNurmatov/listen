import { useEffect } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AppShell } from '@/components/layout/AppShell'
import { LiveSessionView } from '@/features/sessions/LiveSessionView'
import { SessionHistoryView } from '@/features/sessions/SessionHistoryView'
import { SettingsView } from '@/features/settings/SettingsView'
import { dualAudioCaptureManager } from '@/features/audio/dualAudioCaptureManager'
import { useAppStore } from '@/stores/useAppStore'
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
  const applyActiveState = useSessionStore((s) => s.applyActiveState)
  const applySessionsList = useSessionStore((s) => s.applySessionsList)
  const applyTranscriptEvent = useTranscriptStore((s) => s.applyEvent)
  const applyStatuses = useTranscriptStore((s) => s.applyStatuses)
  const loadStatuses = useTranscriptStore((s) => s.loadStatuses)

  // Initial hydration + IPC event subscriptions
  useEffect(() => {
    void Promise.all([loadRuntimeInfo(), loadSettings(), loadSessions(), loadStatuses()])

    const unsubscribers = [
      window.cue.events.onSessionState(applyActiveState),
      window.cue.events.onSessionsListUpdated(applySessionsList),
      window.cue.events.onSettingsUpdated(applyExternalSettings),
      window.cue.events.onTranscript(applyTranscriptEvent),
      window.cue.events.onTranscriptionStatus(applyStatuses),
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
    applyActiveState,
    applySessionsList,
    applyExternalSettings,
    applyTranscriptEvent,
    applyStatuses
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
        {activeView === 'history' && <SessionHistoryView />}
        {activeView === 'settings' && <SettingsView />}
      </AppShell>
    </TooltipProvider>
  )
}
