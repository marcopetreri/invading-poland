import { useState } from 'react'
import { MAX_GOAL, MAX_PLAYERS, MIN_PLAYERS } from '../game/engine'
import type { PlayerId, View } from '../game/types'
import type { HostTable } from '../net/host'
import { Button, Row, Screen, Sheet } from './parts'

/** La stanza di chi ospita: prima della partita e, durante, per gestire i giocatori. */
export function Room({ table, onAdd, onPlay, onClosed }: { table: HostTable; onAdd(name?: string): void; onPlay(): void; onClosed(): void }) {
  const [selected, setSelected] = useState<PlayerId | null>(null)
  const [isClosing, setClosing] = useState(false)
  const { view } = table
  const { players, goal, phase } = view
  const present = players.filter(p => p.connected).length
  const isPlaying = phase !== 'lobby' && phase !== 'over'
  const missing = MIN_PLAYERS - present
  const player = players.find(p => p.id === selected)

  return (
    <Screen>
      <h1>{isPlaying ? 'Giocatori' : 'Chi gioca?'}</h1>
      <p>
        {players.length === 1 ? 'Per ora ci sei solo tu.' : `Siete in ${players.length}.`} Si gioca da {MIN_PLAYERS} a {MAX_PLAYERS}.
      </p>
      <ul className="list">
        {players.map(p => {
          const status = isPlaying ? `${p.score} ${p.score === 1 ? 'punto' : 'punti'}` : p.isHost ? '' : p.connected ? 'Al tavolo' : 'Non risponde'
          const detail = p.isHost ? 'Ospita la partita' : p.connected ? undefined : 'Deve collegarsi di nuovo'
          const row = <Row name={p.name} detail={detail} status={status} />
          return (
            <li key={p.id}>
              {p.isHost ? (
                <div className="row">{row}</div>
              ) : (
                <button type="button" className="row" onClick={() => setSelected(p.id)}>
                  {row}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {players.length < MAX_PLAYERS && (
        <Button look="paper" onClick={() => onAdd()}>
          Aggiungi giocatore
        </Button>
      )}
      <div className="grow" />
      {!isPlaying && (
        <div className="goal">
          <span id="goal">Punti per vincere</span>
          <button type="button" aria-label="Un punto in meno" disabled={goal === 1} onClick={() => table.setGoal(goal - 1)}>
            −
          </button>
          <output aria-labelledby="goal">{goal}</output>
          <button type="button" aria-label="Un punto in più" disabled={goal === MAX_GOAL} onClick={() => table.setGoal(goal + 1)}>
            +
          </button>
        </div>
      )}
      {isPlaying ? (
        <Button onClick={onPlay}>Torna al gioco</Button>
      ) : (
        <Button disabled={missing > 0} onClick={() => (table.start(), onPlay())}>
          {missing > 0 ? `Per iniziare ${missing === 1 ? 'manca 1 giocatore' : `mancano ${missing} giocatori`}` : 'Inizia la partita'}
        </Button>
      )}
      <Button look="plain" onClick={() => setClosing(true)}>
        Chiudi la stanza
      </Button>
      {player && (
        <PlayerSheet table={table} view={view} id={player.id} onAdd={onAdd} onClose={() => setSelected(null)} />
      )}
      {isClosing && (
        <Sheet title="Chiudere la stanza?" text="La partita finisce per tutti e non si può riprendere." onClose={() => setClosing(false)}>
          <Button look="danger" onClick={() => (table.close(), onClosed())}>
            Chiudi la stanza
          </Button>
          <Button look="plain" onClick={() => setClosing(false)}>
            Annulla
          </Button>
        </Sheet>
      )}
    </Screen>
  )
}

/** Cosa può fare chi ospita con un giocatore, soprattutto se non risponde. */
export function PlayerSheet(props: { table: HostTable; view: View; id: PlayerId; onAdd(name: string): void; onClose(): void }) {
  const { table, view, id, onAdd, onClose } = props
  const player = view.players.find(p => p.id === id)
  if (!player) return null
  const { name, connected } = player
  const isJudging = player.isJudge && (view.phase === 'answer' || view.phase === 'judge')
  const then = (action: () => void) => () => (action(), onClose())
  return (
    <Sheet
      title={connected ? name : `${name} non risponde`}
      text={connected ? undefined : 'Forse ha cambiato app o bloccato il telefono. Carte e punti restano suoi.'}
      onClose={onClose}
    >
      {!connected && <Button onClick={then(() => onAdd(name))}>Ricollega {name}</Button>}
      {(player.isWaiting || isJudging) && (
        <Button look="line" onClick={then(() => table.skip(id))}>
          {isJudging ? 'Annulla questo turno' : `Salta ${name} in questo turno`}
        </Button>
      )}
      <Button look="danger" onClick={then(() => table.remove(id))}>
        Togli {name} dalla partita
      </Button>
      <Button look="plain" onClick={onClose}>
        {connected ? 'Annulla' : 'Aspetta ancora'}
      </Button>
    </Sheet>
  )
}
