// Le regole del gioco. Nessuna dipendenza da rete o interfaccia.

import type { Action, BlackCard, GameState, Player, PlayerId, WhiteCard } from './types.ts'

export const MIN_PLAYERS = 3
export const MAX_PLAYERS = 10
export const HAND_SIZE = 10
export const DEFAULT_GOAL = 7
export const MAX_GOAL = 20
export const MAX_NAME = 20

/** Numero casuale tra 0 incluso e 1 escluso, come Math.random. */
export type Random = () => number

/** Mossa non permessa. Il messaggio è pensato per chi gioca. */
export class InvalidMove extends Error {}

function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InvalidMove(message)
}

export function createGame(cards: { black: BlackCard[]; white: WhiteCard[] }, host: { key: string; name: string }): GameState {
  const empty: GameState = {
    phase: 'lobby',
    goal: DEFAULT_GOAL,
    round: 0,
    players: [],
    nextId: 1,
    seat: -1,
    judge: null,
    black: null,
    waiting: [],
    submissions: [],
    winner: null,
    blackPile: { deck: [...cards.black], discards: [] },
    whitePile: { deck: [...cards.white], discards: [] },
  }
  return reduce(empty, { type: 'join', ...host })
}

/** Applica una mossa e restituisce la nuova partita. Lancia InvalidMove se non è permessa. */
export function reduce(previous: GameState, action: Action, random: Random = Math.random): GameState {
  const state = structuredClone(previous)
  switch (action.type) {
    case 'join':
      join(state, action.key, action.name)
      break
    case 'disconnect':
      find(state, action.by).connected = false
      break
    case 'play':
      play(state, action.by, action.cards, random)
      break
    case 'choose':
      choose(state, action.by, action.choice)
      break
    case 'next':
      ensure(state.phase === 'result', 'Il turno non è finito.')
      ensure(action.by === state.judge || isHost(state, action.by), 'Tocca al giudice o a chi ospita.')
      startRound(state, random)
      break
    case 'goal':
      ensure(isHost(state, action.by), 'Può farlo solo chi ospita.')
      ensure(state.phase === 'lobby' || state.phase === 'over', 'La partita è già iniziata.')
      ensure(Number.isInteger(action.goal) && action.goal >= 1 && action.goal <= MAX_GOAL, `Scegli da 1 a ${MAX_GOAL} punti.`)
      state.goal = action.goal
      break
    case 'start':
      ensure(isHost(state, action.by), 'Può farlo solo chi ospita.')
      ensure(state.phase === 'lobby' || state.phase === 'over', 'La partita è già iniziata.')
      start(state, random)
      break
    case 'skip':
      ensure(isHost(state, action.by), 'Può farlo solo chi ospita.')
      skip(state, action.player, random)
      break
    case 'remove':
      ensure(isHost(state, action.by), 'Può farlo solo chi ospita.')
      ensure(!isHost(state, action.player), 'Chi ospita non può uscire dalla partita.')
      remove(state, action.player, random)
      break
  }
  return state
}

export const isHost = (state: GameState, id: PlayerId) => state.players[0]?.id === id

function find(state: GameState, id: PlayerId): Player {
  const player = state.players.find(p => p.id === id)
  ensure(player, 'Questo giocatore non è nella partita.')
  return player
}

function join(state: GameState, key: string, rawName: string) {
  ensure(key, 'Manca l’identificativo del giocatore.')
  const known = state.players.find(p => p.key === key)
  if (known) {
    known.connected = true
    return
  }
  const name = rawName.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
  ensure(name, 'Scrivi un nome.')
  ensure(state.players.length < MAX_PLAYERS, `La partita è al completo: massimo ${MAX_PLAYERS} giocatori.`)
  const isTaken = (text: string) => state.players.some(p => p.name.toLowerCase() === text.toLowerCase())
  let free = name
  for (let n = 2; isTaken(free); n++) free = `${name} ${n}`
  // A partita iniziata riceve le carte dal turno successivo.
  state.players.push({ id: state.nextId++, key, name: free, score: 0, hand: [], connected: true })
}

function start(state: GameState, random: Random) {
  requirePlayers(state)
  const { blackPile, whitePile } = state
  if (state.black) blackPile.discards.push(state.black)
  whitePile.discards.push(...state.submissions.flatMap(s => s.cards), ...state.players.flatMap(p => p.hand))
  blackPile.deck = shuffle([...blackPile.deck, ...blackPile.discards], random)
  whitePile.deck = shuffle([...whitePile.deck, ...whitePile.discards], random)
  blackPile.discards = []
  whitePile.discards = []
  for (const player of state.players) {
    player.score = 0
    player.hand = []
  }
  state.black = null
  state.submissions = []
  state.round = 0
  state.seat = Math.floor(random() * state.players.length)
  startRound(state, random)
}

