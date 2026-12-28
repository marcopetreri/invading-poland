import { decode, encode, sessionOf, type Signal } from './signal'

const GATHER_MS = 2500
const BEAT_MS = 1000
const SILENCE_MS = 4000

type Message = { type: 'beat' | 'echo'; at: number } | { type: 'ping' }

export interface LinkEvents {
  open(): void
  /** Risposta dell'altro telefono al battito, con il tempo di andata e ritorno. */
  beat(ms: number): void
  /** L'altra persona ha toccato "Manda un ping". */
  ping(): void
  /** true quando l'altro non risponde più, false quando torna. */
  silent(isSilent: boolean): void
  failed(): void
  log(text: string): void
}

/** Collegamento diretto tra due telefoni, senza server STUN o TURN. */
export class Link {
  code: number[] = []
  session = ''
  isOpen = false
  private readonly pc = new RTCPeerConnection({ iceServers: [] })
  private channel?: RTCDataChannel
  private timer?: number
  private lastEcho = 0
  private isSilent = false
  private ended = false

  private constructor(private readonly events: LinkEvents) {
    this.pc.addEventListener('iceconnectionstatechange', () => events.log(`Rete: ${this.pc.iceConnectionState}`))
    this.pc.addEventListener('connectionstatechange', () => {
      if (this.pc.connectionState === 'failed') this.fail()
    })
  }

  static async host(events: LinkEvents): Promise<Link> {
    const link = new Link(events)
    link.use(link.pc.createDataChannel('gioco'))
    await link.describe()
    return link
  }

  static async guest(offer: Signal, events: LinkEvents): Promise<Link> {
    const link = new Link(events)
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

  ping() {
    this.send({ type: 'ping' })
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
    const { bytes, addresses } = encode(local, this.session)
    this.code = bytes
    this.events.log(`Codice pronto: ${bytes.length} byte, indirizzi: ${addresses.join(', ') || 'nessuno'}`)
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
      this.events.open()
      this.beat()
      this.timer = window.setInterval(() => this.beat(), BEAT_MS)
    })
    channel.addEventListener('close', () => this.fail())
    channel.addEventListener('message', e => this.receive(JSON.parse(e.data)))
  }

  private receive(message: Message) {
    if (message.type === 'beat') this.send({ type: 'echo', at: message.at })
    if (message.type === 'ping') this.events.ping()
    if (message.type === 'echo') {
      this.lastEcho = performance.now()
      this.setSilent(false)
      this.events.beat(this.lastEcho - message.at)
    }
  }

  private beat() {
    if (performance.now() - this.lastEcho > SILENCE_MS) this.setSilent(true)
    this.send({ type: 'beat', at: performance.now() })
  }

  private setSilent(value: boolean) {
    if (value === this.isSilent) return
    this.isSilent = value
    this.events.silent(value)
  }

  private send(message: Message) {
    if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(message))
  }

  private fail() {
    if (this.ended) return
    this.close()
    this.events.failed()
  }
}
