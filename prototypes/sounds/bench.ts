// Misura quante volte un suono viene capito nelle stanze finte.
//
//   node prototypes/sounds/bench.ts droid 20      un suono, per 20 secondi
//
// "12→15/15" vuol dire: 12 codici capiti al primo ascolto, 15 entro il secondo, su 15.

import { CODE_BYTES } from './reed-solomon.ts'
import { combine, listen, understand } from './listen.ts'
import { ROOMS, through } from './room.ts'
import { SOUNDS, SOUND_NAMES, render, type SoundName } from './sounds.ts'

const name = process.argv[2] as SoundName
const seconds = Number(process.argv[3] ?? 20)
if (!SOUND_NAMES.includes(name) || !(seconds > 0)) {
  console.error(`Uso: node prototypes/sounds/bench.ts <${SOUND_NAMES.join('|')}> [secondi]`)
  process.exit(1)
}

const tally = Object.fromEntries(Object.keys(ROOMS).map(room => [room, { first: 0, second: 0, total: 0 }]))
let wrong = 0

function attempt(roomName: string) {
  const code = Array.from({ length: CODE_BYTES }, () => Math.trunc(Math.random() * 256))
  const sound = render(name, code)
  const peak = sound.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
  const played = sound.map(x => (x / peak) * 0.8)
  const hear = () => listen(name, through(ROOMS[roomName], played))
  const decode = (readings: ReturnType<typeof hear>) => {
    for (const heard of readings) {
      const found = understand(name, heard)
      if (found) return found
    }
    return null
  }
  const result = tally[roomName]
  result.total++
  const first = hear()
  let found = decode(first)
  const atOnce = found !== null
  if (!found) {
    const second = hear()
    found = decode(second) ?? decode([combine(first[0], second[0])])
  }
  if (!found) return
  if (found.some((byte, i) => byte !== code[i])) {
    wrong++
    return
  }
  if (atOnce) result.first++
  result.second++
}

const end = Date.now() + seconds * 1000
while (Date.now() < end) for (const room of Object.keys(ROOMS)) attempt(room)

const rooms = Object.entries(tally).map(([room, r]) => `${room} ${r.first}→${r.second}/${r.total}`)
console.log(`${name}  ${SOUNDS[name].duration.toFixed(2)} s  codici sbagliati: ${wrong}\n  ${rooms.join(' · ')}`)
