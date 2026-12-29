import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import cards from '../data/cards.it.json'
import { MAX_NAME } from '../game/engine'
import type { BlackCard, WhiteCard } from '../game/types'
import { HostTable } from '../net/host'
import { unlockAudio } from '../net/sound'
import type { Me } from '../net/table'
import { useFit } from './hooks'
import { loadMe, saveMe } from './me'
import { flip, wait } from './motion'
import { Button, Phrase, Screen, Sheet } from './parts'

const ANSWER_AFTER_MS = 1500
const NEXT_AFTER_MS = 4100
/** Quello che si riesce a leggere in 6 secondi. */
const MAX_LENGTH = 100

const pickOne = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)]

function drawPhrase(): { black: BlackCard; answers: WhiteCard[] } {
  for (;;) {
    const black = pickOne(cards.black)
    const answers = Array.from({ length: black.pick }, () => pickOne(cards.white))
    if ((black.text + answers.join('')).length <= MAX_LENGTH) return { black, answers }
  }
}

/** La carta della copertina: ogni 6 secondi una frase, e poco dopo la sua risposta. */
function Showcase({ isPaused }: { isPaused: boolean }) {
  const [phrase, setPhrase] = useState(drawPhrase)
  const [isAnswered, setAnswered] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const full = useRef<HTMLParagraphElement>(null)
  const seen = useRef<HTMLParagraphElement>(null)
  const paused = useRef(isPaused)
  paused.current = isPaused

  // La misura si decide sulla frase completa, così il testo non cambia quando arriva la risposta.
  const text = phrase.black.text + phrase.answers.join()
  useFit(full, text)
  useLayoutEffect(() => {
    seen.current!.style.fontSize = full.current!.style.fontSize
  })

  useEffect(() => {
    let isOver = false
    void (async () => {
      while (!isOver) {
        await wait(ANSWER_AFTER_MS)
        if (!isOver) setAnswered(true)
        await wait(NEXT_AFTER_MS)
        while (paused.current && !isOver) await wait(300)
        if (isOver) return
        await flip(card.current!, () =>
          flushSync(() => {
            setAnswered(false)
            setPhrase(drawPhrase())
          }),
        )
      }
    })()
    return () => void (isOver = true)
  }, [])

  return (
    <div className="cover" aria-hidden="true">
      <div />
      <div>
        <div ref={card}>
          <p ref={full} className="measure">
            <Phrase card={phrase.black} cards={phrase.answers} />
          </p>
          <p ref={seen}>
            <Phrase card={phrase.black} cards={isAnswered ? phrase.answers : []} />
          </p>
        </div>
      </div>
    </div>
  )
}

export function Home(props: { onCreate(me: Me): void; onResume(): void; onJoin(): void; onPermissions(): void; onCredits(): void }) {
  const [me, setMe] = useState(loadMe)
  const [isWriting, setWriting] = useState(false)
  const [isMissing, setMissing] = useState(false)
  const [isReplacing, setReplacing] = useState(false)
  const [canResume] = useState(() => HostTable.hasSaved())
  const input = useRef<HTMLInputElement>(null)

  const withName = (action: (me: Me) => void) => () => {
    const named = { ...me, name: me.name.trim() }
    if (!named.name) {
      setMissing(true)
      input.current!.focus()
      return
    }
    saveMe(named)
    unlockAudio()
    action(named)
  }
  return (
    <Screen className={canResume ? 'home short' : 'home'}>
      <Showcase isPaused={isWriting} />
      <h1>Invading Poland</h1>
      <label>
        Il tuo nome
        <input
          ref={input}
          value={me.name}
          maxLength={MAX_NAME}
          autoComplete="given-name"
          enterKeyHint="done"
          aria-invalid={isMissing}
          onFocus={() => setWriting(true)}
          onBlur={() => setWriting(false)}
          onChange={event => (setMissing(false), setMe({ ...me, name: event.target.value }))}
          onKeyDown={event => event.key === 'Enter' && event.currentTarget.blur()}
        />
        {isMissing && <span role="alert">Scrivi il tuo nome per giocare.</span>}
      </label>
      {canResume && <Button onClick={() => (unlockAudio(), props.onResume())}>Riprendi la tua partita</Button>}
      <Button look={canResume ? 'paper' : 'ink'} onClick={withName(me => (canResume ? setReplacing(true) : props.onCreate(me)))}>
        Crea una partita
      </Button>
      <Button look="paper" onClick={withName(props.onJoin)}>
        Entra
      </Button>
      <div className="grow" />
      <nav>
        <button type="button" onClick={props.onPermissions}>
          Permessi del telefono
        </button>
        <button type="button" onClick={props.onCredits}>
          Crediti
        </button>
      </nav>
      {isReplacing && (
        <Sheet title="Creare una nuova partita?" text="Quella in sospeso su questo telefono andrà persa." onClose={() => setReplacing(false)}>
          <Button onClick={withName(props.onCreate)}>Crea una nuova partita</Button>
          <Button look="plain" onClick={() => setReplacing(false)}>
            Annulla
          </Button>
        </Sheet>
      )}
    </Screen>
  )
}
