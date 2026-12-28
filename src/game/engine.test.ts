import { describe, expect, test } from 'vitest'
import { createGame, HAND_SIZE, InvalidMove, reduce } from './engine.ts'
import type { Action, BlackCard, GameState, PlayerId } from './types.ts'
import { viewFor } from './view.ts'

/** Generatore ripetibile: a parità di seme la partita è sempre la stessa. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

const blacks = (count: number, pick = 1): BlackCard[] =>
  Array.from({ length: count }, (_, i) => ({ text: `Nera ${i} ${Array(pick).fill('_').join(' ')}`, pick }))
const whites = (count: number) => Array.from({ length: count }, (_, i) => `<bianca ${i}>`)

function table(players = 4, { black = blacks(30), white = whites(300) } = {}) {
  const random = seeded(players)
  let state = createGame({ black, white }, { key: 'segreto-1', name: 'G1' })
  const game = {
    get state() {
      return state
    },
    do(action: Action) {
      state = reduce(state, action, random)
      return state
    },
    playFor(id: PlayerId) {
      const cards = state.players.find(p => p.id === id)!.hand.slice(0, state.black!.pick)
      return game.do({ type: 'play', by: id, cards })
    },
    everyonePlays() {
      for (const id of [...state.waiting]) game.playFor(id)
      return state
    },
    finishRound() {
      game.everyonePlays()
      return game.do({ type: 'choose', by: state.judge!, choice: 0 })
    },
  }
  for (let n = 2; n <= players; n++) game.do({ type: 'join', key: `segreto-${n}`, name: `G${n}` })
  return game
}

function started(...options: Parameters<typeof table>) {
  const game = table(...options)
  game.do({ type: 'start', by: 1 })
  return game
}

const player = (state: GameState, id: PlayerId) => state.players.find(p => p.id === id)!

/** Ogni carta esiste una volta sola, ovunque si trovi. */
function allCards(state: GameState) {
  const { whitePile, blackPile } = state
  return {
    white: [...whitePile.deck, ...whitePile.discards, ...state.players.flatMap(p => p.hand), ...state.submissions.flatMap(s => s.cards)].sort(),
    black: [...blackPile.deck, ...blackPile.discards, ...(state.black ? [state.black] : [])].map(c => c.text).sort(),
  }
}

describe('ingresso', () => {
  test('servono 3 giocatori collegati', () => {
    const game = table(3)
    game.do({ type: 'disconnect', by: 3 })
    expect(() => game.do({ type: 'start', by: 1 })).toThrow('almeno 3')
    game.do({ type: 'join', key: 'segreto-3', name: 'G3' })
    expect(game.do({ type: 'start', by: 1 }).phase).toBe('answer')
  })

  test('entrano al massimo 10 giocatori', () => {
    const game = table(10)
    expect(() => game.do({ type: 'join', key: 'altro', name: 'Undicesimo' })).toThrow('al completo')
  })

  test('nomi ripuliti e mai doppi', () => {
    const game = table(1)
    game.do({ type: 'join', key: 'a', name: '  Anna   Maria ' })
    game.do({ type: 'join', key: 'b', name: 'anna maria' })
    expect(game.state.players.map(p => p.name)).toEqual(['G1', 'Anna Maria', 'anna maria 2'])
    expect(() => game.do({ type: 'join', key: 'c', name: '   ' })).toThrow('Scrivi un nome')
  })

  test('chi entra a partita iniziata gioca dal turno successivo', () => {
    const game = started(3)
    game.do({ type: 'join', key: 'tardi', name: 'Tardi' })
    expect(game.state.waiting).not.toContain(4)
    expect(player(game.state, 4).hand).toEqual([])
    game.finishRound()
    game.do({ type: 'next', by: 1 })
    expect(player(game.state, 4).hand).toHaveLength(HAND_SIZE)
  })
})

