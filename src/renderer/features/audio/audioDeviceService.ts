import type { SystemAudioSource } from '@shared/types/settings'

export async function listMicrophones(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return []
  }
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices.filter((device) => device.kind === 'audioinput')
}

export async function listSystemAudioSources(): Promise<SystemAudioSource[]> {
  return window.cue.audio.listSystemSources()
}

export function subscribeDeviceChanges(listener: () => void): () => void {
  if (!navigator.mediaDevices?.addEventListener) {
    return () => {}
  }
  navigator.mediaDevices.addEventListener('devicechange', listener)
  return () => {
    navigator.mediaDevices.removeEventListener('devicechange', listener)
  }
}
