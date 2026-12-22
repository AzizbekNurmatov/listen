import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { maskApiKey } from '@shared/utils/format'
import type { CredentialStatus } from '@shared/types/settings'

export interface SafeStorageAdapter {
  isEncryptionAvailable: () => boolean
  encryptString: (plainText: string) => Buffer
  decryptString: (encrypted: Buffer) => string
}

export class CredentialStore {
  private readonly filePath: string
  private readonly safeStorage: SafeStorageAdapter

  constructor(userDataDir: string, safeStorage: SafeStorageAdapter) {
    this.filePath = join(userDataDir, 'deepgram.enc')
    this.safeStorage = safeStorage
  }

  isEncryptionAvailable(): boolean {
    try {
      return this.safeStorage.isEncryptionAvailable()
    } catch {
      return false
    }
  }

  getStatus(): CredentialStatus {
    const encryptionAvailable = this.isEncryptionAvailable()
    const exists = existsSync(this.filePath)

    if (!encryptionAvailable) {
      return {
        hasApiKey: false,
        encryptionAvailable: false,
        maskedHint: null,
        error:
          'OS credential encryption (safeStorage) is unavailable on this system. Cue will not store API keys in plaintext.'
      }
    }

    if (!exists) {
      return {
        hasApiKey: false,
        encryptionAvailable: true,
        maskedHint: null,
        error: null
      }
    }

    try {
      const apiKey = this.getApiKey()
      if (!apiKey) {
        return {
          hasApiKey: false,
          encryptionAvailable: true,
          maskedHint: null,
          error: null
        }
      }
      return {
        hasApiKey: true,
        encryptionAvailable: true,
        maskedHint: maskApiKey(apiKey),
        error: null
      }
    } catch (error) {
      return {
        hasApiKey: false,
        encryptionAvailable: true,
        maskedHint: null,
        error:
          error instanceof Error
            ? `Stored credential could not be decrypted: ${error.message}`
            : 'Stored credential could not be decrypted.'
      }
    }
  }

  /**
   * Returns the decrypted API key strictly inside the Electron main process.
   * Never expose this value directly over IPC.
   */
  getApiKey(): string | null {
    if (!existsSync(this.filePath)) {
      return null
    }
    if (!this.isEncryptionAvailable()) {
      return null
    }
    const encrypted = readFileSync(this.filePath)
    const decrypted = this.safeStorage.decryptString(encrypted).trim()
    return decrypted.length > 0 ? decrypted : null
  }

  setApiKey(rawKey: string): CredentialStatus {
    const trimmed = rawKey.trim()
    if (!this.isEncryptionAvailable()) {
      throw new Error(
        'Secure OS credential encryption (safeStorage) is unavailable. Refusing to store the Deepgram API key in plaintext.'
      )
    }

    mkdirSync(dirname(this.filePath), { recursive: true })
    const encrypted = this.safeStorage.encryptString(trimmed)
    writeFileSync(this.filePath, encrypted, { mode: 0o600 })

    return {
      hasApiKey: true,
      encryptionAvailable: true,
      maskedHint: maskApiKey(trimmed),
      error: null
    }
  }

  deleteApiKey(): CredentialStatus {
    if (existsSync(this.filePath)) {
      unlinkSync(this.filePath)
    }
    return {
      hasApiKey: false,
      encryptionAvailable: this.isEncryptionAvailable(),
      maskedHint: null,
      error: null
    }
  }
}
