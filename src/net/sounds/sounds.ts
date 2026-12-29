// Quattro suoni che portano un codice di 20 byte da un telefono all'altro.
//
// Un suono alterna parti pulite, sempre uguali, che lo fanno riconoscere, e gruppetti di simboli, che sono i dati.
// Ogni simbolo suona una nota per voce, e quale nota lo decidono i bit del codice.

import { protect, scramble, WORD_BYTES } from './reed-solomon.ts'

export const RATE = 48_000
/** I telefoni riproducono male le armoniche più alte di così. */
const HIGHEST = 12_000

/** Forza di ogni armonica, a partire dalla nota stessa. */
export const WAVES = {
  sine: [1, 0.06],
  soft: [1, 0.22, 0.1],
  triangle: [1, 0, 0.11, 0, 0.04],
  square: [1, 0, 0.33, 0, 0.2, 0, 0.14, 0, 0.11],
  pulse: [1, 0.7, 0.33, 0, 0.2, 0.23, 0.14, 0, 0.11],
}
type Wave = keyof typeof WAVES

/** Una voce di un simbolo: i bit scelgono una delle sue note. */
export type Voice = { pitches: number[]; wave: Wave; gain: number }
/** Tempi in secondi. */
export type DataSymbol = { start: number; length: number; voices: Voice[]; accent: number; decay?: number }
type Canvas = { out: Float32Array<ArrayBuffer>; rate: number; noise: () => number }
type Paint = (canvas: Canvas, start: number, length: number) => void
type Clean = { start: number; length: number; paint: Paint }
export type Score = { symbols: DataSymbol[]; clean: Clean[]; duration: number }

/** Nota MIDI in hertz: 69 è il la a 440 Hz. */
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12)
const turn = (cycles: number) => Math.sin(2 * Math.PI * cycles)

/** Somma un suono al resto. `shape` riceve i secondi dall'inizio e la posizione da 0 a 1. */
function add({ out, rate }: Canvas, start: number, length: number, shape: (t: number, position: number) => number) {
  const count = Math.trunc(length * rate)
  const first = Math.trunc(start * rate)
  for (let i = 0; i < count; i++) out[first + i] += shape(i / rate, i / count)
}

// --- Parti pulite ---

/** Un fischio che scivola da una frequenza all'altra. */
const whistle = (path: number[], vibrato?: { speed: number; depth: number }): Paint => (canvas, start, length) => {
  let phase = 0
  const pitchAt = (position: number) => {
    const x = Math.min(path.length - 1 - 1e-9, position * (path.length - 1))
    const i = Math.floor(x)
    const slide = (x - i) ** 2 * (3 - 2 * (x - i))
    return path[i] * (path[i + 1] / path[i]) ** slide
  }
  add(canvas, start, length, (t, position) => {
    const wobble = vibrato ? 1 + vibrato.depth * turn(vibrato.speed * t) : 1
    phase += (2 * Math.PI * pitchAt(position) * wobble) / canvas.rate
    const edge = Math.min(1, t / 0.008, (length - t) / 0.03)
    return 0.42 * edge * (Math.sin(phase + 0.35 * Math.sin(2 * phase)) + 0.04 * canvas.noise())
  })
}

/** Una o più note ferme. */
const tone = (notes: number[], gain: number, wave: Wave = 'sine', decay?: number): Paint => (canvas, start, length) => {
  for (const pitch of notes.map(hertz)) {
    add(canvas, start, length, t => {
      const edge = Math.min(1, t / 0.004, (length - t) / 0.012) * (decay ? Math.exp(-t / decay) : 1)
      return gain * edge * timbre(wave, pitch, t)
    })
  }
}

function timbre(wave: Wave, pitch: number, t: number): number {
  return WAVES[wave].reduce((sum, level, i) => (level && pitch * (i + 1) < HIGHEST ? sum + level * turn(pitch * (i + 1) * t) : sum), 0)
}

/** Fruscio da radio o da linea telefonica. */
const hiss = (gain: number, decay?: number): Paint => (canvas, start, length) => {
  let low = 0
  let rumble = 0
  add(canvas, start, length, t => {
    low += 0.45 * (canvas.noise() - low)
    rumble += 0.12 * (low - rumble)
    return gain * (low - rumble) * Math.min(1, t / 0.002, (length - t) / 0.01) * (decay ? Math.exp(-t / decay) : 1)
  })
}

/** Lo squillo del codec: due note che si alternano in fretta. */
const ring: Paint = (canvas, start, length) => {
  let phase = 0
  add(canvas, start, length, t => {
    phase += (2 * Math.PI * hertz(Math.floor(t * 34) % 2 ? 91 : 86)) / canvas.rate
    const buzz = Math.tanh(2.2 * Math.sin(phase) + 0.5 * Math.sin(2 * phase)) * (0.7 + 0.3 * turn(88 * t))
    return 0.42 * buzz * Math.min(1, t / 0.004, (length - t) / 0.02)
  })
}

