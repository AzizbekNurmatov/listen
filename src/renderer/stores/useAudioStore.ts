import { create } from 'zustand'
import type { AudioSourceCaptureSnapshot } from '@shared/types/audio'
import type { SystemAudioSource } from '@shared/types/settings'
import type { AudioSource } from '@shared/types/transcript'

const DEFAULT_SNAPSHOT = (source: AudioSource): AudioSourceCaptureSnapshot => ({
  source,
  status: 'idle',
  error: null,
  deviceLabel: null,
  inputSampleRate: null,
  outputFormat: 'Linear PCM · 16-bit · Mono · 16 kHz',
  levelRms: 0,
  levelPeak: 0,
  droppedChunks: 0,
  isSilentWarning: false
})

interface AudioStore {
  microphones: MediaDeviceInfo[]
  systemSources: SystemAudioSource[]
  captureMode: 'idle' | 'diagnostics' | 'session'
  snapshots: Record<AudioSource, AudioSourceCaptureSnapshot>
  setMicrophones: (devices: MediaDeviceInfo[]) => void
  setSystemSources: (sources: SystemAudioSource[]) => void
  setCaptureMode: (mode: 'idle' | 'diagnostics' | 'session') => void
  updateSnapshot: (source: AudioSource, patch: Partial<AudioSourceCaptureSnapshot>) => void
  resetSnapshots: () => void
}

export const useAudioStore = create<AudioStore>((set) => ({
  microphones: [],
  systemSources: [],
  captureMode: 'idle',
  snapshots: {
    microphone: DEFAULT_SNAPSHOT('microphone'),
    system: DEFAULT_SNAPSHOT('system')
  },
  setMicrophones: (microphones) => set({ microphones }),
  setSystemSources: (systemSources) => set({ systemSources }),
  setCaptureMode: (captureMode) => set({ captureMode }),
  updateSnapshot: (source, patch) =>
    set((state) => ({
      snapshots: {
        ...state.snapshots,
        [source]: {
          ...state.snapshots[source],
          ...patch
        }
      }
    })),
  resetSnapshots: () =>
    set({
      captureMode: 'idle',
      snapshots: {
        microphone: DEFAULT_SNAPSHOT('microphone'),
        system: DEFAULT_SNAPSHOT('system')
      }
    })
}))
