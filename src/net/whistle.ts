// Trasforma un codice in fischi da droide e viceversa. Non usa nulla del browser.
//
// Un fischio che sale segna l'inizio. Poi due voci cambiano nota insieme, scivolando da una all'altra:
// ogni nota porta 11 bit. I byte di controllo in fondo correggono le note capite male.

export const RATE = 48_000
export const CODE_BYTES = 57
const CHECK_BYTES = 14
/** Byte di controllo mai usati per correggere: servono a scartare i codici ricostruiti male. */
const PROOF_BYTES = 2

const VOICES = [
  { bits: 5, low: 900, step: 42 },
  { bits: 6, low: 2400, step: 50 },
]
const GAIN = 0.42
/** Durata delle note in secondi, a ripetizione: un ritmo irregolare suona meno meccanico. */
const RHYTHM = [0.046, 0.046, 0.046, 0.06, 0.046, 0.046, 0.074]
const GLIDE = 0.014
const SWEEP = 0.18
const TAIL = 0.14
/** Quota della nota precedente che si toglie da ogni nota: è l'eco della stanza. */
const ECHO = 0.35

const NOTES = Math.ceil(((CODE_BYTES + CHECK_BYTES) * 8) / VOICES.reduce((sum, v) => sum + v.bits, 0))
const STARTS = [0]
for (let n = 0; n < NOTES; n++) STARTS.push(STARTS[n] + RHYTHM[n % RHYTHM.length])
const END = STARTS[NOTES]

// --- Correzione degli errori: Reed-Solomon su GF(256) ---

const EXP = new Uint8Array(512)
const LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x
  LOG[x] = i
  x = (x << 1) ^ (x & 128 ? 0x11d : 0)
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0)
const inverse = (a: number) => EXP[255 - LOG[a]]
const mulPoly = (a: number[], b: number[]) => {
  const out = Array<number>(a.length + b.length - 1).fill(0)
  a.forEach((x, i) => b.forEach((y, j) => (out[i + j] ^= mul(x, y))))
  return out
}
/** Coefficienti dal grado più alto. */
const evaluate = (poly: number[], x: number) => poly.reduce((y, c) => mul(y, x) ^ c, 0)
/** Coefficienti dal grado più basso. */
const evaluateLow = (poly: number[], x: number) => poly.reduceRight((y, c) => mul(y, x) ^ c, 0)

let generator = [1]
for (let i = 0; i < CHECK_BYTES; i++) generator = mulPoly(generator, [1, EXP[i]])

function protect(code: number[]): number[] {
  const rest = [...code, ...Array<number>(CHECK_BYTES).fill(0)]
  for (let i = 0; i < code.length; i++) {
    const factor = rest[i]
    generator.forEach((g, j) => (rest[i + j] ^= mul(g, factor)))
  }
  return [...code, ...rest.slice(code.length)]
}

/** `doubtful` sono le posizioni da ricostruire. Restituisce null se gli errori sono troppi. */
function repair(word: number[], doubtful: number[]): number[] | null {
  const syndromes = Array.from({ length: CHECK_BYTES }, (_, i) => evaluate(word, EXP[i]))
  if (syndromes.every(s => s === 0)) return word.slice(0, CODE_BYTES)
  const locator = (at: number) => EXP[word.length - 1 - at]

  // Berlekamp-Massey, partendo dalle posizioni già note
  let sigma = doubtful.reduce((poly, at) => mulPoly(poly, [1, locator(at)]), [1])
  let previous = sigma
  let degree = doubtful.length
  let gap = 1
  let scale = 1
  for (let r = doubtful.length; r < CHECK_BYTES; r++) {
    const delta = sigma.reduce((sum, c, i) => (i <= r ? sum ^ mul(c, syndromes[r - i]) : sum), 0)
    if (delta === 0) {
      gap++
      continue
    }
    const factor = mul(delta, inverse(scale))
    const shifted = [...Array<number>(gap).fill(0), ...previous.map(c => mul(c, factor))]
    const next = Array.from({ length: Math.max(sigma.length, shifted.length) }, (_, i) => (sigma[i] ?? 0) ^ (shifted[i] ?? 0))
    if (2 * degree <= r + doubtful.length) {
      previous = sigma
      degree = r + 1 + doubtful.length - degree
      scale = delta
      gap = 1
    } else gap++
    sigma = next
  }
  while (sigma.at(-1) === 0) sigma.pop()
  const errors = sigma.length - 1 - doubtful.length
  if (doubtful.length + 2 * errors > CHECK_BYTES - PROOF_BYTES) return null

  const omega = mulPoly(syndromes, sigma).slice(0, CHECK_BYTES)
  const out = [...word]
  let found = 0
  for (let at = 0; at < word.length; at++) {
    const x = locator(at)
    const root = inverse(x)
    if (evaluateLow(sigma, root) !== 0) continue
    found++
    const slope = evaluateLow(sigma.map((c, i) => (i % 2 ? c : 0)).slice(1), root)
    if (slope === 0) return null
    out[at] ^= mul(x, mul(evaluateLow(omega, root), inverse(slope)))
  }
  if (found !== sigma.length - 1) return null
  return generator.slice(1).every((_, i) => evaluate(out, EXP[i]) === 0) ? out.slice(0, CODE_BYTES) : null
}

