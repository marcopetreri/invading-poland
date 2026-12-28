import type { View } from '../game/types'
import type { Connection } from './link'
import { log } from './log'
import { Table, type Me, type Move, type ToGuest, type ToHost } from './table'

/** Il tavolo su un telefono ospite: mostra ciò che riceve e manda le proprie mosse. */
export class GuestTable extends Table {
  view: View | null = null
  /** `weak`: chi ospita non risponde, può riprendersi da solo. `lost`: bisogna rientrare. */
  status: 'connected' | 'weak' | 'lost' = 'connected'
  /** Perché si è fuori dalla partita. */
  goodbye: string | null = null
  private link?: Connection

  constructor(private readonly me: Me) {
    super()
  }

  connect(link: Connection) {
    this.link?.close()
    this.link = link
    this.status = 'connected'
    link.events = {
      message: data => this.receive(data as ToGuest),
      silent: isSilent => {
        log(`Chi ospita ${isSilent ? 'non risponde' : 'risponde di nuovo'}`)
        this.status = isSilent ? 'weak' : 'connected'
        this.changed()
      },
      failed: () => {
        log('Collegamento con chi ospita perso')
        this.status = 'lost'
        this.changed()
      },
    }
    this.send({ type: 'hello', ...this.me })
    this.changed()
  }

  move(move: Move) {
    this.send(move)
  }

  leave() {
    this.link?.close()
  }

  private send(message: ToHost) {
    this.link?.send(message)
  }

  private receive(message: ToGuest) {
    if (message?.type === 'view') {
      this.view = message.view
      this.changed()
    } else if (message?.type === 'refused') this.warn(message.text)
    else if (message?.type === 'bye') {
      this.goodbye = message.text
      this.link!.events = {}
      this.link!.close()
      this.changed()
    }
  }
}
