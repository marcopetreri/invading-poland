import { expect, test } from 'vitest'
import data from '../data/cards.it.json'
import { fill } from './fill'

const read = (text: string, pick: number, cards: string[]) =>
  fill({ text, pick }, cards).map(p => ('text' in p ? p.text : `[${p.answer ?? ''}]`)).join('')

test('la risposta riempie lo spazio, senza il suo punto finale', () => {
  expect(read('Amo _.', 1, ['I gatti.'])).toBe('Amo [I gatti].')
  expect(read('Amo _ e _!', 2, ['Uno.'])).toBe('Amo [Uno] e []!')
  expect(read('Perché?', 1, ['Boh...'])).toBe('Perché? [Boh...]')
  expect(read('Chi?', 2, ['Io.', 'Tu.'])).toBe('Chi? [Io] / [Tu]')
})

test('ogni carta nera ha tanti spazi quante sono le carte da giocare', () => {
  for (const card of data.black) expect(fill(card, []).filter(p => 'answer' in p), card.text).toHaveLength(card.pick)
})