/** Mescola i bit in modo fisso, così dati ripetitivi non danno note ripetitive. Applicata due volte si annulla. */
function scramble(bytes: number[]): number[] {
  let state = 0x5a
  return bytes.map(b => b ^ (state = (state * 141 + 57) & 255))
}

// --- Dal codice al suono ---

/** Il fischio iniziale, dalla nota più bassa alla più alta. */
function sweep(t: number): number {
  const low = VOICES[0].low
  const high = VOICES[1].low + VOICES[1].step * 2 ** VOICES[1].bits
  const k = Math.log(high / low) / SWEEP
  return Math.sin((2 * Math.PI * low * (Math.exp(k * t) - 1)) / k) * Math.min(1, t / 0.01, (SWEEP - t) / 0.01)
}

export function whistle(code: number[], rate: number): Float32Array<ArrayBuffer> {
  if (code.length !== CODE_BYTES) throw new RangeError(`Il codice da fischiare è di ${code.length} byte`)
  const bytes = scramble(protect(code))
  let bit = 0
  const take = (count: number) => {
    let value = 0
    for (let i = 0; i < count; i++, bit++) value = value * 2 + (((bytes[bit >> 3] ?? 0) >> (7 - (bit & 7))) & 1)
    return value
  }
  const pitches = Array.from({ length: NOTES }, () => VOICES.map(v => v.low + v.step * take(v.bits)))
  const out = new Float32Array(Math.round((SWEEP + END + TAIL) * rate))
  const phases = VOICES.map(() => 0)
  let n = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate - SWEEP
    if (t < 0) {
      out[i] = 2 * GAIN * sweep(i / rate)
      continue
    }
    while (n < NOTES - 1 && t >= STARTS[n + 1]) n++
    const x = Math.min(1, (t - STARTS[n]) / GLIDE)
    const slide = x * x * (3 - 2 * x)
    const tail = Math.max(0, (t - END) / TAIL)
    const volume = GAIN * Math.min(1, t / 0.008) * (1 - tail)
    VOICES.forEach((_, v) => {
      const from = pitches[Math.max(0, n - 1)][v]
      const pitch = (from + (pitches[n][v] - from) * slide) * (1 + 0.5 * tail) // si chiude con un guizzo in su
      phases[v] += (2 * Math.PI * pitch) / rate
      out[i] += volume * Math.sin(phases[v])
    })
  }
  return out
}

// --- Dal suono al codice ---

/** Quanto è forte ogni nota possibile: per istante, voce e nota. */
type Heard = number[][][]

function strength(x: Float32Array, from: number, window: Float32Array, pitch: number): number {
  const k = 2 * Math.cos((2 * Math.PI * pitch) / RATE)
  let a = 0
  let b = 0
  for (let i = 0; i < window.length; i++) {
    const next = x[from + i] * window[i] + k * a - b
    b = a
    a = next
  }
  return Math.sqrt(Math.max(0, a * a + b * b - k * a * b))
}

function hear(x: Float32Array, at: number): Heard {
  const settle = GLIDE * 0.8
  return Array.from({ length: NOTES }, (_, n) => {
    const length = Math.floor((STARTS[n + 1] - STARTS[n] - settle) * RATE)
    const window = Float32Array.from({ length }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / length) / length)
    const from = at + Math.round((SWEEP + STARTS[n] + settle) * RATE)
    return VOICES.map(v => Array.from({ length: 2 ** v.bits }, (_, i) => strength(x, from, window, v.low + v.step * i)))
  })
}

const sum = (a: Heard, b: Heard): Heard => a.map((voices, n) => voices.map((notes, v) => notes.map((s, i) => s + b[n][v][i])))

