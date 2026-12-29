import { expect, test } from 'vitest'
import { Ear, type Expected } from './listen'
import { protect, repair, scramble, WORD_BYTES } from './reed-solomon'
import { RATE, render, SOUND_NAMES } from './sounds'

const code = Array.from({ length: 20 }, (_, i) => (i * 73 + 11) % 256)
const silence = (seconds: number) => new Float32Array(Math.round(seconds * RATE))

/** Ascolta a pezzi, come dal microfono. */
function listen(name: (typeof SOUND_NAMES)[number], expected: Expected[], ...audio: Float32Array[]) {
  const events: unknown[] = []
  const ear = new Ear(name, expected, {
    hearing: () => events.push('hearing'),
    missed: () => events.push('missed'),
    understood: (heard, which) => events.push({ heard, which }),
  })
  for (const part of audio) for (let i = 0; i < part.length; i += 1024) ear.push(part.subarray(i, i + 1024))
  return events
}

test.each(SOUND_NAMES)('%s: si accorge del suono, poi capisce il codice', name => {
  const events = listen(name, [{ size: 20, seed: 5 }], silence(0.4), render(name, code, 5), silence(0.5))
  expect(events).toEqual(['hearing', { heard: code, which: 0 }])
})

test.each(SOUND_NAMES)('%s: due suoni di fila portano due codici diversi', name => {
  const secret = [...code.slice(5), 1, 2, 3, 4, 5, 6]
  const expected = [{ size: 20, seed: 4 }, { size: 20, seed: 5 }, { size: 21, seed: 6 }]
  const events = listen(name, expected, silence(0.4), render(name, code, 5), silence(0.25), render(name, secret, 6), silence(0.5))
  expect(events.filter(e => typeof e === 'object')).toEqual([{ heard: code, which: 1 }, { heard: secret, which: 2 }])
})

test('la risposta a un altro QR si sente ma non si capisce', () => {
  expect(listen('codec', [{ size: 20, seed: 5 }], silence(0.4), render('codec', code, 9), silence(2))).toEqual(['hearing', 'missed'])
})

test('un altro suono non viene scambiato per quello atteso', () => {
  expect(listen('droid', [{ size: 20, seed: 5 }], silence(0.4), render('modem', code, 5), silence(1))).toEqual([])
})

test.each([20, 21])('codice di %i byte: corregge due byte sbagliati e uno incerto', size => {
  const original = Array.from({ length: size }, (_, i) => i * 9)
  const word = protect(original)
  expect(word).toHaveLength(WORD_BYTES)
  word[2] ^= 80
  word[25] ^= 7
  word[9] = 0
  expect(repair(word, size, [9])).toEqual(original)
})

test('mescolare due volte con lo stesso numero riporta il codice com’era', () => {
  expect(scramble(scramble(code, 3), 3)).toEqual(code)
  expect(scramble(scramble(code, 3), 4)).not.toEqual(code)
})
