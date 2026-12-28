// Crea src/data/cards.it.json dai mazzi di https://github.com/TakFog/json-against-humanity-ita
//
//   git clone https://github.com/TakFog/json-against-humanity-ita <cartella>
//   npm run cards -- <cartella>
//
// Le carte restano tutte: toglie solo i doppioni e corregge i refusi elencati qui sotto.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

interface Source {
  blackCards: { text: string; pick: number }[]
  whiteCards: string[]
}

const DECKS = ['cah-ita-originale-federico-sfoltita.json', 'cah-ita-espansione-cah42proj.json']

const TYPOS: [wrong: string, right: string][] = [
  // Nere
  ['Si, ho ucciso', 'Sì, ho ucciso'],
  ["C'è un app per", "C'è un'app per"],
  ['Mosè scateno', 'Mosè scatenò'],
  ['bianchi Ii introdussero', 'bianchi li introdussero'],
  ['per parlavi', 'per parlarvi'],
  ['centinai di', 'centinaia di'],
  ['VillagePepole', 'Village People'],
  ['sbattè', 'sbatté'],
  ['molto_', 'molto _'],
  ['Un_ al giorno', 'Un _ al giorno'],
  ["E' l'ora di_!", "È l'ora di _!"],
  ["E' il mio primo", 'È il mio primo'],
  ["E' ampiamente", 'È ampiamente'],
  ['mamma perchè', 'mamma perché'],
  // Bianche
  ["mezza eta'", 'mezza età'],
  ["Stupidita'", 'Stupidità'],
  ["Fare I'occhioIino", "Fare l'occhiolino"],
  ['antiIope', 'antilope'],
  ['Iobotomia', 'lobotomia'],
  ["Mangiare I'ultimo", "Mangiare l'ultimo"],
  ['KeIIogg', 'Kellogg'],
  ['Elisabetta ll', 'Elisabetta II'],
  ['II Big Bang', 'Il Big Bang'],
  ['nella sviluppo', 'nello sviluppo'],
  ['Mubarack', 'Mubarak'],
  ['Dire,appena', 'Dire, appena'],
  ["un'italiano", 'un italiano'],
  ["Finchè c'è vita", "Finché c'è vita"],
  ['Supercalifragili- stichespiralidoso', 'Supercalifragilistichespiralidoso'],
  ['carta igenica', 'carta igienica'],
  ['garanzie igeniche', 'garanzie igieniche'],
  ['tanadi tigri del bengala', 'tana di tigri del Bengala'],
]

const folder = process.argv[2]
if (!folder) throw new Error('Indica la cartella con i mazzi: npm run cards -- <cartella>')

const used = new Set<string>()
function correct(text: string): string {
  for (const [wrong, right] of TYPOS) {
    if (!text.includes(wrong)) continue
    used.add(wrong)
    text = text.replace(wrong, right)
  }
  return text.trim()
}

/** Tiene la prima di ogni gruppo di carte uguali a meno di maiuscole e punteggiatura. */
function unique<T>(items: T[], textOf: (item: T) => string): T[] {
  const seen = new Set<string>()
  return items.filter(item => {
    const key = textOf(item).toLowerCase().replace(/[^\p{L}\p{N}+]/gu, '')
    return !seen.has(key) && seen.add(key)
  })
}

const decks = DECKS.map(name => JSON.parse(readFileSync(join(folder, name), 'utf8')) as Source)
const black = unique(
  decks.flatMap(deck => deck.blackCards.map(card => correct(card.text))),
  text => text,
).map(text => ({ text, pick: Math.max(1, text.split('_').length - 1) }))
const white = unique(decks.flatMap(deck => deck.whiteCards.map(correct)), text => text)

const unusedTypos = TYPOS.filter(([wrong]) => !used.has(wrong))
if (unusedTypos.length) throw new Error(`Correzioni che non servono più: ${unusedTypos.map(t => t[0]).join(' | ')}`)

const output = {
  license: 'CC BY-NC-SA 2.0 IT, https://creativecommons.org/licenses/by-nc-sa/2.0/it/. Autori e modifiche in CREDITS.md',
  black,
  white,
}
writeFileSync(new URL('../src/data/cards.it.json', import.meta.url), JSON.stringify(output, null, 1) + '\n')
console.log(`${black.length} carte nere, ${white.length} bianche`)
