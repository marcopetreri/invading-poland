// Dal suono al codice, ascoltando il microfono in continuo.
// Il telefono di chi ospita sa già quale dei quattro suoni aspettarsi: glielo dice il suo QR.

import { PROOF_BYTES, repair, scramble, WORD_BYTES } from './reed-solomon.ts'
import { bitsOf, paintClean, RATE, SOUNDS, WAVES, type SoundName } from './sounds.ts'

/** Per capire i suoni bastano 16 kHz. */
const LOW_RATE = 16_000
const RATIO = RATE / LOW_RATE
const SIZE = 2048
/** Un'analisi ogni 5 millesimi di secondo. */
const HOP = 80
const HOP_SECONDS = HOP / LOW_RATE
/** Oltre questa frequenza a 16 kHz non resta niente di utile. */
const HIGHEST = 6900
/** Quota dei due simboli precedenti che si toglie da ogni simbolo: è l'eco della stanza. */
const ECHO = [0.32, 0.14]
/** Parte dello spettro che conta. Sotto i 390 Hz c'è soprattutto la voce delle persone. */
const FIRST_BIN = 50
const LAST_BIN = 900

/** Quanta parte iniziale del suono serve per riconoscerlo. */
const OPENING_SECONDS = 0.5
const OPENING_HOPS = Math.ceil(OPENING_SECONDS / HOP_SECONDS)
/** Somiglianza minima con l'inizio vero, da 0 a 1. Le voci delle persone arrivano a 0,35, e a 0,55 con il Game Boy. */
const LIKENESS: Record<SoundName, number> = { droid: 0.45, gameboy: 0.62, codec: 0.45, modem: 0.5 }
/** Nitidezza minima delle note: sotto c'è solo rumore, e non vale la pena di provare a capirlo. */
const SHARP = 0.07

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
    const r = re[i]
    re[i] = re[j]
    re[j] = r
    const m = im[i]
    im[i] = im[j]
    im[j] = m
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

/** Gli spettri più recenti, uno ogni `HOP`, con una finestra lunga quanto un simbolo. */
class Spectra {
  private readonly window: Float32Array
  private readonly rows: Float32Array[]
  private readonly re = new Float32Array(SIZE)
  private readonly im = new Float32Array(SIZE)

  constructor(symbolLength: number, keep: number) {
    const length = Math.round((symbolLength - 0.003) * LOW_RATE)
    const rise = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, x / 0.125))
    this.window = Float32Array.from({ length }, (_, i) => Math.min(rise(i / length), rise(1 - i / length)))
    this.rows = Array.from({ length: keep }, () => new Float32Array(SIZE / 2))
  }

  get length() {
    return this.window.length
  }

  at(frame: number): Float32Array {
    return this.rows[((frame % this.rows.length) + this.rows.length) % this.rows.length]
  }

  add(frame: number, samples: Float32Array, from: number) {
    const { re, im, window } = this
    re.fill(0)
    im.fill(0)
    for (let i = 0; i < window.length; i++) re[i] = samples[from + i] * window[i]
    fourier(re, im)
    const row = this.at(frame)
    let energy = 0
    for (let i = FIRST_BIN; i < SIZE / 2; i++) {
      row[i] = Math.hypot(re[i], im[i])
      if (i < LAST_BIN) energy += row[i] ** 2
    }
    const scale = 1 / (Math.sqrt(energy) + 1e-9)
    for (let i = FIRST_BIN; i < SIZE / 2; i++) row[i] *= scale
  }
}

/** Quanto è forte ogni nota possibile, per tutti i simboli e le voci in fila. */
type Heard = Float32Array
/** Un punto dello spettro da guardare per una nota: la nota stessa o una sua armonica. */
type Spot = { bin: number; share: number; weight: number }
type Slot = { from: number; bits: number; spots: Spot[][] }
type Step = { spectra: Spectra; at: number; echoes: { at: number; share: number }[]; slots: Slot[] }

/** Dove guardare, nello spettro, per leggere un suono. */
function layout(name: SoundName, keep: number) {
  const { symbols } = SOUNDS[name]
  const spectra = new Map<number, Spectra>()
  for (const { length } of symbols) if (!spectra.has(length)) spectra.set(length, new Spectra(length, keep))
  let size = 0
  const steps = symbols.map((symbol): Step => {
    const at = Math.round(symbol.start / HOP_SECONDS)
    return {
      spectra: spectra.get(symbol.length)!,
      at,
      echoes: ECHO.map((share, i) => ({ share, at: at + Math.round(-((i + 1) * symbol.length + 0.004) / HOP_SECONDS) })),
      slots: symbol.voices.map((voice, v) => {
        // Le armoniche della voce più bassa cadono sulle note delle altre: lì conta solo la nota.
        const harmonics = WAVES[voice.wave].slice(0, v === 0 && symbol.voices.length > 1 ? 1 : 3)
        const spots = voice.pitches.map(note =>
          harmonics.flatMap((level, h) => {
            const pitch = note * (h + 1)
            if (pitch > HIGHEST || (h > 0 && level < 0.2)) return []
            const x = (pitch * SIZE) / LOW_RATE
            return { bin: Math.trunc(x), share: x - Math.trunc(x), weight: Math.sqrt(level) }
          }),
        )
        size += spots.length
        return { from: size - spots.length, bits: bitsOf(voice), spots }
      }),
    }
  })
  return { spectra: [...spectra.values()], steps, size, slots: steps.flatMap(step => step.slots) }
}
type Layout = ReturnType<typeof layout>