describe('partita', () => {
  test('dalla prima mano alla vittoria, poi si rigioca', () => {
    const game = table(4)
    game.do({ type: 'goal', by: 1, goal: 3 })
    game.do({ type: 'start', by: 1 })
    let rounds = 0
    while (game.finishRound().phase !== 'over') {
      rounds++
      game.do({ type: 'next', by: 1 })
    }
    expect(rounds).toBeGreaterThanOrEqual(2)
    expect(player(game.state, game.state.winner!).score).toBe(3)
    expect(() => game.do({ type: 'next', by: 1 })).toThrow(InvalidMove)

    game.do({ type: 'start', by: 1 })
    expect(game.state.players.map(p => p.score)).toEqual([0, 0, 0, 0])
    expect(game.state.round).toBe(1)
    expect(allCards(game.state)).toEqual(allCards(table(4).state))
  })

  test('ogni turno 10 carte a testa e un punto a chi vince', () => {
    const game = started(5)
    for (let i = 0; i < 4; i++) {
      expect(game.state.players.map(p => p.hand.length)).toEqual(Array(5).fill(HAND_SIZE))
      const before = game.state.players.reduce((sum, p) => sum + p.score, 0)
      game.finishRound()
      expect(game.state.players.reduce((sum, p) => sum + p.score, 0)).toBe(before + 1)
      game.do({ type: 'next', by: game.state.judge! })
    }
  })

  test('il giudice ruota in ordine e salta chi non c’è', () => {
    const game = started(4)
    const judges: PlayerId[] = []
    for (let i = 0; i < 8; i++) {
      judges.push(game.state.judge!)
      game.finishRound()
      if (i < 7) game.do({ type: 'next', by: 1 })
      if (game.state.phase === 'over') break
    }
    const first = judges[0]
    expect(judges).toEqual(judges.map((_, i) => ((first - 1 + i) % 4) + 1))

    const other = started(4)
    const following = (other.state.judge! % 4) + 1
    other.finishRound()
    other.do({ type: 'disconnect', by: following })
    other.do({ type: 'next', by: 1 })
    expect(other.state.judge).toBe((following % 4) + 1)
  })

  test('le carte con più spazi tengono l’ordine scelto', () => {
    const game = started(3, { black: blacks(5, 3) })
    const id = game.state.waiting[0]
    const [a, b, c] = player(game.state, id).hand
    expect(() => game.do({ type: 'play', by: id, cards: [a, b] })).toThrow('Scegli 3 carte')
    game.do({ type: 'play', by: id, cards: [c, a, b] })
    expect(viewFor(game.state, id).played).toEqual([c, a, b])
    expect(player(game.state, id).hand).toHaveLength(HAND_SIZE - 3)
  })

  test('mazzi finiti: si rimescolano gli scarti', () => {
    const game = table(3, { black: blacks(2), white: whites(34) })
    game.do({ type: 'goal', by: 1, goal: 20 })
    const before = allCards(game.state)
    game.do({ type: 'start', by: 1 })
    for (let i = 0; i < 25; i++) {
      expect(game.state.black).not.toBeNull()
      expect(game.state.players.every(p => p.hand.length === HAND_SIZE)).toBe(true)
      game.finishRound()
      game.do({ type: 'next', by: 1 })
    }
    expect(allCards(game.state)).toEqual(before)
  })

  test('salvata e riaperta è identica', () => {
    const game = started(4)
    game.playFor(game.state.waiting[0])
    expect(JSON.parse(JSON.stringify(game.state))).toEqual(game.state)
  })
})

