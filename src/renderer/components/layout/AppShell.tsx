import { History, Layers, Moon, Radio, Settings, ShieldCheck, Sun } from 'lucide-react'
import { useSyncExternalStore, type ReactNode } from 'react'
import { APP_NAME } from '@shared/constants/app'
import { cn } from '@/lib/utils'
import { useAppStore, type ActiveView } from '@/stores/useAppStore'
import { useSessionStore } from '@/stores/useSessionStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { Badge } from '@/components/ui/badge'

const NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: typeof Radio }> = [
  { id: 'live', label: 'Live Session', icon: Radio },
  { id: 'context', label: 'Context', icon: Layers },
  { id: 'history', label: 'Session History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings }
]

const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)'

function subscribeSystemTheme(callback: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const media = window.matchMedia(DARK_MEDIA_QUERY)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true
  return window.matchMedia(DARK_MEDIA_QUERY).matches
}

export function AppShell({ children }: { children: ReactNode }) {
  const activeView = useAppStore((s) => s.activeView)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const sessionStatus = useSessionStore((s) => s.activeSession.status)
  const mockMode = useSettingsStore((s) => s.settings.mockTranscriptionMode)
  const mockAiMode = useSettingsStore((s) => s.settings.mockAiMode)
  const appearance = useSettingsStore((s) => s.settings.appearance)
  const updateSettings = useSettingsStore((s) => s.updateSettings)

  const systemPrefersDark = useSyncExternalStore(
    subscribeSystemTheme,
    getSystemPrefersDark,
    () => true
  )
  const isDark = appearance === 'dark' || (appearance === 'system' && systemPrefersDark)

  const isSessionLive = sessionStatus === 'active' || sessionStatus === 'starting'
  const isSessionPaused = sessionStatus === 'paused'

  return (
    <div className="flex h-full w-full flex-col overflow-hidden app-canvas text-foreground">
      {/* Frameless Floating Top Header */}
      <header className="titlebar-drag flex h-[44px] shrink-0 items-center justify-between bg-transparent px-4 pr-36">
        <div className="flex items-center gap-2.5">
          <div className="flex h-6.5 w-6.5 items-center justify-center rounded-xl bg-gradient-to-br from-interviewer via-accent to-accent-hover shadow-[var(--shadow-btn-primary)]">
            <span className="h-2 w-2 rounded-full bg-white shadow-xs" />
          </div>
          <span className="text-[13.5px] font-semibold tracking-tight text-foreground">
            {APP_NAME}
          </span>
          {mockMode && (
            <Badge variant="warning" className="titlebar-no-drag ml-1">
              Mock Audio
            </Badge>
          )}
          {mockAiMode && (
            <Badge variant="warning" className="titlebar-no-drag">
              Mock AI
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(isSessionLive || isSessionPaused) && (
            <button
              type="button"
              onClick={() => setActiveView('live')}
              className="titlebar-no-drag flex items-center gap-1.5 rounded-full glass-pill px-3 py-1 text-[11px] font-medium text-foreground transition-all hover:bg-surface-hover cursor-pointer"
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  isSessionLive ? 'bg-success animate-pulse' : 'bg-warning'
                )}
              />
              <span>{isSessionPaused ? 'Session paused' : 'Session active'}</span>
            </button>
          )}

          {/* Tactile Pill Theme Switcher */}
          <div
            className="titlebar-no-drag inline-flex items-center gap-0.5 rounded-full p-0.5 segmented-track"
            role="group"
            aria-label="Theme mode"
          >
            <button
              type="button"
              onClick={() => void updateSettings({ appearance: 'light' })}
              aria-label="Switch to light mode"
              aria-pressed={!isDark}
              title="Light mode"
              className={cn(
                'inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[10.5px] font-medium transition-all cursor-pointer',
                !isDark
                  ? 'segmented-item-active text-foreground'
                  : 'border border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              <Sun className="h-3 w-3" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => void updateSettings({ appearance: 'dark' })}
              aria-label="Switch to dark mode"
              aria-pressed={isDark}
              title="Dark mode"
              className={cn(
                'inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[10.5px] font-medium transition-all cursor-pointer',
                isDark
                  ? 'segmented-item-active text-foreground'
                  : 'border border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              <Moon className="h-3 w-3" />
              <span>Dark</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Inset Floating Workspace */}
      <div className="flex min-h-0 flex-1 gap-3.5 overflow-hidden px-3.5 pb-3.5 pt-1">
        {/* Floating Inset Sidebar */}
        <aside className="flex w-[220px] shrink-0 flex-col rounded-[24px] glass-panel p-3">
          <p className="px-3 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/75">
            Workspace
          </p>

          <nav className="flex flex-col gap-1" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const active = activeView === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={cn(
                    'flex h-10 w-full items-center gap-3 rounded-2xl px-2.5 text-[12.5px] font-medium transition-all duration-150 cursor-pointer',
                    active
                      ? 'nav-item-active text-foreground'
                      : 'border border-transparent text-muted-foreground hover:bg-surface-hover/65 hover:text-foreground'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-xl transition-colors',
                      active
                        ? 'bg-accent/15 text-accent'
                        : 'bg-muted/70 text-muted-foreground'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate">{item.label}</span>
                  {item.id === 'live' && (isSessionLive || isSessionPaused) && (
                    <span
                      className={cn(
                        'ml-auto h-1.5 w-1.5 rounded-full',
                        isSessionLive ? 'bg-success animate-pulse' : 'bg-warning'
                      )}
                    />
                  )}
                </button>
              )
            })}
          </nav>

          <div className="mt-auto rounded-2xl glass-card p-3 flex items-start gap-2.5">
            <ShieldCheck className="h-3.5 w-3.5 text-interviewer shrink-0 mt-0.5" />
            <p className="text-[11px] leading-snug text-muted-foreground">
              Local-first storage. Raw audio never hits disk.
            </p>
          </div>
        </aside>

        {/* Main Stage */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-transparent">
          {children}
        </main>
      </div>
    </div>
  )
}