const levelAt = (row: Float32Array, { bin, share }: Spot) => row[bin] + (row[bin + 1] - row[bin]) * share

/** Legge i primi `count` simboli, se il suono comincia all'analisi numero `start`. */
function read({ steps, size }: Layout, start: number, count = steps.length): Heard {
  const heard = new Float32Array(size)
  for (let s = 0; s < count; s++) {
    const { spectra, at, echoes, slots } = steps[s]
    const now = spectra.at(start + at)
    const before = echoes.map(echo => spectra.at(start + echo.at))
    for (const { from, spots } of slots) {
      for (let n = 0; n < spots.length; n++) {
        for (const spot of spots[n]) {
          let level = levelAt(now, spot)
          for (let e = 0; e < echoes.length; e++) level -= echoes[e].share * levelAt(before[e], spot)
          if (level > 0) heard[from + n] += spot.weight * level
        }
      }
    }
  }
  return heard
}

/** Quanto una nota spicca sulle altre, in media: è massimo quando l'inizio è quello giusto. */
function sharpness({ slots }: Layout, heard: Heard, count = slots.length): number {
  let total = 0
  for (let i = 0; i < count; i++) {
    const { from, spots } = slots[i]
    let best = 0
    let sum = 0
    for (let n = 0; n < spots.length; n++) {
      best = Math.max(best, heard[from + n])
      sum += heard[from + n]
    }
    total += best - sum / spots.length
  }
  return total / count
}

/** Un codice atteso: quanti byte, e con quale `seed` è stato mescolato. */
export type Expected = { size: number; seed: number }

/** Restituisce il codice, o null se ci sono troppi errori. */
function understand({ slots }: Layout, heard: Heard, { size, seed }: Expected): number[] | null {
  const bits: number[] = []
  const trust: number[] = []
  for (const { from, bits: count, spots } of slots) {
    let best = 0
    for (let n = 1; n < spots.length; n++) if (heard[from + n] > heard[from + best]) best = n
    let second = 0
    for (let n = 0; n < spots.length; n++) if (n !== best) second = Math.max(second, heard[from + n])
    for (let b = count - 1; b >= 0; b--) {
      bits.push((best >> b) & 1)
      trust.push((heard[from + best] - second) / (heard[from + best] + 1e-9))
    }
  }
  const positions = Array.from({ length: WORD_BYTES }, (_, i) => i)
  const word = scramble(positions.map(i => bits.slice(i * 8, i * 8 + 8).reduce((byte, bit) => byte * 2 + bit, 0)), seed)
  const byteTrust = positions.map(i => Math.min(...trust.slice(i * 8, i * 8 + 8)))
  const byDoubt = [...positions].sort((a, b) => byteTrust[a] - byteTrust[b])
  // Rinuncia via via ai byte più incerti.
  for (let count = 0; count <= WORD_BYTES - size - PROOF_BYTES; count++) {
    const code = repair(word, size, byDoubt.slice(0, count))
    if (code) return code
  }
  return null
}

/** Media di tre campioni alla volta: toglie anche gli acuti che a 16 kHz diventerebbero disturbo. */
function slowDown(samples: Float32Array): Float32Array {
  return Float32Array.from({ length: Math.floor(samples.length / RATIO) }, (_, i) => {
    let sum = 0
    for (let k = 0; k < RATIO; k++) sum += samples[i * RATIO + k]
    return sum / RATIO
  })
}

/** Le parti pulite dei primi istanti: riconoscerle dice subito che qualcuno sta entrando. */
function opening(name: SoundName) {
  const { symbols } = SOUNDS[name]
  const spectra = new Spectra(symbols[0].length, 1)
  const sound = slowDown(paintClean(name))
  const seconds = spectra.length / LOW_RATE
  const rows: { at: number; row: Float32Array }[] = []
  for (let at = 0; at * HOP_SECONDS < OPENING_SECONDS; at++) {
    const from = at * HOP_SECONDS
    if (symbols.some(symbol => symbol.start < from + seconds && symbol.start + symbol.length > from)) continue
    spectra.add(0, sound, at * HOP)
    rows.push({ at, row: spectra.at(0).slice() })
  }
  return rows
}

export interface EarEvents {
  /** Il suono è cominciato: qualcuno sta entrando. */
  hearing(): void
  /** Capito: il codice, e quale era tra quelli attesi. */
  understood(code: number[], which: number): void
  /** Il suono è finito e non si è capito. */
  missed(): void
}