/** Una nota della melodia del Game Boy, con il suo basso. */
const lead = (note: number, bass: number): Paint => (canvas, start, length) => {
  tone([note], 0.4, 'pulse')(canvas, start, length * 0.75)
  tone([bass], 0.3, 'triangle')(canvas, start, length * 0.75)
}

/** Il finale del Game Boy: un arpeggio che si spegne. */
const jingle: Paint = (canvas, start) => {
  const notes = [84, 88, 91, 96]
  for (let i = 0; i < 10; i++) tone([notes[i % 4]], 0.38 * (1 - i / 14), 'pulse')(canvas, start + i * 0.034, 0.034)
  tone([60], 0.3, 'square', 0.2)(canvas, start, 0.34)
}

// --- Partiture ---

type CleanPiece = { kind: 'clean'; length: number; paint: Paint; gap: number }
type DataPiece = {
  kind: 'data'
  count: number
  /** Distanza tra un simbolo e il successivo. */
  step: number
  voices: Voice[]
  length: number
  /** Le note scivolano da un estremo all'altro, per legarsi alle parti pulite vicine. */
  glide: [number, number]
  accent: (index: number) => number
  gap: number
  decay?: number
  hiss?: number
  click?: number
}

const clean = (length: number, paint: Paint, gap = 0.006): CleanPiece => ({ kind: 'clean', length, paint, gap })
const data = (count: number, step: number, voices: Voice[], options: Partial<DataPiece> = {}): DataPiece => ({
  kind: 'data', count, step, voices, length: step, glide: [1, 1], accent: () => 1, gap: 0.006, ...options,
})

/** Mette i pezzi in fila, uno dopo l'altro. */
function compose(pieces: (CleanPiece | DataPiece)[]): Score {
  const score: Score = { symbols: [], clean: [], duration: 0 }
  let now = 0
  for (const piece of pieces) {
    if (piece.kind === 'clean') {
      score.clean.push({ start: now, length: piece.length, paint: piece.paint })
      now += piece.length + piece.gap
      continue
    }
    const [from, to] = piece.glide
    for (let i = 0; i < piece.count; i++) {
      const shift = from + (to - from) * (piece.count > 1 ? i / (piece.count - 1) : 0)
      const voices = piece.voices.map(v => ({ ...v, pitches: v.pitches.map(p => p * shift) }))
      score.symbols.push({ start: now + i * piece.step, length: piece.length, voices, accent: piece.accent(i), decay: piece.decay })
    }
    const length = piece.count * piece.step
    if (piece.hiss) score.clean.push({ start: now, length, paint: hiss(piece.hiss) })
    if (piece.click) score.clean.push({ start: now - 0.012, length: 0.03, paint: hiss(piece.click, 0.012) })
    now += length + piece.gap
  }
  score.duration = now + 0.03
  return score
}

/** 16 note a distanza regolare: 4 bit. */
const spread = (low: number, high: number) => Array.from({ length: 16 }, (_, i) => low + ((high - low) * i) / 15)
/** 8 note della scala pentatonica, da `low` in su: 3 bit che non stonano mai con l'accordo. */
function pentatonic(root: number, low: number): number[] {
  const notes: number[] = []
  for (let note = low; notes.length < 8; note++) if ([0, 2, 4, 7, 9].includes((note - root) % 12)) notes.push(hertz(note))
  return notes
}

const TWO_VOICES: Voice[] = [
  { pitches: spread(1000, 1640), wave: 'soft', gain: 0.3 },
  { pitches: spread(1800, 2700), wave: 'soft', gain: 0.26 },
]
const TWO_PURE_VOICES: Voice[] = TWO_VOICES.map(v => ({ ...v, wave: 'sine', gain: 0.33 }))
const FOUR_VOICES: Voice[] = [
  { pitches: spread(900, 1440), wave: 'sine', gain: 0.2 },
  { pitches: spread(1620, 2370), wave: 'sine', gain: 0.2 },
  { pitches: spread(2560, 3460), wave: 'sine', gain: 0.19 },
  { pitches: spread(3660, 4710), wave: 'sine', gain: 0.2 },
]
const KEYPAD: Voice[] = [
  { pitches: spread(700, 1075), wave: 'sine', gain: 0.32 },
  { pitches: spread(1190, 1790), wave: 'sine', gain: 0.32 },
]

const chatter = (count: number, from: number, to: number) => data(count, 0.04, TWO_VOICES, { decay: 0.05, glide: [from, to] })
const radio = (count: number) => data(count, 0.045, FOUR_VOICES, { hiss: 0.13, click: 0.5, gap: 0.012 })
const NOTE = 0.0335
const C = 60
const F = 65
const G = 67
const arpeggio = (count: number, root: number) =>
  data(
    count,
    NOTE,
    [
      { pitches: pentatonic(root % 12, 69), wave: 'triangle', gain: 0.42 },
      { pitches: pentatonic(root % 12, 87), wave: 'square', gain: 0.26 },
    ],
    { gap: 0, accent: i => (i % 2 ? 0.85 : 1) },
  )