function requirePlayers(state: GameState) {
  const present = state.players.filter(p => p.connected).length
  ensure(present >= MIN_PLAYERS, `Servono almeno ${MIN_PLAYERS} giocatori collegati.`)
}

function startRound(state: GameState, random: Random) {
  requirePlayers(state)
  if (state.black) state.blackPile.discards.push(state.black)
  state.whitePile.discards.push(...state.submissions.flatMap(s => s.cards))
  state.submissions = []
  state.winner = null
  state.black = draw(state.blackPile, random) ?? null

  do state.seat = (state.seat + 1) % state.players.length
  while (!state.players[state.seat].connected)
  state.judge = state.players[state.seat].id

  const present = state.players.filter(p => p.connected)
  for (const player of present) {
    while (player.hand.length < HAND_SIZE) {
      const card = draw(state.whitePile, random)
      if (card === undefined) break
      player.hand.push(card)
    }
  }
  state.waiting = present.filter(p => p.id !== state.judge).map(p => p.id)
  state.round++
  state.phase = 'answer'
}

function play(state: GameState, by: PlayerId, cards: WhiteCard[], random: Random) {
  ensure(state.phase === 'answer' && state.waiting.includes(by), 'Ora non puoi giocare carte.')
  const player = find(state, by)
  const pick = state.black!.pick
  ensure(Array.isArray(cards) && cards.length === pick, pick === 1 ? 'Scegli una carta.' : `Scegli ${pick} carte.`)
  ensure(new Set(cards).size === cards.length && cards.every(c => player.hand.includes(c)), 'Non hai queste carte.')
  player.hand = player.hand.filter(c => !cards.includes(c))
  state.submissions.push({ player: by, cards: [...cards] })
  stopWaitingFor(state, by, random)
}

/** Quando non manca più nessuno, passa la parola al giudice. */
function stopWaitingFor(state: GameState, id: PlayerId, random: Random) {
  state.waiting = state.waiting.filter(w => w !== id)
  if (state.waiting.length) return
  if (!state.submissions.length) return cancelRound(state)
  // Mescolate, così l'ordine non rivela chi ha risposto prima.
  state.submissions = shuffle(state.submissions, random)
  state.phase = 'judge'
}

function choose(state: GameState, by: PlayerId, choice: number) {
  ensure(state.phase === 'judge' && by === state.judge, 'Ora non puoi scegliere.')
  const best = Number.isInteger(choice) ? state.submissions[choice] : undefined
  ensure(best, 'Questa risposta non esiste.')
  const player = find(state, best.player)
  player.score++
  state.winner = player.id
  state.phase = player.score >= state.goal ? 'over' : 'result'
}

function skip(state: GameState, id: PlayerId, random: Random) {
  const isPlaying = state.phase === 'answer' || state.phase === 'judge'
  if (isPlaying && id === state.judge) return cancelRound(state)
  ensure(state.phase === 'answer' && state.waiting.includes(id), 'Non stiamo aspettando questo giocatore.')
  stopWaitingFor(state, id, random)
}

/** Nessun punto: le carte giocate tornano in mano. */
function cancelRound(state: GameState) {
  for (const { player, cards } of state.submissions) find(state, player).hand.push(...cards)
  state.submissions = []
  state.waiting = []
  state.winner = null
  state.phase = 'result'
}

function remove(state: GameState, id: PlayerId, random: Random) {
  const player = find(state, id)
  const at = state.players.indexOf(player)
  const isPlaying = state.phase === 'answer' || state.phase === 'judge'
  if (isPlaying && id === state.judge) cancelRound(state)

  // A turno finito la sua risposta resta sul tavolo, altrimenti sparisce con lui.
  if (state.phase === 'answer' || state.phase === 'judge') {
    state.whitePile.discards.push(...state.submissions.filter(s => s.player === id).flatMap(s => s.cards))
    state.submissions = state.submissions.filter(s => s.player !== id)
  }
  state.whitePile.discards.push(...player.hand)
  player.hand = []
  state.players.splice(at, 1)
  if (at <= state.seat) state.seat-- // la rotazione prosegue da chi lo seguiva
  if (state.judge === id) state.judge = null

  if (state.phase === 'answer' && state.waiting.includes(id)) stopWaitingFor(state, id, random)
  else if (state.phase === 'judge' && !state.submissions.length) cancelRound(state)
}

function draw<Card>(pile: { deck: Card[]; discards: Card[] }, random: Random): Card | undefined {
  if (!pile.deck.length) {
    pile.deck = shuffle(pile.discards, random)
    pile.discards = []
  }
  return pile.deck.pop()
}

function shuffle<T>(items: T[], random: Random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
