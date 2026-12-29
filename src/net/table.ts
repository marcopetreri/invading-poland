// Quello che si dicono i telefoni e ciò che hanno in comune chi ospita e gli ospiti.

import type { View, WhiteCard } from '../game/types'

export interface Me {
  /** Segreto salvato nel telefono: permette di rientrare con le proprie carte. */
  key: string
  name: string
}

export type Move =
  | { type: 'play'; cards: WhiteCard[] }
  | { type: 'open' | 'choose'; choice: number }
  | { type: 'begin' | 'reveal' | 'close' }
export type ToHost = ({ type: 'hello' } & Me) | Move
export type ToGuest =
  | { type: 'view'; view: View }
  /** Mossa o ingresso non permessi. */
  | { type: 'refused'; text: string }
  /** Fuori dalla partita: il collegamento si chiude. */
  | { type: 'bye'; text: string }

/** Il tavolo visto da un telefono. L'interfaccia si iscrive e si ridisegna a ogni cambiamento. */
export abstract class Table {
  abstract readonly view: View | null
  /** Avviso breve per chi gioca. Il numero distingue due avvisi uguali. */
  notice: { id: number; text: string } | null = null
  private version = 0
  private readonly listeners = new Set<() => void>()

  abstract move(move: Move): void

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  readonly snapshot = () => this.version

  protected changed() {
    this.version++
    for (const listener of this.listeners) listener()
  }

  protected warn(text: string) {
    this.notice = { id: (this.notice?.id ?? 0) + 1, text }
    this.changed()
  }
}
