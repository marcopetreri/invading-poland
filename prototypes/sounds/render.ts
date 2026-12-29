// Scrive i quattro suoni in file WAV da ascoltare, ognuno con un codice a caso.
//
//   node prototypes/sounds/render.ts <cartella>

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CODE_BYTES } from './reed-solomon.ts'
import { RATE, SOUND_NAMES, render } from './sounds.ts'

function wav(samples: Float32Array): Buffer {
  const file = Buffer.alloc(44 + samples.length * 2)
  file.write('RIFF', 0)
  file.writeUInt32LE(36 + samples.length * 2, 4)
  file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20) // PCM
  file.writeUInt16LE(1, 22) // mono
  file.writeUInt32LE(RATE, 24)
  file.writeUInt32LE(RATE * 2, 28)
  file.writeUInt16LE(2, 32)
  file.writeUInt16LE(16, 34)
  file.write('data', 36)
  file.writeUInt32LE(samples.length * 2, 40)
  const peak = samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
  samples.forEach((x, i) => file.writeInt16LE(Math.round((x / peak) * 0.8 * 32767), 44 + i * 2))
  return file
}

const folder = process.argv[2]
if (!folder) {
  console.error('Uso: node prototypes/sounds/render.ts <cartella>')
  process.exit(1)
}
mkdirSync(folder, { recursive: true })
for (const name of SOUND_NAMES) {
  const code = Array.from({ length: CODE_BYTES }, () => Math.trunc(Math.random() * 256))
  const path = join(folder, `${name}.wav`)
  writeFileSync(path, wav(render(name, code)))
  console.log(path)
}
