// Misura quante volte un suono viene capito nelle stanze finte.
//
//   node scripts/sounds/bench.ts droid 20      un suono, per 20 secondi
//
// "12→15/15" vuol dire: 12 codici capiti al primo ascolto, 15 entro il terzo, su 15.

import { Ear } from '../../src/net/sounds/listen.ts'
import { render, SOUND_NAMES, SOUNDS, type SoundName } from '../../src/net/sounds/sounds.ts'
import { ROOMS, through } from './room.ts'

const PLAYS = 3
const CHUNK = 1024

const name = process.argv[2] as SoundName
const seconds = Number(process.argv[3] ?? 20)
if (!SOUND_NAMES.includes(name) || !(seconds > 0)) {
  console.error(`Uso: node scripts/sounds/bench.ts <${SOUND_NAMES.join('|')}> [secondi]`)
  process.exit(1)
}

const tally = Object.fromEntries(Object.keys(ROOMS).map(room => [room, { first: 0, all: 0, total: 0 }]))
let wrong = 0

function attempt(roomName: string) {
  const code = Array.from({ length: 20 }, () => Math.trunc(Math.random() * 256))
  const seed = Math.trunc(Math.random() * 65536)
  const sound = render(name, code, seed)
  const peak = sound.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
  const played = sound.map(x => (x / peak) * 0.8)
  const found: number[][] = []
  const ear = new Ear(name, [{ size: code.length, seed }], { hearing() {}, missed() {}, understood: heard => found.push(heard) })
  const result = tally[roomName]
  result.total++
  for (let play = 1; play <= PLAYS && !found.length; play++) {
    const heard = through(ROOMS[roomName], played)
    for (let i = 0; i < heard.length; i += CHUNK) ear.push(heard.subarray(i, i + CHUNK))
    if (!found.length) continue
    if (found[0].some((byte, i) => byte !== code[i])) wrong++
    else {
      result.all++
      if (play === 1) result.first++
    }
  }
}

const end = Date.now() + seconds * 1000
while (Date.now() < end) for (const room of Object.keys(ROOMS)) attempt(room)

const rooms = Object.entries(tally).map(([room, r]) => `${room} ${r.first}→${r.all}/${r.total}`)
console.log(`${name}  ${SOUNDS[name].duration.toFixed(2)} s  codici sbagliati: ${wrong}\n  ${rooms.join(' · ')}`)
