// La porta della stanza: il telefono di chi ospita mostra sempre un QR, ascolta e fa entrare una persona alla volta.

import { Link } from './link'
import { log } from './log'
import { captureProblem, describeProblem, type Problem } from './problem'
import { Collector, expected } from './reply'
import { Scanner } from './scanner'
import { decode, fromBase45 } from './signal'
import { Microphone } from './sound'
import { Ear } from './sounds/listen'
import { RATE, SOUND_NAMES, SOUNDS, type SoundName } from './sounds/sounds'

/** Oltre questo tempo si mostra il QR per il prossimo, anche se il collegamento non è ancora pronto. */
const PATIENCE_MS = 3000
const REACH_MS = 15_000

export interface ReceptionState {
  /** Il codice da mostrare come QR. */
  code: number[] | null
  /** `understood` resta finché il telefono è collegato, o quasi. */
  mic: 'off' | 'waiting' | 'hearing' | 'understood'
  /** Il QR è coperto: sta già entrando qualcuno. */
  isCovered: boolean
  /** "Due QR": chi ospita inquadra il QR di chi entra, invece di ascoltare. */
  isScanning: boolean
  /** Suoni sentiti e non capiti, di fila. */
  misses: number
  /** È stato inquadrato il QR di chi aveva letto un invito già usato. */
  isStale: boolean
  problem: Problem | null
}

export const CLOSED: ReceptionState = {
  code: null,
  mic: 'off',
  isCovered: false,
  isScanning: false,
  misses: 0,
  isStale: false,
  problem: null,
}

interface Options {
  video: HTMLVideoElement
  /** Comincia già con "due QR". */
  isScanning?: boolean
  onState(state: ReceptionState): void
  onLink(link: Link): void
}

/** A caso, ma diverso dal precedente. */
const randomSound = (previous?: SoundName): SoundName => {
  const others = SOUND_NAMES.filter(name => name !== previous)
  return others[Math.floor(Math.random() * others.length)]
}

export class Reception {
  private state: ReceptionState
  private isStopped = false
  private microphone?: Microphone
  private readonly scanner: Scanner
  private ear?: Ear
  /** L'invito mostrato adesso. */
  private link?: Link
  private sound?: SoundName
  /** L'ultimo invito letto da un QR: quel QR resta davanti alla fotocamera ancora per un po'. */
  private readSession?: Link['session']
  /** Inviti già usati, che si stanno collegando. */
  private readonly entering = new Set<Link>()
  /** Microfono o fotocamera accesi. */
  private isOpen = false
  private turn = 0
  private invites = 0
  private halfTimer = 0
  private busy = 0
  private heardSeconds = 0

  constructor(private readonly options: Options) {
    this.state = { ...CLOSED, isScanning: !!options.isScanning }
    this.scanner = new Scanner(options.video, text => void this.read(text), text => log(`Lettore QR: ${text}`))
  }

  async start() {
    document.addEventListener('visibilitychange', this.onVisible)
    await this.open()
  }

  stop() {
    this.isStopped = true
    document.removeEventListener('visibilitychange', this.onVisible)
    clearTimeout(this.halfTimer)
    this.closeSenses()
    this.link?.close()
    this.entering.forEach(link => link.close())
  }

  async useScanner(isScanning: boolean) {
    if (isScanning === this.state.isScanning) return
    log(isScanning ? 'Passo a due QR' : 'Torno ai suoni')
    this.set({ isScanning, misses: 0, isStale: false, isCovered: false })
    await this.open()
  }

  /** Quanta parte del tempo serve a questo telefono per ascoltare. */
  get effort(): string {
    return this.heardSeconds ? `${Math.round(this.busy / this.heardSeconds / 10)}%` : '–'
  }

