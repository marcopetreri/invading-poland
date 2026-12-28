import { useEffect, useState, type ReactNode } from 'react'
import type { PlayerId, PlayerView, View, WhiteCard } from '../game/types'
import type { Move, Table } from '../net/table'
import { Black, Button, Row, Screen } from './parts'

interface Props {
  view: View
  move(move: Move): void
}

/** La partita dal punto di vista di un giocatore, che ospiti o no. */
export function Game({ table, view, extra, onRestart, onRoom }: {
  table: Table
  view: View
  /** Comandi in più nella barra in alto. */
  extra?: ReactNode
  onRestart?(): void
  onRoom?(): void
}) {
  const move = (m: Move) => table.move(m)
  const me = view.players.find(p => p.id === view.me)!
  const judge = view.players.find(p => p.isJudge)
  const bar = (
    <header className="bar">
      <h1>Turno {view.round}</h1>
      <p>{me.isJudge ? 'Il giudice sei tu' : judge && `Giudice: ${judge.name}`}</p>
      {extra}
    </header>
  )
  switch (view.phase) {
    case 'lobby':
      return <Lobby view={view} />
    case 'answer':
      // La chiave azzera la scelta a ogni turno.
      return me.isWaiting ? <Hand key={view.round} view={view} move={move} bar={bar} notice={table.notice?.id} /> : <Waiting view={view} me={me} bar={bar} />
    case 'judge':
      return <Judge key={view.round} view={view} me={me} judge={judge} move={move} bar={bar} />
    case 'result':
      return <Result view={view} me={me} judge={judge} move={move} bar={bar} />
    case 'over':
      return <Final view={view} onRestart={onRestart} onRoom={onRoom} />
  }
}

const host = (view: View) => view.players.find(p => p.isHost)!
const nameOf = (view: View, id: PlayerId | null) => view.players.find(p => p.id === id)?.name ?? 'Chi è uscito'

function Lobby({ view }: { view: View }) {
  return (
    <Screen>
      <h1>Sei al tavolo</h1>
      <p>La partita inizia quando {host(view).name} dà il via.</p>
      <ul className="list">
        {view.players.map(p => (
          <li key={p.id} className="row">
            <Row name={p.id === view.me ? `${p.name} (tu)` : p.name} status={p.isHost ? 'Ospita' : p.connected ? 'Al tavolo' : 'Non risponde'} />
          </li>
        ))}
      </ul>
      <div className="grow" />
      <KeepOpen />
    </Screen>
  )
}

const KeepOpen = () => <p className="small">Tenete la pagina aperta: se cambiate app il telefono potrebbe scollegarsi.</p>

function Hand({ view, move, bar, notice }: Props & { bar: ReactNode; notice?: number }) {
  const { text, pick } = view.black!
  const [chosen, setChosen] = useState<WhiteCard[]>([])
  const [isSent, setSent] = useState(false)
  useEffect(() => setSent(false), [notice]) // mossa rifiutata: si può riprovare
  const toggle = (card: WhiteCard) =>
    setChosen(
      chosen.includes(card) ? chosen.filter(c => c !== card)
      : pick === 1 ? [card]
      : chosen.length < pick ? [...chosen, card]
      : chosen,
    )
  const missing = pick - chosen.length
  return (
    <Screen className="fixed">
      {bar}
      <Black card={{ text, pick }} cards={chosen} />
      <div className="hand" role="group" aria-label="Le tue carte">
        {view.hand.map(card => {
          const at = chosen.indexOf(card)
          return (
            <button key={card} type="button" className="white" aria-pressed={at >= 0} onClick={() => toggle(card)}>
              {card}
              {pick > 1 && at >= 0 && <b>{at + 1}</b>}
            </button>
          )
        })}
      </div>
      <Button disabled={missing > 0 || isSent} onClick={() => (setSent(true), move({ type: 'play', cards: chosen }))}>
        {missing === 0 ? (pick === 1 ? 'Gioca questa carta' : 'Gioca queste carte')
        : pick === 1 ? 'Scegli una carta'
        : `Scegli ${missing === pick ? pick : `ancora ${missing}`} ${missing === 1 ? 'carta' : 'carte'}`}
      </Button>
    </Screen>
  )
}

