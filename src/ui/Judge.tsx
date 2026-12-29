import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { AnswerView } from '../game/types'
import type { Turn } from './Game'
import { Icon } from './Icon'
import { enter, flip, wait } from './motion'
import { Back, Black, Button, Screen } from './parts'

const NEXT_CARD_MS = 500

/** Le carte bianche sono tutte diverse: la prima basta a riconoscere una risposta, anche se le altre cambiano posto. */
const keyOf = (answer?: AnswerView) => answer?.cards?.[0] ?? null

/** Il giudice scopre una risposta, la legge ad alta voce, la rivela. Dopo l'ultima sceglie la migliore. */
export function Judge({ view, move, band }: Turn) {
  const { answers } = view
  const card = view.black!
  const isOver = answers.every(a => a.isShown)
  const current = answers.findIndex(a => a.cards && !a.isShown)
  const currentKey = keyOf(answers[current])

  /** Quante carte di ogni risposta si vedono già: si girano una dopo l'altra. */
  const [turned, setTurned] = useState<Record<string, number>>(() =>
    Object.fromEntries(answers.filter(a => a.cards).map(a => [keyOf(a)!, card.pick])),
  )
  /** La risposta che completa la frase in alto. */
  const [read, setRead] = useState(currentKey)
  const [choice, setChoice] = useState<string | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const black = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!currentKey || turned[currentKey]) return
    const turn = (count: number) => setTurned(all => ({ ...all, [currentKey]: count }))
    void (async () => {
      await flip(grid.current!.children[current], () =>
        flushSync(() => {
          turn(1)
          setRead(currentKey)
        }),
      )
      for (let count = 2; count <= card.pick; count++) {
        await wait(NEXT_CARD_MS)
        turn(count)
      }
    })()
  }, [currentKey])

  const tap = (answer: AnswerView, i: number) => {
    const key = keyOf(answer)
    if (!key) return move({ type: 'open', choice: i })
    setRead(key)
    if (isOver) setChoice(choice === key ? null : key)
  }
  const reveal = () => {
    move({ type: 'reveal' })
    void enter(black.current!, [{ transform: 'none' }, { transform: 'translateY(-0.7rem) scale(1.03)' }, { transform: 'none' }], 350)
  }
  const inPhrase = answers.find(a => read && keyOf(a) === read)?.cards ?? []
  const chosen = answers.findIndex(a => choice && keyOf(a) === choice)
  const status =
    current >= 0 ? 'La vedi solo tu. Leggila ad alta voce.'
    : isOver ? (chosen < 0 ? 'Le avete lette tutte. Scegli la migliore.' : '')
    : read ? 'Ora la vedono tutti. Scopri la prossima quando vuoi.'
    : 'Tocca una carta: la vedi solo tu.'

  return (
    <Screen className="fixed">
      {band}
      <Black ref={black} className="tall" card={card} cards={inPhrase.slice(0, turned[read ?? ''])} />
      <div className="answers" ref={grid}>
        {answers.map((answer, i) => {
          const key = keyOf(answer)
          const count = key ? (turned[key] ?? 0) : 0
          return (
            <button
              key={i}
              type="button"
              className="white"
              style={{ animationDelay: `${i * 90}ms` }}
              disabled={current >= 0 && !key}
              aria-pressed={isOver ? i === chosen : i === current}
              aria-label={count ? undefined : 'Risposta coperta'}
              onClick={() => tap(answer, i)}
            >
              {count ? answer.cards!.map((white, n) => <span key={white} className={n < count ? 'turned' : 'unseen'}>{white}</span>) : <Back />}
              {answer.isShown && (
                <i className="shown">
                  <Icon name="check" label="Rivelata" />
                </i>
              )}
            </button>
          )
        })}
      </div>
      <p className="status" role="status">
        {status}
      </p>
      {current >= 0 ? (
        <Button onClick={reveal}>Rivela agli altri</Button>
      ) : (
        <Button disabled={chosen < 0} onClick={() => move({ type: 'choose', choice: chosen })}>
          {!isOver ? 'Scopri una risposta' : chosen < 0 ? 'Scegli la migliore' : 'Vince questa'}
        </Button>
      )}
    </Screen>
  )
}
