export interface BlackCard {
  /** Ogni "_" è uno spazio da riempire. Senza spazi, la risposta segue la domanda. */
  text: string
  /** Quante carte bianche si giocano. */
  pick: number
}

/** Le carte bianche sono il loro testo: nel mazzo non ce ne sono due uguali. */
export type WhiteCard = string
export type PlayerId = number

export interface Player {
  id: PlayerId
  /** Segreto tra il giocatore e chi ospita: permette di rientrare con le proprie carte. */
  key: string
  name: string
  score: number
  hand: WhiteCard[]
  connected: boolean
}

export interface Submission {
  player: PlayerId
  cards: WhiteCard[]
}

interface Pile<Card> {
  deck: Card[]
  discards: Card[]
}

/**
 * - `lobby`: si aspettano i giocatori
 * - `answer`: tutti tranne il giudice scelgono le carte
 * - `judge`: il giudice sceglie la risposta migliore
 * - `result`: turno finito; senza vincitore se è stato annullato
 * - `over`: qualcuno ha raggiunto il punteggio
 */
export type Phase = 'lobby' | 'answer' | 'judge' | 'result' | 'over'

/** Tutta la partita. Sta solo sul telefono di chi ospita e si può salvare come JSON. */
export interface GameState {
  phase: Phase
  goal: number
  round: number
  /** In ordine di turno. Il primo è chi ospita. */
  players: Player[]
  nextId: PlayerId
  /** Posizione in `players` da cui riparte la rotazione del giudice. */
  seat: number
  judge: PlayerId | null
  black: BlackCard | null
  /** Chi deve ancora giocare in questo turno. */
  waiting: PlayerId[]
  submissions: Submission[]
  winner: PlayerId | null
  blackPile: Pile<BlackCard>
  whitePile: Pile<WhiteCard>
}

export type Action =
  /** Entra un giocatore nuovo, o ne rientra uno già conosciuto. */
  | { type: 'join'; key: string; name: string }
  | { type: 'disconnect'; by: PlayerId }
  | { type: 'play'; by: PlayerId; cards: WhiteCard[] }
  /** Il giudice sceglie la risposta in quella posizione. */
  | { type: 'choose'; by: PlayerId; choice: number }
  | { type: 'next'; by: PlayerId }
  // Solo chi ospita
  | { type: 'goal'; by: PlayerId; goal: number }
  | { type: 'start'; by: PlayerId }
  | { type: 'skip'; by: PlayerId; player: PlayerId }
  | { type: 'remove'; by: PlayerId; player: PlayerId }

export interface PlayerView {
  id: PlayerId
  name: string
  score: number
  connected: boolean
  isHost: boolean
  isJudge: boolean
  /** Manca ancora la sua risposta in questo turno. */
  isWaiting: boolean
  hasPlayed: boolean
}

/** Quello che un giocatore può vedere, e che riceve da chi ospita. */
export interface View {
  me: PlayerId
  phase: Phase
  goal: number
  round: number
  players: PlayerView[]
  black: BlackCard | null
  hand: WhiteCard[]
  /** Le carte che ho giocato in questo turno. */
  played: WhiteCard[] | null
  /** Vuoto finché non hanno risposto tutti; senza autori finché il giudice non sceglie. */
  answers: { cards: WhiteCard[]; player: PlayerId | null }[]
  winner: PlayerId | null
}