const melody = (note: number, bass: number) => clean(2 * NOTE, lead(note, bass), 0)

export const SOUNDS = {
  /** Botta e risposta: un fischio, una raffica, un altro fischio. */
  droid: compose([
    clean(0.14, whistle([1050, 2300, 1900])), chatter(5, 1.1, 0.9),
    clean(0.08, whistle([1500, 950])), chatter(6, 0.88, 1.05),
    clean(0.18, whistle([1300, 2600, 1500])), chatter(6, 1.12, 0.92),
    clean(0.08, whistle([1100, 1900])), chatter(5, 0.9, 1.1),
    clean(0.12, whistle([2400, 2850, 2300])), chatter(6, 1.1, 0.9),
    clean(0.28, whistle([1200, 2700, 2300, 2900], { speed: 16, depth: 0.03 })),
  ]),
  /** Una melodia che sale nota per nota, con gli arpeggi in mezzo. */
  gameboy: compose([
    melody(72, C), arpeggio(6, C), melody(76, C), arpeggio(6, C),
    melody(77, F), arpeggio(6, F), melody(81, F), arpeggio(6, F),
    melody(79, G), arpeggio(6, G), melody(83, G), arpeggio(6, G),
    arpeggio(2, G), clean(0.36, jingle),
  ]),
  /** Squillo, radio, bip, radio: come una chiamata che si aggancia. */
  codec: compose([
    clean(0.26, ring, 0.03), radio(4), clean(0.055, tone([86], 0.4, 'soft'), 0.02), radio(3),
    clean(0.24, ring, 0.03), radio(4), clean(0.055, tone([91], 0.4, 'soft'), 0.02), radio(3),
    clean(0.07, tone([86], 0.4, 'soft'), 0.015), clean(0.15, tone([91], 0.4, 'soft', 0.06)),
  ]),
  /** Compone il numero, poi ogni tono pulito risponde a una raffica. */
  modem: compose([
    clean(0.08, tone([76, 81], 0.28), 0.015), data(6, 0.058, KEYPAD, { length: 0.046 }),
    clean(0.13, tone([93, 81], 0.3)), data(4, 0.04, TWO_PURE_VOICES),
    clean(0.08, tone([88, 76], 0.3)), data(4, 0.04, TWO_PURE_VOICES),
    clean(0.08, tone([93, 81], 0.3)), data(4, 0.046, FOUR_VOICES, { hiss: 0.18 }),
    clean(0.07, tone([88, 95], 0.28)), data(3, 0.046, FOUR_VOICES, { hiss: 0.18 }),
    clean(0.28, tone([81, 88, 93], 0.24, 'sine', 0.1)),
  ]),
}
export type SoundName = keyof typeof SOUNDS
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[]

export const bitsOf = (voice: Voice) => Math.log2(voice.pitches.length)
for (const name of SOUND_NAMES) {
  const room = SOUNDS[name].symbols.flatMap(s => s.voices).reduce((sum, v) => sum + bitsOf(v), 0)
  if (room < WORD_BYTES * 8) throw new Error(`Il suono "${name}" porta solo ${room} bit`)
}

// --- Dal codice al suono ---

/** Rumore sempre uguale: cambiano solo i dati. */
function steadyNoise(): () => number {
  let seed = 5
  return () => (seed = (seed * 48271) % 2147483647) / 1073741823.5 - 1
}

export function render(name: SoundName, code: number[], seed: number, rate = RATE): Float32Array<ArrayBuffer> {
  const { symbols, clean: parts, duration } = SOUNDS[name]
  const bits = scramble(protect(code), seed).flatMap(byte => [7, 6, 5, 4, 3, 2, 1, 0].map(i => (byte >> i) & 1))
  const canvas: Canvas = { out: new Float32Array(Math.round(duration * rate)), rate, noise: steadyNoise() }
  let used = 0
  for (const { start, length, voices, accent, decay } of symbols) {
    const first = Math.round(start * rate)
    for (const voice of voices) {
      let choice = 0
      for (let i = 0; i < bitsOf(voice); i++) choice = choice * 2 + (bits[used++] ?? 0)
      const pitch = voice.pitches[choice]
      for (let i = 0; i < Math.trunc(length * rate); i++) {
        const t = i / rate
        const edge = Math.min(1, t / 0.003, (length - t) / 0.003) * (decay ? 0.55 + 0.45 * Math.exp(-t / decay) : 1)
        canvas.out[first + i] += voice.gain * accent * edge * timbre(voice.wave, pitch, t)
      }
    }
  }
  for (const part of parts) part.paint(canvas, part.start, part.length)
  return canvas.out
}

/** Solo le parti pulite, che sono sempre uguali: servono a riconoscere il suono mentre comincia. */
export function paintClean(name: SoundName): Float32Array {
  const { clean: parts, duration } = SOUNDS[name]
  const canvas: Canvas = { out: new Float32Array(Math.round(duration * RATE)), rate: RATE, noise: steadyNoise() }
  for (const part of parts) part.paint(canvas, part.start, part.length)
  return canvas.out
}
