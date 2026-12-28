// Diario tecnico: serve a capire a distanza perché due telefoni non si collegano.

const MAX_LINES = 300
const openedAt = performance.now()
export const lines: string[] = []

export function log(text: string) {
  const seconds = ((performance.now() - openedAt) / 1000).toFixed(1).replace('.', ',')
  lines.push(`${seconds} s · ${text}`)
  if (lines.length > MAX_LINES) lines.shift()
}
