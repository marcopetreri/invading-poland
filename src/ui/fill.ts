import type { BlackCard, WhiteCard } from '../game/types'

/** Una frase nera divisa in pezzi: testo, oppure lo spazio da riempire con la sua risposta. */
export type Piece = { text: string } | { answer: string | null }

export function fill({ text, pick }: BlackCard, cards: WhiteCard[]): Piece[] {
  // Dentro una frase il punto finale della carta bianca darebbe fastidio.
  const answer = (i: number): Piece => ({ answer: cards[i]?.replace(/(?<!\.)\.$/, '') ?? null })
  // Le domande non hanno spazi: le risposte vanno in fondo.
  if (!text.includes('_')) return Array.from({ length: pick }, (_, i) => [{ text: i ? ' / ' : `${text} ` }, answer(i)]).flat()
  return text
    .split('_')
    .flatMap((part, i): Piece[] => (i === 0 ? [{ text: part }] : [answer(i - 1), { text: part }]))
    .filter(piece => !('text' in piece) || piece.text)
}
