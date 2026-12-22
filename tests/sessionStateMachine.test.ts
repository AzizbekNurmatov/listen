import { describe, expect, it } from 'vitest'
import {
  assertSessionTransition,
  canTransitionSessionStatus,
  isSessionRunning
} from '@main/services/sessions/sessionStateMachine'

describe('sessionStateMachine', () => {
  it('allows valid lifecycle transitions', () => {
    expect(canTransitionSessionStatus('idle', 'starting')).toBe(true)
    expect(canTransitionSessionStatus('starting', 'active')).toBe(true)
    expect(canTransitionSessionStatus('starting', 'paused')).toBe(true)
    expect(canTransitionSessionStatus('active', 'paused')).toBe(true)
    expect(canTransitionSessionStatus('paused', 'starting')).toBe(true)
    expect(canTransitionSessionStatus('paused', 'active')).toBe(true)
    expect(canTransitionSessionStatus('active', 'ending')).toBe(true)
    expect(canTransitionSessionStatus('ending', 'completed')).toBe(true)
    expect(canTransitionSessionStatus('completed', 'starting')).toBe(true)
    expect(canTransitionSessionStatus('error', 'starting')).toBe(true)
  })

  it('rejects illegal lifecycle transitions', () => {
    expect(canTransitionSessionStatus('idle', 'active')).toBe(false)
    expect(canTransitionSessionStatus('idle', 'paused')).toBe(false)
    expect(canTransitionSessionStatus('completed', 'paused')).toBe(false)
    expect(canTransitionSessionStatus('completed', 'active')).toBe(false)
    expect(() => assertSessionTransition('idle', 'paused')).toThrow(/Invalid session transition/)
  })

  it('classifies running states accurately', () => {
    expect(isSessionRunning('idle')).toBe(false)
    expect(isSessionRunning('completed')).toBe(false)
    expect(isSessionRunning('error')).toBe(false)
    expect(isSessionRunning('starting')).toBe(true)
    expect(isSessionRunning('active')).toBe(true)
    expect(isSessionRunning('paused')).toBe(true)
    expect(isSessionRunning('ending')).toBe(true)
  })
})