describe('assenze', () => {
  test('chi rientra ritrova carte e punti e può ancora giocare', () => {
    const game = started(4)
    const id = game.state.waiting[1]
    const before = player(game.state, id)
    game.do({ type: 'disconnect', by: id })
    game.do({ type: 'join', key: before.key, name: 'Altro nome' })
    expect(player(game.state, id)).toEqual(before)
    expect(game.playFor(id).submissions).toHaveLength(1)
  })

  test('chi ospita salta un assente e il turno prosegue', () => {
    const game = started(4)
    const [a, b, absent] = game.state.waiting
    game.do({ type: 'disconnect', by: absent })
    game.playFor(a)
    game.playFor(b)
    expect(game.state.phase).toBe('answer')
    expect(() => game.do({ type: 'skip', by: 2, player: absent })).toThrow('solo chi ospita')
    game.do({ type: 'skip', by: 1, player: absent })
    expect(game.state.phase).toBe('judge')
    expect(game.state.submissions).toHaveLength(2)
  })

  test.each(['skip', 'remove'] as const)('manca il giudice (%s): turno annullato e carte di nuovo in mano', type => {
    const game = started(5)
    if (game.state.judge === 1) {
      game.finishRound()
      game.do({ type: 'next', by: 1 })
    }
    const scores = game.state.players.map(p => p.score)
    const judge = game.state.judge!
    game.everyonePlays()
    game.do({ type, by: 1, player: judge })
    expect(game.state.phase).toBe('result')
    expect(game.state.winner).toBeNull()
    expect(game.state.players.every(p => p.hand.length === HAND_SIZE)).toBe(true)
    if (type === 'skip') expect(game.state.players.map(p => p.score)).toEqual(scores)
    game.do({ type: 'next', by: 1 })
    expect(game.state.judge).toBe((judge % 5) + 1)
  })

  test('se escono tutti quelli che devono rispondere il turno si annulla', () => {
    const game = started(3)
    for (const id of [...game.state.waiting]) game.do({ type: 'skip', by: 1, player: id })
    expect(game.state.phase).toBe('result')
    expect(game.state.winner).toBeNull()
  })

  test('togliere un giocatore non cambia il turno degli altri', () => {
    const game = started(5)
    const order = [0, 1, 2, 3, 4].map(i => ((game.state.judge! - 1 + i) % 5) + 1)
    const removed = order.find((id, i) => i > 0 && id !== 1)!
    game.do({ type: 'remove', by: 1, player: removed })
    const seen = [game.state.judge!]
    for (let i = 0; i < 3; i++) {
      game.finishRound()
      game.do({ type: 'next', by: 1 })
      seen.push(game.state.judge!)
    }
    expect(seen).toEqual(order.filter(id => id !== removed))
    expect(() => game.do({ type: 'remove', by: 1, player: 1 })).toThrow(InvalidMove)
  })
})

describe('mosse non valide', () => {
  test('non cambiano la partita', () => {
    const game = started(4)
    const [a, b] = game.state.waiting
    const judge = game.state.judge!
    const mine = player(game.state, a).hand
    const theirs = player(game.state, b).hand
    const before = structuredClone(game.state)
    const wrong: Action[] = [
      { type: 'play', by: judge, cards: [player(game.state, judge).hand[0]] },
      { type: 'play', by: a, cards: [theirs[0]] },
      { type: 'play', by: a, cards: [] },
      { type: 'play', by: a, cards: [mine[0], mine[1]] },
      { type: 'play', by: a, cards: null as never },
      { type: 'play', by: 99, cards: [mine[0]] },
      { type: 'choose', by: judge, choice: 0 },
      { type: 'next', by: 1 },
      { type: 'start', by: 1 },
      { type: 'goal', by: 1, goal: 3 },
      { type: 'disconnect', by: 99 },
    ]
    for (const action of wrong) expect(() => game.do(action), JSON.stringify(action)).toThrow(InvalidMove)
    expect(game.state).toEqual(before)

    game.playFor(a)
    expect(() => game.playFor(a)).toThrow('Ora non puoi')
    game.everyonePlays()
    expect(() => game.do({ type: 'choose', by: a, choice: 0 })).toThrow('Ora non puoi')
    for (const choice of [-1, 3, 0.5, NaN, '0' as never])
      expect(() => game.do({ type: 'choose', by: judge, choice })).toThrow('non esiste')
  })

  test('la stessa carta non vale due volte', () => {
    const game = started(3, { black: blacks(5, 2) })
    const id = game.state.waiting[0]
    const [card] = player(game.state, id).hand
    expect(() => game.do({ type: 'play', by: id, cards: [card, card] })).toThrow('Non hai')
  })
})

/** Nessuno vede carte altrui, mazzi o identificativi segreti. */
function checkSecrecy(state: GameState) {
  for (const me of state.players) {
    const view = viewFor(state, me.id)
    const text = JSON.stringify(view)
    const isJudged = state.phase === 'result' || state.phase === 'over'
    const onTable = state.phase === 'answer' ? [] : state.submissions.flatMap(s => s.cards)
    const hidden = [
      ...state.whitePile.deck,
      ...state.whitePile.discards,
      ...state.players.filter(p => p !== me).flatMap(p => p.hand),
      ...state.submissions.filter(s => s.player !== me.id).flatMap(s => s.cards),
    ].filter(card => !onTable.includes(card))
    expect(hidden.filter(card => text.includes(card))).toEqual([])
    expect(text).not.toContain('segreto-')
    expect(Object.keys(view).sort()).toEqual(
      ['answers', 'black', 'goal', 'hand', 'me', 'phase', 'played', 'players', 'round', 'winner'].sort(),
    )
    if (!isJudged) expect(view.answers.every(a => a.player === null)).toBe(true)
  }
}

