import { log } from './log'
import { agreedCredentials, answerOf, credentialsOf, speak, withCredentials, type Credentials, type Identity, type Spoken } from './reply'
import { decode, encode, sessionOf, type Reply, type Signal } from './signal'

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
  /** Da mostrare come QR. */
  code: number[] = []
  /** Da suonare, quando chi entra risponde con il suono. */
  spoken: Spoken | null = null
  session = ''
  isOpen = false
  private readonly pc: RTCPeerConnection
  private channel?: RTCDataChannel
  private timer?: number
  private lastEcho = 0
  private isSilent = false
  private ended = false

  private constructor(public events: LinkEvents, private readonly reply: Reply, certificate?: RTCCertificate) {
    this.pc = new RTCPeerConnection({ iceServers: [], ...(certificate && { certificates: [certificate] }) })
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

  /** Con `identity` risponde con il suono, altrimenti con un QR. */
  static async guest(offer: Signal, events: LinkEvents, identity?: Identity, isLong = false): Promise<Link> {
    const link = new Link(events, offer.reply, identity?.certificate)
    link.session = offer.session
    link.pc.addEventListener('datachannel', e => link.use(e.channel))
    await link.pc.setRemoteDescription(offer.description)
    await (identity ? link.prepareToSpeak(offer, identity, isLong) : link.describe())
    return link
  }

  /** Vero se i telefoni si raggiungono, anche quando il collegamento non è ancora aperto. */
  get isReached() {
    return this.isOpen || ['connected', 'completed'].includes(this.pc.iceConnectionState)
  }

  /** Lo stesso invito, ma con un altro modo di rispondere. */
  codeFor(reply: Reply): number[] {
    return encode(this.pc.localDescription!, this.session, reply).bytes
  }

  /** Solo host: restituisce false se i dati non rispondono a questa offerta. */
  async accept(code: number[] | null): Promise<boolean> {
    const answer = decode(code)
    if (answer?.kind !== 'answer' || answer.session !== this.session) return false
    if (this.pc.signalingState !== 'have-local-offer') return false
    await this.pc.setRemoteDescription(answer.description)
    return true
  }

  /** Solo host: la risposta sentita. Senza credenziali valgono quelle concordate. */
  async acceptSpoken(print: number[], credentials?: Credentials): Promise<void> {
    credentials ??= await agreedCredentials(this.pc.localDescription!.sdp, print)
    await this.pc.setRemoteDescription(answerOf(print, credentials))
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

  /** La risposta corta usa la password concordata. Se il browser non permette di sceglierla, quella lunga porta la sua. */
  private async prepareToSpeak(offer: Signal, { certificate: _, print }: Identity, isLong: boolean) {
    const agreed = await agreedCredentials(offer.description.sdp!, print)
    const answer = await this.pc.createAnswer()
    if (!isLong) {
      try {
        await this.pc.setLocalDescription({ type: 'answer', sdp: withCredentials(answer.sdp!, agreed) })
      } catch (error) {
        log(`Password concordata rifiutata: ${error}`)
      }
    }
    if (this.pc.signalingState !== 'stable') await this.pc.setLocalDescription(answer)
    const own = credentialsOf(this.pc.localDescription!.sdp)
    const isAgreed = own.pwd === agreed.pwd && own.ufrag === agreed.ufrag
    this.spoken = speak(this.session, print, isAgreed ? undefined : own)
    log(`Risposta pronta: ${!this.spoken ? 'questo browser non può suonarla' : isAgreed ? 'corta, un suono' : 'lunga, due suoni'}`)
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
