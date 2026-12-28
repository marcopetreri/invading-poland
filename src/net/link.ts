import { decode, encode, sessionOf, type Reply, type Signal } from './signal'
import { log } from './log'

const GATHER_MS = 2500
const BEAT_MS = 1000
const SILENCE_MS = 4000

type Message = { type: 'beat' | 'echo'; at: number } | { type: 'data'; data: unknown }

export interface LinkEvents {
  open?(): void
  /** Dati dall'altro telefono: vanno controllati prima di usarli. */
  message?(data: unknown): void
  /** true quando l'altro non risponde più, false quando torna. */
  silent?(isSilent: boolean): void
  /** Il collegamento è finito e va rifatto da capo. */
  failed?(): void
}

/** Quello che serve al gioco di un collegamento. */
export interface Connection {
  /** Cambia padrone: prima chi collega i telefoni, poi la partita. */
  events: LinkEvents
  send(data: unknown): void
  close(): void
}

/** Collegamento diretto tra due telefoni, senza server STUN o TURN. */
export class Link implements Connection {
  code: number[] = []
  session = ''
  isOpen = false
  private readonly pc = new RTCPeerConnection({ iceServers: [] })
  private channel?: RTCDataChannel
  private timer?: number
  private lastEcho = 0
  private isSilent = false
  private ended = false

  private constructor(public events: LinkEvents, private readonly reply: Reply) {
    this.pc.addEventListener('iceconnectionstatechange', () => log(`Rete: ${this.pc.iceConnectionState}`))
    this.pc.addEventListener('connectionstatechange', () => {
      if (this.pc.connectionState === 'failed') this.fail()
    })
  }

  static async host(events: LinkEvents, reply: Reply): Promise<Link> {
    const link = new Link(events, reply)
    link.use(link.pc.createDataChannel('gioco'))
    await link.describe()
    return link
  }

  static async guest(offer: Signal, events: LinkEvents): Promise<Link> {
    const link = new Link(events, offer.reply)
    link.session = offer.session
    link.pc.addEventListener('datachannel', e => link.use(e.channel))
    await link.pc.setRemoteDescription(offer.description)
    await link.describe()
    return link
  }

  /** Solo host: restituisce false se i dati non rispondono a questa offerta. */
  async accept(code: number[] | null): Promise<boolean> {
    const answer = decode(code)
    if (answer?.kind !== 'answer' || answer.session !== this.session) return false
    if (this.pc.signalingState !== 'have-local-offer') return false
    await this.pc.setRemoteDescription(answer.description)
    return true
  }

  send(data: unknown) {
    this.post({ type: 'data', data })
  }

  close() {
    this.ended = true
    clearInterval(this.timer)
    this.pc.close()
  }

  private async describe() {
    await this.pc.setLocalDescription()
    await this.gathered()
    const local = this.pc.localDescription!
    this.session ||= sessionOf(local.sdp)
    const { bytes, addresses } = encode(local, this.session, this.reply)
    this.code = bytes
    log(`Codice pronto: ${bytes.length} byte, indirizzi: ${addresses.join(', ') || 'nessuno'}`)
  }

  private gathered(): Promise<void> {
    return new Promise(resolve => {
      const check = () => this.pc.iceGatheringState === 'complete' && resolve()
      this.pc.addEventListener('icegatheringstatechange', check)
      setTimeout(resolve, GATHER_MS)
      check()
    })
  }

  private use(channel: RTCDataChannel) {
    this.channel = channel
    channel.addEventListener('open', () => {
      this.isOpen = true
      this.lastEcho = performance.now()
      this.events.open?.()
      this.beat()
      this.timer = window.setInterval(() => this.beat(), BEAT_MS)
    })
    channel.addEventListener('close', () => this.fail())
    channel.addEventListener('message', e => this.receive(e.data))
  }

  private receive(text: string) {
    let message: Message | null
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    if (message?.type === 'beat') this.post({ type: 'echo', at: message.at })
    if (message?.type === 'data') this.events.message?.(message.data)
    if (message?.type === 'echo') {
      this.lastEcho = performance.now()
      this.setSilent(false)
    }
  }

  private beat() {
    if (performance.now() - this.lastEcho > SILENCE_MS) this.setSilent(true)
    this.post({ type: 'beat', at: performance.now() })
  }

  private setSilent(value: boolean) {
    if (value === this.isSilent) return
    this.isSilent = value
    this.events.silent?.(value)
  }

  private post(message: Message) {
    if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(message))
  }

  private fail() {
    if (this.ended) return
    this.close()
    this.events.failed?.()
  }
}