/** Riconosce un suono in un flusso continuo a 48 kHz. */
export class Ear {
  private readonly name: SoundName
  private readonly expected: Expected[]
  private readonly events: EarEvents
  private readonly layout: Layout
  private readonly opening: ReturnType<typeof opening>
  private readonly longest: number
  /** Analisi tra l'inizio del suono e l'ultimo simbolo. */
  private readonly reach: number
  private samples = new Float32Array(0)
  private frame = 0
  /** Le ultime letture, per trovare quella più nitida. */
  private recent: { start: number; score: number; heard: Heard }[] = []
  /** Dove il suono può essere cominciato. Sono più d'uno se si ripete qualcosa di simile all'inizio. */
  private openings: { start: number; likeness: number }[] = []
  /** La lettura più nitida del suono in corso. */
  private best: { score: number; heard: Heard } | null = null
  /** Ascolti non capiti: lo stesso codice viene ripetuto, e sommandoli il rumore si attenua. */
  private past: Heard[] = []
  private quietUntil = 0

  constructor(name: SoundName, expected: Expected[], events: EarEvents) {
    this.name = name
    this.expected = expected
    this.events = events
    const last = Math.round(SOUNDS[name].symbols.at(-1)!.start / HOP_SECONDS)
    this.reach = last + 1
    this.layout = layout(name, last + 40)
    this.opening = opening(name)
    this.longest = Math.max(...this.layout.spectra.map(s => s.length))
  }

  push(chunk: Float32Array) {
    const joined = new Float32Array(this.samples.length + chunk.length)
    joined.set(this.samples)
    joined.set(chunk, this.samples.length)
    const slow = slowDown(joined)
    let from = 0
    for (; from + this.longest <= slow.length; from += HOP) {
      for (const spectra of this.layout.spectra) spectra.add(this.frame, slow, from)
      this.frame++
      this.step()
    }
    this.samples = joined.slice(from * RATIO)
  }

  private step() {
    const { frame } = this
    this.notice(frame - OPENING_HOPS)
    const start = frame - this.reach
    const heard = read(this.layout, start)
    const score = sharpness(this.layout, heard)
    this.recent.push({ start, score, heard })
    if (this.recent.length > 40) this.recent.shift()
    const peak = this.recent.at(-3)
    // Ogni prova a vuoto può dare per caso un codice sbagliato: si prova solo dove le note sono più nitide che mai.
    if (peak && peak.score > SHARP && this.recent.every(r => r.score <= peak.score) && this.isLikely(peak.start)) this.attempt(peak)
    if (!this.openings.length || start <= this.openings.at(-1)!.start + 20) return
    if (this.best) this.past = [this.best.heard, ...this.past].slice(0, 3)
    this.forget(OPENING_HOPS / 2)
    this.events.missed()
  }

  private forget(quiet: number) {
    this.openings = []
    this.best = null
    this.quietUntil = this.frame + quiet
  }

  /** Se si è riconosciuto l'inizio del suono, la lettura giusta è lì vicino. */
  private isLikely(start: number) {
    return start > this.quietUntil - this.reach && (!this.openings.length || this.openings.some(one => Math.abs(start - one.start) < 12))
  }

  private attempt({ start, score, heard }: { start: number; score: number; heard: Heard }) {
    const sum = (list: Heard[]) => heard.map((x, i) => list.reduce((total, one) => total + one[i], x))
    const readings = [heard, ...this.past.map(one => sum([one]))]
    if (this.past.length > 1) readings.push(sum(this.past))
    for (const reading of readings) {
      for (const [which, expected] of this.expected.entries()) {
        const code = understand(this.layout, reading, expected)
        if (!code) continue
        this.past = []
        // La coda di un suono può somigliare a un inizio: si riascolta solo quando è finito.
        this.forget(start + SOUNDS[this.name].duration / HOP_SECONDS + OPENING_HOPS - this.frame)
        return this.events.understood(code, which)
      }
    }
    if (this.openings.length && score > (this.best?.score ?? 0)) this.best = { score, heard }
  }

  /** Si accorge del suono dalle sue prime parti pulite. */
  private notice(start: number) {
    if (start < 0 || this.frame < this.quietUntil) return
    const [spectra] = this.layout.spectra
    let likeness = 0
    for (const { at, row } of this.opening) {
      const now = spectra.at(start + at)
      for (let i = FIRST_BIN; i < LAST_BIN; i++) likeness += row[i] * now[i]
    }
    likeness /= this.opening.length
    if (likeness <= LIKENESS[this.name]) return
    const last = this.openings.at(-1)
    if (last && start <= last.start + 40) {
      // La somiglianza cresce fino all'inizio vero: conta il punto più alto.
      if (likeness > last.likeness) Object.assign(last, { start, likeness })
      return
    }
    this.openings.push({ start, likeness })
    if (!last) this.events.hearing()
  }
}
