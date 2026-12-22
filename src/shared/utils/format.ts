export function formatDurationMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (value: number) => String(value).padStart(2, '0')
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`
  }
  return `${pad(minutes)}:${pad(seconds)}`
}

export function formatSessionNameTemplate(template: string, date: Date = new Date()): string {
  const dateStr = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
  const timeStr = date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
  return template
    .replaceAll('{date}', dateStr)
    .replaceAll('{time}', timeStr)
    .trim()
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim()
  if (trimmed.length <= 4) {
    return '••••'
  }
  const suffix = trimmed.slice(-4)
  const prefix = trimmed.length > 10 ? trimmed.slice(0, 3) : ''
  return `${prefix}••••••••${suffix}`
}
