import { useEffect, useRef, useState } from 'react'
import type { BlackCard, WhiteCard } from '../game/types'
import { useFit } from './hooks'
import { enter } from './motion'
import { Phrase } from './parts'

/** Finite le risposte, il tempo di godersi l'ultima prima di mostrarle tutte insieme. */
const SPREAD_AFTER_MS = 4000
const PULL_PX = 30

/** Le risposte già rivelate, una sull'altra. Un tocco, o trascinare in basso, le apre per rileggerle. */
export function Pile({ card, answers, isComplete }: { card: BlackCard; answers: WhiteCard[][]; isComplete: boolean }) {
  // Ogni risposta nuova richiude la pila, perché va vista per prima.
  const [openAt, setOpenAt] = useState<number | null>(null)
  const pile = useRef<HTMLDivElement>(null)
  const pulledFrom = useRef<number | null>(null)
  const count = answers.length
  const isOpen = openAt === count

  useEffect(() => {
    if (!isComplete || count < 2) return
    const timer = setTimeout(() => {
      setOpenAt(count)
      pile.current?.scrollTo(0, 0)
    }, SPREAD_AFTER_MS)
    return () => clearTimeout(timer)
  }, [count, isComplete])

  const open = () => {
    if (isOpen || count < 2) return
    setOpenAt(count)
    requestAnimationFrame(() => pile.current?.scrollTo(0, pile.current.scrollHeight))
  }
  return (
    <div
      ref={pile}
      className={`pile ${isOpen ? 'open' : ''}`}
      onClick={() => (isOpen ? setOpenAt(null) : open())}
      onTouchStart={event => void (pulledFrom.current = event.touches[0].clientY)}
      onTouchMove={event => {
        if (pulledFrom.current === null || event.touches[0].clientY - pulledFrom.current < PULL_PX) return
        pulledFrom.current = null
        open()
      }}
      onWheel={event => event.deltaY < 0 && open()}
    >
      {answers.map((cards, i) => (
        <PileCard key={cards[0]} card={card} cards={cards} depth={count - 1 - i} isOpen={isOpen} />
      ))}
    </div>
  )
}

function PileCard({ card, cards, depth, isOpen }: { card: BlackCard; cards: WhiteCard[]; /** 0 è quella in cima. */ depth: number; isOpen: boolean }) {
  const element = useRef<HTMLDivElement>(null)
  useFit(element, card.text + cards.join() + isOpen)
  useEffect(() => {
    if (!depth) void enter(element.current!, [{ transform: 'translateY(115%)' }, { transform: 'none' }], 420)
  }, []) // solo quando arriva
  const steps = Math.min(depth, 2)
  return (
    <div
      ref={element}
      className="black"
      data-depth={Math.min(depth, 3)}
      aria-hidden={!isOpen && depth > 0}
      aria-live={depth ? undefined : 'polite'}
      style={isOpen ? undefined : { transform: depth ? `translateY(${-1.05 * steps}rem) scale(${1 - 0.05 * steps})` : 'none' }}
    >
      <Phrase card={card} cards={cards} />
    </div>
  )
}
