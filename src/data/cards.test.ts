import { expect, test } from 'vitest'
import { HAND_SIZE, MAX_PLAYERS } from '../game/engine.ts'
import cards from './cards.it.json'

test('le carte nere hanno tanti spazi quante carte da giocare', () => {
  for (const { text, pick } of cards.black) expect(Math.max(1, text.split('_').length - 1), text).toBe(pick)
})

test('nessuna carta doppia, vuota o con residui di impaginazione', () => {
  const texts = [...cards.black.map(card => card.text), ...cards.white]
  expect(new Set(texts).size).toBe(texts.length)
  for (const text of texts) {
    expect(text).toBe(text.trim())
    expect(text).toMatch(/\p{L}|_/u)
    expect(text).not.toMatch(/[\\{}]| {2}/)
  }
  expect(cards.white.filter(text => text.includes('_'))).toEqual([])
})

test('le carte bastano per il tavolo più grande', () => {
  const largestPick = Math.max(...cards.black.map(card => card.pick))
  expect(cards.white.length).toBeGreaterThan(MAX_PLAYERS * (HAND_SIZE + largestPick))
})

test('la licenza viaggia con le carte', () => {
  expect(cards.license).toContain('CC BY-NC-SA 2.0 IT')
})
