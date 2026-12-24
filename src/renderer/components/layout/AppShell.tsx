import { Radio, History, Settings, Layers } from 'lucide-react'
import type { ReactNode } from 'react'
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

export function AppShell({ children }: { children: ReactNode }) {
  const activeView = useAppStore((s) => s.activeView)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const sessionStatus = useSessionStore((s) => s.activeSession.status)
  const mockMode = useSettingsStore((s) => s.settings.mockTranscriptionMode)
  const mockAiMode = useSettingsStore((s) => s.settings.mockAiMode)

  const isSessionLive = sessionStatus === 'active' || sessionStatus === 'starting'
  const isSessionPaused = sessionStatus === 'paused'

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-background text-foreground">
      {/* Titlebar */}
      <header className="titlebar-drag flex h-[38px] shrink-0 items-center justify-between border-b border-border bg-surface px-3 pr-36">
        <div className="flex items-center gap-2">
          <div className="flex h-5 w-5 items-center justify-center rounded bg-accent/15 text-accent">
            <span className="h-2 w-2 rounded-full bg-accent" />
          </div>
          <span className="text-[13px] font-semibold tracking-tight">{APP_NAME}</span>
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
              className="titlebar-no-drag flex items-center gap-1.5 rounded border border-border bg-surface-elevated px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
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
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="flex w-[188px] shrink-0 flex-col border-r border-border bg-surface px-2 py-3">
          <nav className="flex flex-col gap-0.5" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const active = activeView === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={cn(
                    'flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-xs font-medium transition-colors cursor-pointer',
                    active
                      ? 'bg-surface-elevated text-foreground border border-border'
                      : 'border border-transparent text-muted-foreground hover:bg-surface-hover hover:text-foreground'
                  )}
                >
                  <Icon
                    className={cn('h-3.5 w-3.5 shrink-0', active ? 'text-accent' : 'opacity-80')}
                  />
                  <span className="truncate">{item.label}</span>
                  {item.id === 'live' && (isSessionLive || isSessionPaused) && (
                    <span
                      className={cn(
                        'ml-auto h-1.5 w-1.5 rounded-full',
                        isSessionLive ? 'bg-success' : 'bg-warning'
                      )}
                    />
                  )}
                </button>
              )
            })}
          </nav>

          <div className="mt-auto border-t border-border pt-3 px-2">
            <p className="text-[10px] text-muted-foreground/70 leading-relaxed">
              Local-first storage. Raw audio is never recorded.
            </p>
          </div>
        </aside>

        {/* View Content */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</main>
      </div>
    </div>
  )
}
