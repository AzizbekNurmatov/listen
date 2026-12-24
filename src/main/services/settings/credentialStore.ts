import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { maskApiKey } from '@shared/utils/format'
import type { CredentialProvider, CredentialStatus } from '@shared/types/settings'

export interface SafeStorageAdapter {
  isEncryptionAvailable: () => boolean
  encryptString: (plainText: string) => Buffer
  decryptString: (encrypted: Buffer) => string
}

const PROVIDER_FILE_NAME: Record<CredentialProvider, string> = {
  deepgram: 'deepgram.enc',
  openai: 'openai.enc'
}

const PROVIDER_LABEL: Record<CredentialProvider, string> = {
  deepgram: 'Deepgram',
  openai: 'OpenAI'
}

export class CredentialStore {
  private readonly userDataDir: string
  private readonly safeStorage: SafeStorageAdapter

  constructor(userDataDir: string, safeStorage: SafeStorageAdapter) {
    this.userDataDir = userDataDir
    this.safeStorage = safeStorage
  }

  private filePathFor(provider: CredentialProvider): string {
    return join(this.userDataDir, PROVIDER_FILE_NAME[provider])
  }

  isEncryptionAvailable(): boolean {
    try {
      return this.safeStorage.isEncryptionAvailable()
    } catch {
      return false
    }
  }

  getProviderStatus(provider: CredentialProvider): CredentialStatus {
    const filePath = this.filePathFor(provider)
    const encryptionAvailable = this.isEncryptionAvailable()
    const exists = existsSync(filePath)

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
      const apiKey = this.getProviderApiKey(provider)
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
            ? `Stored ${PROVIDER_LABEL[provider]} credential could not be decrypted: ${error.message}`
            : `Stored ${PROVIDER_LABEL[provider]} credential could not be decrypted.`
      }
    }
  }

  /**
   * Returns the decrypted API key strictly inside the Electron main process.
   * Never expose this value directly over IPC or write it to logs.
   */
  getProviderApiKey(provider: CredentialProvider): string | null {
    const filePath = this.filePathFor(provider)
    if (!existsSync(filePath)) {
      return null
    }
    if (!this.isEncryptionAvailable()) {
      return null
    }
    const encrypted = readFileSync(filePath)
    const decrypted = this.safeStorage.decryptString(encrypted).trim()
    return decrypted.length > 0 ? decrypted : null
  }

  setProviderApiKey(provider: CredentialProvider, rawKey: string): CredentialStatus {
    const trimmed = rawKey.trim()
    if (!this.isEncryptionAvailable()) {
      throw new Error(
        `Secure OS credential encryption (safeStorage) is unavailable. Refusing to store the ${PROVIDER_LABEL[provider]} API key in plaintext.`
      )
    }

    const filePath = this.filePathFor(provider)
    mkdirSync(dirname(filePath), { recursive: true })
    const encrypted = this.safeStorage.encryptString(trimmed)
    writeFileSync(filePath, encrypted, { mode: 0o600 })

    return {
      hasApiKey: true,
      encryptionAvailable: true,
      maskedHint: maskApiKey(trimmed),
      error: null
    }
  }

  deleteProviderApiKey(provider: CredentialProvider): CredentialStatus {
    const filePath = this.filePathFor(provider)
    if (existsSync(filePath)) {
      unlinkSync(filePath)
    }
    return {
      hasApiKey: false,
      encryptionAvailable: this.isEncryptionAvailable(),
      maskedHint: null,
      error: null
    }
  }

  // Backwards-compatible Deepgram helpers
  getStatus(): CredentialStatus {
    return this.getProviderStatus('deepgram')
  }

  getApiKey(): string | null {
    return this.getProviderApiKey('deepgram')
  }

  setApiKey(rawKey: string): CredentialStatus {
    return this.setProviderApiKey('deepgram', rawKey)
  }

  deleteApiKey(): CredentialStatus {
    return this.deleteProviderApiKey('deepgram')
  }
}
