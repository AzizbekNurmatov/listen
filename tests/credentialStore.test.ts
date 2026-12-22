import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CredentialStore, type SafeStorageAdapter } from '@main/services/settings/credentialStore'

function createMockSafeStorage(available: boolean): SafeStorageAdapter {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (text) => Buffer.from(`enc:${text}`, 'utf8'),
    decryptString: (buf) => buf.toString('utf8').replace(/^enc:/, '')
  }
}

describe('CredentialStore', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cue-cred-test-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('encrypts, masks, retrieves, and deletes API key when safeStorage is available', () => {
    const store = new CredentialStore(dir, createMockSafeStorage(true))
    expect(store.getStatus().hasApiKey).toBe(false)

    const savedStatus = store.setApiKey('dg_secret_key_1234567890abcd')
    expect(savedStatus.hasApiKey).toBe(true)
    expect(savedStatus.encryptionAvailable).toBe(true)
    expect(savedStatus.maskedHint).toBe('dg_••••••••abcd')
    expect(existsSync(join(dir, 'deepgram.enc'))).toBe(true)

    expect(store.getApiKey()).toBe('dg_secret_key_1234567890abcd')

    const deleted = store.deleteApiKey()
    expect(deleted.hasApiKey).toBe(false)
    expect(store.getApiKey()).toBeNull()
  })

  it('refuses to write plaintext when safeStorage encryption is unavailable', () => {
    const store = new CredentialStore(dir, createMockSafeStorage(false))
    const status = store.getStatus()
    expect(status.encryptionAvailable).toBe(false)
    expect(status.hasApiKey).toBe(false)
    expect(status.error).toMatch(/unavailable/i)

    expect(() => store.setApiKey('dg_secret_key_1234567890abcd')).toThrow(/Refusing to store/)
    expect(existsSync(join(dir, 'deepgram.enc'))).toBe(false)
  })
})
