import { desktopCapturer, ipcMain, session } from 'electron'
import { IPC_CHANNELS } from '@shared/constants/ipc'
import { selectSystemSourceSchema } from '@shared/validation/ipcSchemas'
import type { SystemAudioSource } from '@shared/types/settings'

/**
 * Manages Windows system audio loopback capture via Electron's supported
 * setDisplayMediaRequestHandler + desktopCapturer APIs.
 *
 * Note: Chromium requires a video source alongside `audio: 'loopback'`.
 * The renderer disables the video track and never displays, records, or transmits video frames.
 */
export class SystemAudioService {
  private selectedSourceId: string | null = null
  private handlerInstalled = false

  constructor(initialSourceId: string | null = null) {
    this.selectedSourceId = initialSourceId
  }

  getSelectedSourceId(): string | null {
    return this.selectedSourceId
  }

  selectSource(sourceId: string | null): boolean {
    this.selectedSourceId = sourceId
    return true
  }

  async listDisplaySources(): Promise<SystemAudioSource[]> {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 0, height: 0 }
    })
    return sources.map((source) => ({
      id: source.id,
      name: source.name,
      displayId: source.display_id
    }))
  }

  installDisplayMediaHandler(): void {
    if (this.handlerInstalled) return
    this.handlerInstalled = true

    session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
      let settled = false
      const respond = (streams: Parameters<typeof callback>[0]) => {
        if (settled) return
        settled = true
        try {
          callback(streams)
        } catch (error) {
          console.error('[audio] Failed to invoke display media callback:', error)
        }
      }

      void desktopCapturer
        .getSources({
          types: ['screen'],
          thumbnailSize: { width: 0, height: 0 }
        })
        .then((sources) => {
          if (sources.length === 0) {
            respond({})
            return
          }

          const chosen =
            (this.selectedSourceId
              ? sources.find((source) => source.id === this.selectedSourceId)
              : undefined) ?? sources[0]

          respond({
            video: chosen,
            audio: 'loopback'
          })
        })
        .catch((error) => {
          console.error('[audio] Failed to query desktopCapturer sources:', error)
          respond({})
        })
    })
  }

  registerIpcHandlers(): void {
    ipcMain.handle(IPC_CHANNELS.AUDIO_LIST_SYSTEM_SOURCES, () => this.listDisplaySources())
    ipcMain.handle(IPC_CHANNELS.AUDIO_SELECT_SYSTEM_SOURCE, (_event, rawInput: unknown) => {
      const { sourceId } = selectSystemSourceSchema.parse(rawInput)
      return this.selectSource(sourceId)
    })
  }
}