  // Tornando sulla pagina il microfono può essere spento e l'indirizzo del telefono cambiato: si ricomincia.
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') void this.open()
  }

  /** Accende microfono o fotocamera, poi prepara un invito: il browser rivela l'indirizzo locale solo dopo un permesso. */
  async open() {
    const turn = ++this.turn
    this.closeSenses()
    this.set({ code: null, mic: 'off', isCovered: false, problem: null })
    const { isScanning } = this.state
    try {
      if (isScanning) log(`Fotocamera attiva, ${await this.scanner.start()}`)
      else {
        const microphone = (this.microphone = new Microphone())
        await microphone.start(samples => this.hear(samples))
        log('Microfono attivo')
      }
    } catch (error) {
      if (turn !== this.turn) return
      const problem = captureProblem(error, isScanning ? 'Fotocamera' : 'Microfono')
      if (problem) this.report(problem)
      return
    }
    if (this.isStopped) return this.closeSenses()
    if (turn !== this.turn) return
    this.isOpen = true
    await this.invite()
  }

  private closeSenses() {
    this.isOpen = false
    this.microphone?.stop()
    this.microphone = undefined
    this.scanner.stop()
    this.ear = undefined
  }

  /** Un QR nuovo: ognuno vale per una persona sola. */
  private async invite() {
    const count = ++this.invites
    const old = this.link
    this.link = undefined
    old?.close()
    const sound = randomSound(this.sound)
    this.sound = sound
    let link: Link
    try {
      link = await Link.host({ failed: () => {} }, sound)
    } catch (error) {
      return this.report({ kind: 'other', title: 'Il QR non è pronto', text: String(error) })
    }
    if (this.isStopped || !this.isOpen || count !== this.invites) return link.close()
    this.link = link
    if (!this.state.isScanning) this.listenFor(link, sound)
    this.set({ code: link.codeFor(this.state.isScanning ? 'scan' : sound) })
    log(`QR pronto, ${this.state.isScanning ? 'aspetto un QR' : `aspetto il suono ${sound}`}`)
  }

  private listenFor(link: Link, sound: SoundName) {
    const collector = new Collector()
    this.ear = new Ear(sound, expected(link.session), {
      hearing: () => {
        clearTimeout(this.halfTimer)
        log(`Sento il suono ${sound}`)
        this.set({ mic: 'hearing', isCovered: true })
      },
      missed: () => this.miss('Suono non capito'),
      understood: (code, which) => {
        clearTimeout(this.halfTimer)
        const reply = collector.add(code, which)
        log(`Suono capito${which ? `, parte ${which} di 2` : ''}. Ascoltare impegna il telefono al ${this.effort}`)
        if (reply) return void this.admit(link, () => link.acceptSpoken(reply.print, reply.credentials))
        // Manca l'altra metà, che arriva subito dopo o alla ripetizione.
        this.set({ mic: 'hearing', isCovered: true })
        this.halfTimer = window.setTimeout(() => this.miss('Manca la seconda parte del suono'), (SOUNDS[sound].duration + 1) * 1000)
      },
    })
    if (!this.state.isCovered) this.set({ mic: 'waiting' })
  }

  private hear(samples: Float32Array) {
    const before = performance.now()
    this.ear?.push(samples)
    this.busy += performance.now() - before
    this.heardSeconds += samples.length / RATE
  }

  private miss(why: string) {
    log(why)
    this.set({ mic: 'waiting', isCovered: false, misses: this.state.misses + 1 })
  }

  private async read(text: string) {
    const { link } = this
    const bytes = fromBase45(text)
    const answer = decode(bytes)
    if (!link || answer?.kind !== 'answer' || answer.session === this.readSession) return
    if (answer.session !== link.session) return this.set({ isStale: true })
    this.readSession = answer.session
    log('QR di risposta letto')
    await this.admit(link, () => link.accept(bytes))
  }

  /** Collega chi ha risposto e intanto prepara il QR per il prossimo. */
  private async admit(link: Link, accept: () => Promise<unknown>) {
    const startedAt = performance.now()
    this.link = undefined
    this.ear = undefined
    this.entering.add(link)
    this.set({ mic: this.state.isScanning ? 'off' : 'understood', isCovered: true, misses: 0, isStale: false, problem: null })
    navigator.vibrate?.(80)
    const opened = new Promise<boolean>(resolve => {
      const lose = window.setTimeout(() => fail(), REACH_MS)
      const fail = () => {
        clearTimeout(lose)
        resolve(false)
        if (!this.entering.delete(link)) return
        link.close()
        this.report({ kind: 'network' })
      }
      link.events = {
        open: () => {
          clearTimeout(lose)
          this.entering.delete(link)
          log(`Collegati ${((performance.now() - startedAt) / 1000).toFixed(1).replace('.', ',')} s dopo la risposta`)
          resolve(true)
          this.options.onLink(link)
        },
        failed: fail,
      }
    })
    try {
      await accept()
    } catch (error) {
      log(`Risposta rifiutata: ${error}`)
      this.entering.delete(link)
      link.close()
    }
    await Promise.all([this.invite(), Promise.race([opened, new Promise(resolve => setTimeout(resolve, PATIENCE_MS))])])
    this.set({ isCovered: false, mic: this.state.isScanning ? 'off' : this.ear ? 'waiting' : 'off' })
  }

  private report(problem: Problem) {
    log(`Errore: ${describeProblem(problem)}`)
    this.set({ problem })
  }

  private set(change: Partial<ReceptionState>) {
    if (this.isStopped) return
    this.state = { ...this.state, ...change }
    this.options.onState(this.state)
  }
}