function understand(heard: Heard): number[] | null {
  const bits: number[] = []
  const trust: number[] = []
  heard.forEach((voices, n) =>
    voices.forEach((notes, v) => {
      const levels = notes.map((s, i) => s - (n ? ECHO * heard[n - 1][v][i] : 0))
      const best = levels.indexOf(Math.max(...levels))
      const other = Math.max(0, ...levels.filter((_, i) => Math.abs(i - best) > 1))
      for (let b = VOICES[v].bits - 1; b >= 0; b--) {
        bits.push((best >> b) & 1)
        trust.push(1 - other / (levels[best] + 1e-12))
      }
    }),
  )
  const positions = Array.from({ length: CODE_BYTES + CHECK_BYTES }, (_, i) => i)
  const word = scramble(positions.map(i => bits.slice(i * 8, i * 8 + 8).reduce((value, b) => value * 2 + b, 0)))
  const byteTrust = positions.map(i => Math.min(...trust.slice(i * 8, i * 8 + 8)))
  const byDoubt = [...positions].sort((a, b) => byteTrust[a] - byteTrust[b])
  // Rinuncia via via ai byte più incerti.
  for (let count = 0; count <= CHECK_BYTES - PROOF_BYTES; count += 2) {
    const code = repair(word, byDoubt.slice(0, count))
    if (code) return code
  }
  return null
}

const STRIDE = 4
const SWEEP_SAMPLES = Math.round(SWEEP * RATE)
const MESSAGE_SAMPLES = Math.ceil((SWEEP + END) * RATE)
const SWEEP_REFERENCE = Float32Array.from({ length: Math.floor(SWEEP_SAMPLES / STRIDE) }, (_, i) => sweep((i * STRIDE) / RATE))
const SWEEP_ENERGY = SWEEP_REFERENCE.reduce((total, s) => total + s * s, 0)
const LIKENESS = 0.3
const MEMORY = 3

/** Riceve l'audio a 48 kHz un pezzo alla volta e restituisce il codice quando lo riconosce. */
export class Ear {
  private readonly buffer = new Float32Array(MESSAGE_SAMPLES * 3)
  private filled = 0
  private scanned = 0
  private starts: { at: number; likeness: number }[] = []
  /** Tentativi non capiti: sommati ai successivi, il rumore si attenua e il messaggio no. */
  private missed: Heard[] = []

  /** `onAttempt` viene chiamata a ogni messaggio ascoltato per intero, capito o no. */
  push(samples: Float32Array, onAttempt: (understood: boolean) => void = () => {}): number[] | null {
    if (this.filled + samples.length > this.buffer.length) this.forget()
    this.buffer.set(samples, this.filled)
    this.filled += samples.length
    this.scan()
    while (this.starts.length && this.starts[0].at + MESSAGE_SAMPLES <= this.filled) {
      const heard = hear(this.buffer, this.starts.shift()!.at)
      const all = this.missed.reduce(sum, heard)
      let code = understand(heard)
      for (const past of this.missed) code ??= understand(sum(heard, past))
      if (this.missed.length > 1) code ??= understand(all)
      onAttempt(code !== null)
      this.missed = code ? [] : [heard, ...this.missed].slice(0, MEMORY)
      if (code) return code
    }
    return null
  }

  private forget() {
    const drop = Math.min(this.scanned, this.starts[0]?.at ?? this.scanned)
    this.buffer.copyWithin(0, drop, this.filled)
    this.filled -= drop
    this.scanned -= drop
    for (const start of this.starts) start.at -= drop
  }

  /** Cerca il fischio iniziale nell'audio appena arrivato. */
  private scan() {
    const x = this.buffer
    const length = SWEEP_REFERENCE.length
    if (this.scanned + SWEEP_SAMPLES >= this.filled) return
    let energy = 0
    for (let i = 0; i < length; i++) energy += x[this.scanned + i * STRIDE] ** 2
    for (; this.scanned + SWEEP_SAMPLES < this.filled; this.scanned += STRIDE) {
      let match = 0
      for (let i = 0; i < length; i++) match += x[this.scanned + i * STRIDE] * SWEEP_REFERENCE[i]
      const likeness = Math.abs(match) / Math.sqrt(SWEEP_ENERGY * energy + 1e-9)
      const last = this.starts.at(-1)
      if (likeness > LIKENESS) {
        const start = { at: this.scanned, likeness }
        if (!last || this.scanned - last.at > SWEEP_SAMPLES) this.starts.push(start)
        else if (likeness > last.likeness) this.starts[this.starts.length - 1] = start
      }
      energy += x[this.scanned + length * STRIDE] ** 2 - x[this.scanned] ** 2
    }
  }
}