describe('segretezza', () => {
  test('gli autori si scoprono solo dopo la scelta', () => {
    const game = started(4)
    game.playFor(game.state.waiting[0])
    checkSecrecy(game.state)
    expect(viewFor(game.state, game.state.judge!).answers).toEqual([])
    game.everyonePlays()
    checkSecrecy(game.state)
    expect(viewFor(game.state, game.state.judge!).answers.map(a => a.player)).toEqual([null, null, null])
    game.do({ type: 'choose', by: game.state.judge!, choice: 1 })
    const view = viewFor(game.state, 1)
    expect(view.answers[1].player).toBe(view.winner)
  })

  test('l’ordine delle risposte non segue quello di gioco', () => {
    const orders = new Set<string>()
    for (let seed = 0; seed < 30; seed++) {
      const random = seeded(seed)
      let state = started(4).state
      const played = [...state.waiting]
      for (const by of played) state = reduce(state, { type: 'play', by, cards: [player(state, by).hand[0]] }, random)
      orders.add(state.submissions.map(s => played.indexOf(s.player)).join())
    }
    expect(orders.size).toBe(6)
  })
})

test('300 partite a caso: nessuna carta persa, nessun segreto, nessun blocco', () => {
  let finished = 0
  for (let seed = 1; seed <= 300; seed++) {
    const random = seeded(seed)
    const pickOne = <T>(items: T[]): T => items[Math.floor(random() * items.length)]
    const black = [...blacks(6), ...blacks(3, 2), ...blacks(2, 3)]
    let state = createGame({ black, white: whites(130) }, { key: 'segreto-h', name: 'Host' })
    const total = allCards(state)
    let keys = 1
    const attempt = (action: Action) => {
      try {
        state = reduce(state, action, random)
      } catch (error) {
        if (!(error instanceof InvalidMove)) throw error
      }
    }
    attempt({ type: 'goal', by: 1, goal: 3 })
    for (let move = 0; move < 250 && state.phase !== 'over'; move++) {
      const anyone = pickOne(state.players)
      const chance = random()
      if (chance < 0.06) attempt({ type: 'join', key: `segreto-${keys++}`, name: 'Ospite' })
      else if (chance < 0.12 && anyone.id !== 1) attempt({ type: 'disconnect', by: anyone.id })
      else if (chance < 0.18) attempt({ type: 'join', key: anyone.key, name: anyone.name })
      else if (chance < 0.2) attempt({ type: 'remove', by: 1, player: anyone.id })
      else if (chance < 0.24) attempt({ type: 'skip', by: 1, player: anyone.id })
      else if (state.phase === 'lobby') attempt(state.players.length < 4 ? { type: 'join', key: `segreto-${keys++}`, name: 'Ospite' } : { type: 'start', by: 1 })
      else if (state.phase === 'answer') {
        const by = random() < 0.9 ? pickOne(state.waiting) : anyone.id
        attempt({ type: 'play', by, cards: player(state, by).hand.slice(0, state.black!.pick) })
      } else if (state.phase === 'judge') attempt({ type: 'choose', by: state.judge!, choice: Math.floor(random() * 4) })
      else attempt({ type: 'next', by: 1 })

      expect(allCards(state)).toEqual(total)
      if (move % 5 === 0) checkSecrecy(state)
      const present = state.players.filter(p => p.connected)
      expect(state.players.every(p => p.hand.length <= HAND_SIZE)).toBe(true)
      // C'è sempre un modo per andare avanti, anche se qualcuno sparisce.
      if (state.phase === 'answer') expect(state.waiting.length).toBeGreaterThan(0)
      if (state.phase === 'judge') expect(state.submissions.length).toBeGreaterThan(0)
      if (state.phase === 'answer' || state.phase === 'judge') expect(state.players.some(p => p.id === state.judge)).toBe(true)
      expect(present.length).toBeGreaterThan(0)
    }
    if (state.phase === 'over') finished++
  }
  expect(finished).toBeGreaterThan(200)
})
