import type { SessionStatus } from '@shared/types/session'

const ALLOWED_TRANSITIONS: Record<SessionStatus, readonly SessionStatus[]> = {
  idle: ['starting'],
  starting: ['active', 'paused', 'ending', 'error', 'idle'],
  active: ['paused', 'ending', 'error'],
  paused: ['starting', 'active', 'ending', 'error'],
  ending: ['completed', 'error', 'idle'],
  completed: ['starting', 'idle'],
  error: ['starting', 'ending', 'idle']
}

export function canTransitionSessionStatus(from: SessionStatus, to: SessionStatus): boolean {
  if (from === to) return true
  return ALLOWED_TRANSITIONS[from].includes(to)
}

export function assertSessionTransition(from: SessionStatus, to: SessionStatus): SessionStatus {
  if (!canTransitionSessionStatus(from, to)) {
    throw new Error(`Invalid session transition from "${from}" to "${to}"`)
  }
  return to
}

export function isSessionRunning(status: SessionStatus): boolean {
  return status === 'starting' || status === 'active' || status === 'paused' || status === 'ending'
}
