// Dal suono al codice. Il telefono di chi ospita sa già quale dei quattro suoni aspettarsi: glielo dice il suo QR.

import { CHECK_BYTES, CODE_BYTES, PROOF_BYTES, repair, scramble } from './reed-solomon.ts'
import { RATE, SOUNDS, WAVES, bitsOf, type SoundName } from './sounds.ts'

/** Per capire i suoni bastano 16 kHz. */
const LOW_RATE = 16_000
const SIZE = 2048
/** Un'analisi ogni 5 millesimi di secondo. */
const HOP = 80
const HOP_SECONDS = HOP / LOW_RATE
/** Oltre questa frequenza a 16 kHz non resta niente di utile. */
const HIGHEST = 6900
/** Quota dei due simboli precedenti che si toglie da ogni simbolo: è l'eco della stanza. */
const ECHO = [0.32, 0.14]
/** Quanti inizi possibili si provano. */
const STARTS = 4

/** Quanto è forte ogni nota possibile: per simbolo, voce e nota. */
export type Heard = number[][][]
type Spectrum = Float32Array

function slowDown(samples: Float32Array): Float32Array {
  const ratio = RATE / LOW_RATE
  return Float32Array.from({ length: Math.floor(samples.length / ratio) }, (_, i) => {
    let sum = 0
    for (let k = 0; k < ratio; k++) sum += samples[i * ratio + k]
    return sum / ratio
  })
}

const REVERSED = Uint16Array.from({ length: SIZE }, (_, i) => {
  let out = 0
  for (let bit = 0; bit < 11; bit++) out |= ((i >> bit) & 1) << (10 - bit)
  return out
})
const COS = Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE))
const SIN = Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / SIZE))

function fourier(re: Float32Array, im: Float32Array) {
  for (let i = 0; i < SIZE; i++) {
    const j = REVERSED[i]
    if (j <= i) continue
    ;[re[i], re[j]] = [re[j], re[i]]
    ;[im[i], im[j]] = [im[j], im[i]]
  }
  for (let span = 2; span <= SIZE; span *= 2) {
    for (let from = 0; from < SIZE; from += span) {
      for (let j = 0, k = 0; j < span / 2; j++, k += SIZE / span) {
        const a = from + j
        const b = a + span / 2
        const x = re[b] * COS[k] + im[b] * SIN[k]
        const y = im[b] * COS[k] - re[b] * SIN[k]
        re[b] = re[a] - x
        im[b] = im[a] - y
        re[a] += x
        im[a] += y
      }
    }
  }
}

/** Uno spettro ogni `HOP`, con una finestra lunga quanto un simbolo. */
function analyse(samples: Float32Array, symbolLength: number): Spectrum[] {
  const length = Math.round((symbolLength - 0.003) * LOW_RATE)
  const rise = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, x / 0.125))
  const window = Float32Array.from({ length }, (_, i) => Math.min(rise(i / length), rise(1 - i / length)))
  const spectra: Spectrum[] = []
  for (let from = 0; from + length <= samples.length; from += HOP) {
    const re = new Float32Array(SIZE)
    const im = new Float32Array(SIZE)
    for (let i = 0; i < length; i++) re[i] = samples[from + i] * window[i]
    fourier(re, im)
    const levels = new Float32Array(SIZE / 2)
    let energy = 0
    // Si parte da 390 Hz: sotto c'è soprattutto la voce delle persone.
    for (let i = 50; i < SIZE / 2; i++) {
      levels[i] = Math.hypot(re[i], im[i])
      if (i < 900) energy += levels[i] ** 2
    }
    const scale = 1 / (Math.sqrt(energy) + 1e-9)
    spectra.push(levels.map(level => level * scale))
  }
  return spectra
}

function levelAt(spectrum: Spectrum | undefined, pitch: number): number {
  if (!spectrum) return 0
  const x = (pitch * SIZE) / LOW_RATE
  const i = Math.trunc(x)
  return i + 1 < SIZE / 2 ? spectrum[i] + (spectrum[i + 1] - spectrum[i]) * (x - i) : 0
}

