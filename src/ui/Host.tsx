import { useEffect, useState } from 'react'
import type { PlayerId, PlayerView } from '../game/types'
import type { HostTable } from '../net/host'
import { unlockAudio } from '../net/sound'
import { Game } from './Game'
import { useBack, useTable } from './hooks'
import { Notice } from './Notice'
import { PlayerSheet, Room } from './Room'

/** Prima di disturbare chi ospita: spesso chi sparisce torna da solo. */
const ABSENT_MS = 8000

export function Host({ table, onClosed }: { table: HostTable; onClosed(): void }) {
  useTable(table)
  const { view } = table
  const { phase } = view
  // Riprendendo una partita sospesa devono rientrare tutti: si parte dal QR.
  const [isRoom, setRoom] = useState(() => view.players.some(p => !p.connected))
  const [absent, setAbsent] = useState<PlayerId | null>(null)
  useBack(true, () => setRoom(false))

  const me = view.players.find(p => p.id === view.me)!
  const isWaitedFor = (p: PlayerView) => p.isWaiting || (p.isJudge && (phase === 'announce' || phase === 'answer' || phase === 'judge'))
  const stuck = view.players.find(p => !p.connected && isWaitedFor(p))?.id ?? null
  // Chi ospita ha da fare: glielo si dice dopo.
  const isBusy = isRoom || me.isWaiting || (me.isJudge && (phase === 'judge' || phase === 'announce'))
  useEffect(() => {
    if (stuck === null || isBusy) return
    const timer = setTimeout(() => setAbsent(stuck), ABSENT_MS)
    return () => clearTimeout(timer)
  }, [stuck, isBusy, view.round, phase])
  // Se nel frattempo è tornato, o non lo si aspetta più, il pannello sparisce da solo.
  const shown = !isRoom && view.players.some(p => p.id === absent && !p.connected && isWaitedFor(p)) ? absent : null

  const openRoom = () => {
    unlockAudio()
    setAbsent(null)
    setRoom(true)
  }
  const isRoomShown = isRoom || phase === 'lobby'
  return (
    <>
      {phase !== 'lobby' && (
        // Nascosto e non tolto: tornando dalla stanza si ritrovano le carte già scelte.
        <div hidden={isRoomShown}>
          <Game
            table={table}
            view={view}
            controls={{ onRoom: openRoom, onRestart: () => table.start(), onAbsent: player => setAbsent(player.id) }}
          />
        </div>
      )}
      {isRoomShown && <Room table={table} onPlay={() => setRoom(false)} onClosed={onClosed} />}
      {shown !== null && <PlayerSheet key={shown} table={table} view={view} id={shown} onReconnect={openRoom} onClose={() => setAbsent(null)} />}
      <Notice table={table} />
    </>
  )
}
