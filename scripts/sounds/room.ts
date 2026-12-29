// Una stanza finta: altoparlante del telefono, eco, voci e fruscio. Serve a confrontare i suoni, non sostituisce i telefoni veri.

import { RATE } from '../../src/net/sounds/sounds.ts'

export type Room = {
  /** Volume con cui il suono arriva al microfono. */
  volume: number
  noise: number
  voices: number
  /** Quota di acuti che arriva: 1 = tutti. */
  treble: number
  echo: number
  distortion?: number
  /** Altoparlante che esalta alcune note e ne smorza altre. */
  uneven?: boolean
}

export const ROOMS: Record<string, Room> = {
  near: { volume: 0.1, noise: 0.002, voices: 0.01, treble: 0.5, echo: 1 },
  'low volume': { volume: 0.03, noise: 0.002, voices: 0.01, treble: 0.4, echo: 1 },
  'strong echo': { volume: 0.1, noise: 0.002, voices: 0.01, treble: 0.5, echo: 2.2 },
  'poor speaker': { volume: 0.1, noise: 0.002, voices: 0.01, treble: 0.4, echo: 1, distortion: 0.5, uneven: true },
  'normal voices': { volume: 0.06, noise: 0.003, voices: 0.04, treble: 0.35, echo: 1 },
  'loud voices': { volume: 0.05, noise: 0.003, voices: 0.1, treble: 0.35, echo: 1 },
}

const randomInt = (from: number, count: number) => from + Math.trunc(Math.random() * count)
const randomSign = () => (Math.random() < 0.5 ? -1 : 1)

/** L'altoparlante di un telefono taglia i bassi, da circa 450 Hz in giù. */
function speaker(sound: Float32Array): Float32Array {
  const w = (2 * Math.PI * 450) / RATE
  const alpha = Math.sin(w) / Math.SQRT2
  const scale = 1 + alpha
  const b = (1 + Math.cos(w)) / 2 / scale
  const a1 = (-2 * Math.cos(w)) / scale
  const a2 = (1 - alpha) / scale
  const out = new Float32Array(sound.length)
  for (let i = 0; i < sound.length; i++) {
    const input = sound[i] - 2 * (sound[i - 1] ?? 0) + (sound[i - 2] ?? 0)
    out[i] = b * input - a1 * (out[i - 1] ?? 0) - a2 * (out[i - 2] ?? 0)
  }
  return out
}

/** Una mano che si muove, fino a 15 cm al secondo, alza o abbassa appena le note. */
function movement(sound: Float32Array): Float32Array {
  const speed = 1 + ((Math.random() * 2 - 1) * 0.15) / 343
  return sound.map((_, i) => {
    const x = i * speed
    const at = Math.floor(x)
    return (sound[at] ?? 0) * (1 - x + at) + (sound[at + 1] ?? 0) * (x - at)
  })
}

/** Fruscio e voci: sillabe e intonazione cambiano di continuo. */
function background(length: number, room: Room): Float32Array {
  let phase = 0
  let pitch = 140
  let nextPitch = 140
  let syllable = 0
  let speaking = 1
  return new Float32Array(length).map((_, i) => {
    if (i % 7200 === 0) {
      nextPitch = 110 + Math.random() * 130
      speaking = Math.random() < 0.25 ? 0 : 1
    }
    pitch += (nextPitch - pitch) * 0.0003
    syllable += (speaking - syllable) * 0.001
    phase += (2 * Math.PI * pitch) / RATE
    let voice = 0
    for (let h = 1; h <= 20; h++) voice += Math.sin(h * phase) / (1 + h * 0.55)
    return (Math.random() * 2 - 1) * room.noise + room.voices * syllable * voice * 0.5
  })
}

/** Quello che sente il microfono di chi ospita. */
export function through(room: Room, original: Float32Array): Float32Array {
  let sound = movement(speaker(original))
  const { distortion = 0 } = room
  if (distortion) sound = sound.map(x => Math.tanh(x * (1 + distortion)) + 0.12 * distortion * (x * (1 + distortion)) ** 2)
  if (room.uneven) {
    for (const delay of [randomInt(7, 6), randomInt(17, 12)]) {
      const sign = randomSign()
      const dry = sound
      sound = dry.map((x, i) => x + 0.6 * sign * (dry[i - delay] ?? 0))
    }
  }
  let dull = 0
  const smoothing = 1 - Math.exp((-2 * Math.PI * 3000) / RATE)
  sound = sound.map(x => {
    dull += smoothing * (x - dull)
    return dull * (1 - room.treble) + x * room.treble
  })

  const silence = randomInt(9000, 5000)
  const out = background(silence + sound.length + 40_000, room)
  const paths = [{ delay: 0, level: 1 }]
  for (let i = 0; i < 14; i++) {
    const delay = randomInt(150, 6000)
    paths.push({ delay, level: randomSign() * 0.45 * room.echo * Math.exp(-delay / 2200) })
  }
  for (const { delay, level } of paths) {
    for (let i = 0; i < sound.length; i++) out[silence + delay + i] += sound[i] * room.volume * level
  }
  return out
}