/** Legge tutti i simboli, se il suono comincia all'analisi numero `start`. */
function read(name: SoundName, spectra: Map<number, Spectrum[]>, start: number): Heard {
  return SOUNDS[name].symbols.map(symbol => {
    const frames = spectra.get(symbol.length)!
    const at = Math.round(start + symbol.start / HOP_SECONDS)
    const now = frames[at] ?? frames.at(-1)
    const before = ECHO.map((_, i) => frames[Math.round(at - ((i + 1) * symbol.length + 0.004) / HOP_SECONDS)])
    return symbol.voices.map((voice, v) => {
      // Le armoniche della voce più bassa cadono sulle note delle altre: lì conta solo la nota.
      const harmonics = WAVES[voice.wave].slice(0, v === 0 && symbol.voices.length > 1 ? 1 : 3)
      return voice.pitches.map(note =>
        harmonics.reduce((sum, weight, h) => {
          const pitch = note * (h + 1)
          if (pitch > HIGHEST || (h > 0 && weight < 0.2)) return sum
          const echo = ECHO.reduce((total, share, i) => total + share * levelAt(before[i], pitch), 0)
          return sum + Math.sqrt(weight) * Math.max(0, levelAt(now, pitch) - echo)
        }, 0),
      )
    })
  })
}

/** Quanto una nota spicca sulle altre, in media: è massimo quando l'inizio è quello giusto. */
function sharpness(heard: Heard): number {
  const voices = heard.flat()
  return voices.reduce((sum, levels) => sum + Math.max(...levels) - levels.reduce((a, b) => a + b, 0) / levels.length, 0) / voices.length
}

/** Cerca il suono nell'audio a 48 kHz e restituisce le letture più probabili, dalla migliore. */
export function listen(name: SoundName, samples: Float32Array): Heard[] {
  const { symbols } = SOUNDS[name]
  const slow = slowDown(samples)
  const spectra = new Map<number, Spectrum[]>()
  for (const { length } of symbols) if (!spectra.has(length)) spectra.set(length, analyse(slow, length))
  const frames = Math.min(...[...spectra.values()].map(s => s.length))
  const tries: { start: number; heard: Heard; score: number }[] = []
  for (let start = -Math.floor(symbols[0].start / HOP_SECONDS); start + symbols.at(-1)!.start / HOP_SECONDS < frames - 1; start++) {
    const heard = read(name, spectra, start)
    tries.push({ start, heard, score: sharpness(heard) })
  }
  tries.sort((a, b) => b.score - a.score)
  const best: typeof tries = []
  for (const one of tries) {
    if (best.every(other => Math.abs(other.start - one.start) > 2)) best.push(one)
    if (best.length === STARTS) break
  }
  return best.map(one => one.heard)
}

/** Somma due ascolti dello stesso codice: il rumore si attenua, il messaggio no. */
export const combine = (a: Heard, b: Heard): Heard => a.map((voices, s) => voices.map((levels, v) => levels.map((x, i) => x + b[s][v][i])))

/** Restituisce il codice, o null se ci sono troppi errori. */
export function understand(name: SoundName, heard: Heard): number[] | null {
  const bits: number[] = []
  const trust: number[] = []
  heard.forEach((voices, s) =>
    voices.forEach((levels, v) => {
      const best = levels.indexOf(Math.max(...levels))
      const second = Math.max(...levels.filter((_, i) => i !== best))
      for (let b = bitsOf(SOUNDS[name].symbols[s].voices[v]) - 1; b >= 0; b--) {
        bits.push((best >> b) & 1)
        trust.push((levels[best] - second) / (levels[best] + 1e-9))
      }
    }),
  )
  const positions = Array.from({ length: CODE_BYTES + CHECK_BYTES }, (_, i) => i)
  const word = scramble(positions.map(i => bits.slice(i * 8, i * 8 + 8).reduce((byte, bit) => byte * 2 + bit, 0)))
  const byteTrust = positions.map(i => Math.min(...trust.slice(i * 8, i * 8 + 8)))
  const byDoubt = [...positions].sort((a, b) => byteTrust[a] - byteTrust[b])
  // Rinuncia via via ai byte più incerti.
  for (let count = 0; count <= CHECK_BYTES - PROOF_BYTES; count++) {
    const code = repair(word, byDoubt.slice(0, count))
    if (code) return code
  }
  return null
}
