import { useEffect, useRef, useState } from 'react'
import cards from '../data/cards.it.json'
import { MAX_NAME } from '../game/engine'
import type { PlayerId } from '../game/types'
import { GuestTable } from '../net/client'
import { HostTable } from '../net/host'
import type { Link } from '../net/link'
import { beep, unlockAudio } from '../net/sound'
import type { Me, Table } from '../net/table'
import { Credits } from './Credits'
import { Game } from './Game'
import { useAwake, useBack, useTable } from './hooks'
import { loadMe, saveMe } from './me'
import { Pair } from './Pair'
import { Button, Screen, Sheet } from './parts'
import { Permissions } from './Permissions'
import { PlayerSheet, Room } from './Room'

const FLASH_MS = 900
const NOTICE_MS = 3500
/** Prima di disturbare chi ospita: spesso chi sparisce torna da solo. */
const ABSENT_MS = 8000

type Place = { at: 'home' | 'permissions' | 'credits' | 'join' } | { at: 'host'; table: HostTable } | { at: 'guest'; table: GuestTable }

export function App() {
  const [place, setPlace] = useState<Place>({ at: 'home' })
  const [hasFlash, setFlash] = useState(false)
  const flashTimer = useRef(0)
  const home = () => setPlace({ at: 'home' })
  useBack(place.at === 'join' || place.at === 'permissions' || place.at === 'credits', home)
  useAwake(place.at === 'host' || place.at === 'guest' || place.at === 'join')

  const celebrate = () => {
    navigator.vibrate?.([120, 60, 120])
    beep(660, 880)
    setFlash(true)
    clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(false), FLASH_MS)
  }
  const enter = (link: Link) => {
    const table = new GuestTable(loadMe())
    table.connect(link)
    celebrate()
    setPlace({ at: 'guest', table })
  }

  return (
    <>
      {place.at === 'home' && (
        <Home
          onCreate={me => setPlace({ at: 'host', table: HostTable.create(cards, me) })}
          onResume={() => {
            const table = HostTable.resume()
            if (table) setPlace({ at: 'host', table })
          }}
          onJoin={() => setPlace({ at: 'join' })}
          onPermissions={() => setPlace({ at: 'permissions' })}
          onCredits={() => setPlace({ at: 'credits' })}
        />
      )}
      {place.at === 'permissions' && (
        <Permissions title="Permessi del telefono" text="Servono per collegare i telefoni tra loro." action="Fatto" onAction={home} />
      )}
      {place.at === 'credits' && <Credits onBack={home} />}
      {place.at === 'join' && <Pair role="guest" title="Entra nella partita" onLink={enter} onBack={home} />}
      {place.at === 'host' && <Host table={place.table} onLinked={celebrate} onClosed={home} />}
      {place.at === 'guest' && <Guest table={place.table} onLinked={celebrate} onLeave={home} />}
      {hasFlash && (
        <div className="flash" role="alert">
          Collegati!
        </div>
      )}
    </>
  )
}

