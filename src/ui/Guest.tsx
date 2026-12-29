import { useState } from 'react'
import type { GuestTable } from '../net/client'
import { unlockAudio } from '../net/sound'
import { Game } from './Game'
import { useBack, useTable } from './hooks'
import { Join } from './Join'
import { Notice } from './Notice'
import { Button, Screen } from './parts'

export function Guest({ table, onLinked, onLeave }: { table: GuestTable; onLinked(): void; onLeave(): void }) {
  useTable(table)
  const [isJoining, setJoining] = useState(false)
  useBack(true, () => setJoining(false))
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
  if (isJoining)
    return (
      <Join
        onLink={link => {
          table.connect(link)
          setJoining(false)
          onLinked()
        }}
        onBack={() => setJoining(false)}
      />
    )
  if (table.status === 'lost')
    return (
      <Screen>
        <h1>Collegamento perso</h1>
        <p>Le tue carte e i tuoi punti restano. Chiedi a chi ospita di aprire “Giocatori”, poi inquadra il QR.</p>
        <div className="grow" />
        <Button onClick={() => (unlockAudio(), setJoining(true))}>Entra di nuovo</Button>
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
