import type { AppSettings } from '@shared/types/settings'
import type { CueDatabase } from '../storage/database'

export class SettingsService {
  private readonly db: CueDatabase
  private cache: AppSettings

  constructor(db: CueDatabase) {
    this.db = db
    this.cache = db.getSettings()
  }

  getSettings(): AppSettings {
    return { ...this.cache }
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    this.cache = this.db.saveSettings(partial)
    return { ...this.cache }
  }

  getDatabasePath(): string {
    return this.db.path
  }
}
