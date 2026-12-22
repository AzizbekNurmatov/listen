import { useEffect, useState } from 'react'
import { APP_NAME } from '@shared/constants/app'
import type { AppInfo } from '../preload/types'

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)

  useEffect(() => {
    void window.cue.getAppInfo().then(setInfo)
  }, [])

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      <header className="titlebar-drag flex h-[38px] shrink-0 items-center border-b border-border bg-surface px-4">
        <span className="text-[13px] font-semibold tracking-tight">{APP_NAME}</span>
      </header>
      <main className="flex flex-1 items-center justify-center p-8">
        <div className="max-w-sm border border-border bg-surface p-5">
          <h1 className="text-sm font-medium">{APP_NAME} desktop foundation ready</h1>
          {info ? (
            <dl className="mt-3 space-y-1 text-xs text-muted-foreground font-mono">
              <div className="flex justify-between gap-4">
                <dt>Electron</dt>
                <dd>{info.electronVersion}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>Node</dt>
                <dd>{info.nodeVersion}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>node:sqlite</dt>
                <dd>{info.sqliteAvailable ? 'available' : 'unavailable'}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">Loading runtime status…</p>
          )}
        </div>
      </main>
    </div>
  )
}
