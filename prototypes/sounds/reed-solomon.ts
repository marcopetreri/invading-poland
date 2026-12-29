// Correzione degli errori: Reed-Solomon su GF(256), come in src/net/whistle.ts ma per codici di 20 byte.

export const CODE_BYTES = 20
export const CHECK_BYTES = 8
/** Byte di controllo mai usati per correggere: servono a scartare i codici ricostruiti male. */
export const PROOF_BYTES = 2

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

export function protect(code: number[]): number[] {
  const rest = [...code, ...Array<number>(CHECK_BYTES).fill(0)]
  for (let i = 0; i < code.length; i++) {
    const factor = rest[i]
    generator.forEach((g, j) => (rest[i + j] ^= mul(g, factor)))
  }
  return [...code, ...rest.slice(code.length)]
}

/** `doubtful` sono le posizioni da ricostruire. Restituisce null se gli errori sono troppi. */
export function repair(word: number[], doubtful: number[]): number[] | null {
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
export function scramble(bytes: number[]): number[] {
  let state = 0x5a
  return bytes.map(b => b ^ (state = (state * 141 + 57) & 255))
}