function Home(props: { onCreate(me: Me): void; onResume(): void; onJoin(): void; onPermissions(): void; onCredits(): void }) {
  const [me, setMe] = useState(loadMe)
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
    <Screen className="home">
      <div className="cover" aria-hidden="true">
        <div />
        <div>
          Stasera si gioca a <span className="blank" />.
        </div>
      </div>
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

function Host({ table, onLinked, onClosed }: { table: HostTable; onLinked(): void; onClosed(): void }) {
  useTable(table)
  const { view } = table
  // Si aggiunge un giocatore, o si ricollega quello con questo nome.
  const [pairing, setPairing] = useState<{ name?: string } | null>(null)
  const [isRoom, setRoom] = useState(false)
  const [absent, setAbsent] = useState<PlayerId | null>(null)
  useBack(true, () => (pairing ? setPairing(null) : setRoom(false)))

  const me = view.players.find(p => p.id === view.me)!
  const isMyTurn = me.isWaiting || (me.isJudge && view.phase === 'judge')
  const isStuck = (p: (typeof view.players)[number]) =>
    !p.connected && (p.isWaiting || (p.isJudge && (view.phase === 'answer' || view.phase === 'judge')))
  const stuck = view.players.find(isStuck)?.id ?? null
  const canDisturb = !isMyTurn && !pairing && !isRoom
  useEffect(() => {
    if (stuck === null || !canDisturb) return
    const timer = setTimeout(() => setAbsent(stuck), ABSENT_MS)
    return () => clearTimeout(timer)
  }, [stuck, canDisturb, view.round])
  // Se nel frattempo è tornato, il pannello sparisce da solo.
  const shownAbsent = canDisturb && absent !== null && absent === stuck ? absent : null

  const add = (name?: string) => {
    unlockAudio()
    setPairing({ name })
  }
  if (pairing)
    return (
      <Pair
        role="host"
        title={pairing.name ? `Ricollega ${pairing.name}` : 'Aggiungi un giocatore'}
        onLink={link => {
          table.welcome(link)
          setPairing(null)
          onLinked()
        }}
        onBack={() => setPairing(null)}
      />
    )
  return (
    <>
      {view.phase === 'lobby' || isRoom ? (
        <Room table={table} onAdd={add} onPlay={() => setRoom(false)} onClosed={onClosed} />
      ) : (
        <Game
          table={table}
          view={view}
          extra={
            <button type="button" onClick={() => setRoom(true)}>
              Giocatori
            </button>
          }
          onRestart={() => table.start()}
          onRoom={() => setRoom(true)}
        />
      )}
      {shownAbsent !== null && <PlayerSheet table={table} view={view} id={shownAbsent} onAdd={add} onClose={() => setAbsent(null)} />}
      <Notice table={table} />
    </>
  )
}

function Guest({ table, onLinked, onLeave }: { table: GuestTable; onLinked(): void; onLeave(): void }) {
  useTable(table)
  const [isPairing, setPairing] = useState(false)
  useBack(true, () => setPairing(false))
  const leave = () => (table.leave(), onLeave())

  if (table.goodbye !== null)
    return (
      <Screen>
        <h1>Partita finita per te</h1>
        <p>{table.goodbye}</p>
        <div className="grow" />
        <Button onClick={leave}>Torna all’inizio</Button>
      </Screen>
    )
  if (isPairing)
    return (
      <Pair
        role="guest"
        title="Entra di nuovo"
        onLink={link => {
          table.connect(link)
          setPairing(false)
          onLinked()
        }}
        onBack={() => setPairing(false)}
      />
    )
  if (table.status === 'lost')
    return (
      <Screen>
        <h1>Collegamento perso</h1>
        <p>Le tue carte e i tuoi punti restano. Chiedi a chi ospita di toccare “Ricollega” o “Aggiungi giocatore”, poi entra di nuovo.</p>
        <div className="grow" />
        <Button
          onClick={() => {
            unlockAudio()
            setPairing(true)
          }}
        >
          Entra di nuovo
        </Button>
        <Button look="line" onClick={leave}>
          Torna all’inizio
        </Button>
      </Screen>
    )
  if (!table.view)
    return (
      <Screen>
        <h1>Entro nella partita…</h1>
      </Screen>
    )
  return (
    <>
      <Game table={table} view={table.view} />
      {table.status === 'weak' && (
        <p className="toast" role="status">
          Chi ospita non risponde…
        </p>
      )}
      <Notice table={table} />
    </>
  )
}

function Notice({ table }: { table: Table }) {
  const { notice } = table
  const [hidden, setHidden] = useState(0)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setHidden(notice.id), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])
  if (!notice || notice.id <= hidden) return null
  return (
    <p className="toast" role="alert">
      {notice.text}
    </p>
  )
}