function Waiting({ view, me, bar }: { view: View; me: PlayerView; bar: ReactNode }) {
  const missing = view.players.filter(p => p.isWaiting)
  const others = view.players.filter(p => !p.isJudge)
  return (
    <Screen>
      {bar}
      <Black card={view.black!} cards={view.played ?? []} />
      <h2>{missing.length === 1 ? `Manca ancora ${missing[0].name}` : `Mancano ancora in ${missing.length}`}</h2>
      {!me.isJudge && !view.played && <p>Tu giochi dal prossimo turno.</p>}
      <ul className="list">
        {others.map(p => (
          <li key={p.id} className="row">
            <Row
              name={p.id === view.me ? `${p.name} (tu)` : p.name}
              status={p.hasPlayed ? 'Ha giocato' : !p.connected ? 'Non risponde' : p.isWaiting ? 'Sta scegliendo' : 'Dal prossimo turno'}
            />
          </li>
        ))}
      </ul>
      <div className="grow" />
      <KeepOpen />
    </Screen>
  )
}

function Judge({ view, me, judge, move, bar }: Props & { me: PlayerView; judge?: PlayerView; bar: ReactNode }) {
  const [choice, setChoice] = useState<number | null>(null)
  return (
    <Screen className="fixed">
      {bar}
      <Black card={view.black!} cards={choice === null ? [] : view.answers[choice].cards} />
      <h2>{me.isJudge ? 'Leggile ad alta voce e scegli.' : `Sceglie ${judge?.name}`}</h2>
      <div className="answers">
        {view.answers.map(({ cards }, i) => {
          const content = cards.map(card => <span key={card}>{card}</span>)
          return me.isJudge ? (
            <button key={i} type="button" className="white" aria-pressed={i === choice} onClick={() => setChoice(i === choice ? null : i)}>
              {content}
            </button>
          ) : (
            <div key={i} className="white">
              {content}
            </div>
          )
        })}
      </div>
      {me.isJudge && (
        <Button disabled={choice === null} onClick={() => move({ type: 'choose', choice: choice! })}>
          {choice === null ? 'Scegli la migliore' : 'Vince questa'}
        </Button>
      )}
    </Screen>
  )
}

const byScore = (view: View) => [...view.players].sort((a, b) => b.score - a.score)

function Result({ view, me, judge, move, bar }: Props & { me: PlayerView; judge?: PlayerView; bar: ReactNode }) {
  const best = view.answers.find(a => a.player === view.winner)
  const others = view.answers.filter(a => a !== best)
  const canGoOn = me.isJudge || me.isHost
  const starters = [judge, host(view)].filter((p, i, all) => p && all.indexOf(p) === i).map(p => p!.name)
  return (
    <Screen>
      {bar}
      {view.winner === null ? (
        <>
          <p className="title">Turno annullato</p>
          <p>Nessun punto. Le carte giocate sono tornate in mano.</p>
        </>
      ) : (
        <>
          <p className="title">Punto a {view.winner === view.me ? 'te' : nameOf(view, view.winner)}!</p>
          <Black card={view.black!} cards={best?.cards} />
          {others.length > 0 && <h2 className="minor">Le altre risposte</h2>}
          <ul className="list">
            {others.map(({ cards, player }, i) => (
              <li key={i} className="row">
                <span className="row-answer">{cards.join(' / ')}</span>
                <span className="row-status">{nameOf(view, player)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="grow" />
      <p className="scores">{byScore(view).map(p => `${p.name} ${p.score}`).join(' · ')}</p>
      {canGoOn ? (
        <Button onClick={() => move({ type: 'next' })}>Prossimo turno</Button>
      ) : (
        <p>Il prossimo turno lo fa partire {starters.join(' o ')}.</p>
      )}
    </Screen>
  )
}

function Final({ view, onRestart, onRoom }: { view: View; onRestart?(): void; onRoom?(): void }) {
  const ranking = byScore(view)
  const winner = view.players.find(p => p.id === view.winner) ?? ranking[0]
  const top = Math.max(1, ranking[0].score)
  return (
    <Screen>
      <div className="winner">
        <p>Vince la partita</p>
        <h1 style={{ fontSize: `${Math.min(4.75, 22 / winner.name.length)}rem` }}>{winner.name}</h1>
        <p>
          con {winner.score} {winner.score === 1 ? 'punto' : 'punti'} in {view.round} {view.round === 1 ? 'turno' : 'turni'}
        </p>
      </div>
      <h2>Classifica</h2>
      <ol className="ranking">
        {ranking.map(p => (
          <li key={p.id}>
            <span>{p.name}</span>
            <i style={{ width: `${(p.score / top) * 100}%` }} />
            <b>{p.score}</b>
          </li>
        ))}
      </ol>
      <div className="grow" />
      {onRestart && <Button onClick={onRestart}>Gioca ancora</Button>}
      {onRoom && (
        <Button look="line" onClick={onRoom}>
          Torna alla stanza
        </Button>
      )}
      {!onRestart && <p>{host(view).name} può far partire un’altra partita.</p>}
    </Screen>
  )
}
