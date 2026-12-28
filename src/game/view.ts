import { isHost } from './engine.ts'
import type { GameState, PlayerId, View } from './types.ts'

/** L'unico punto che decide cosa può vedere un giocatore: a lui si manda solo questo. */
export function viewFor(state: GameState, id: PlayerId): View {
  const me = state.players.find(p => p.id === id)
  if (!me) throw new Error(`Giocatore ${id} sconosciuto`)
  const isJudged = state.phase === 'result' || state.phase === 'over'
  return {
    me: id,
    phase: state.phase,
    goal: state.goal,
    round: state.round,
    // Campo per campo: aggiungerne uno segreto a Player non deve bastare a diffonderlo.
    players: state.players.map(p => ({
      id: p.id,
      name: p.name,
      score: p.score,
      connected: p.connected,
      isHost: isHost(state, p.id),
      isJudge: p.id === state.judge,
      isWaiting: state.waiting.includes(p.id),
      hasPlayed: state.submissions.some(s => s.player === p.id),
    })),
    black: state.black,
    hand: me.hand,
    played: state.submissions.find(s => s.player === id)?.cards ?? null,
    answers:
      state.phase === 'judge' || isJudged
        ? state.submissions.map(s => ({ cards: s.cards, player: isJudged ? s.player : null }))
        : [],
    winner: state.winner,
  }
}
