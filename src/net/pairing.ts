// Collega due telefoni: uno mostra un QR, l'altro lo legge e risponde con un secondo QR o fischiando.

import { Link } from './link'
import { log } from './log'
import { Scanner, type Facing } from './scanner'
import { decode, fromBase45, shorten, type Reply } from './signal'
import { beep, Listener, Speaker, unlockAudio } from './sound'

const REACH_MS = 15_000
const HINT_MS = 12_000

const FACE = 'Mettete i telefoni uno davanti all’altro, a circa 25 cm, con gli schermi che si guardano.'
const FACE_SLOW = 'Non riesco a leggere. Alzate la luminosità, allontanate un po’ i telefoni ed evitate i riflessi.'
const LISTEN = 'L’altro telefono lo inquadra e risponde fischiando. Tenete i telefoni vicini.'
const LISTEN_SLOW = 'Non sento la risposta. Avvicinate i telefoni e alzate il volume, oppure leggi il suo QR.'
const AIM = 'Inquadra il QR sullo schermo di chi ospita, a circa 20 cm.'
const AIM_SLOW = 'Non riesco a leggere. Alzate la luminosità, allontana un po’ il telefono ed evita i riflessi.'
const SING = 'Alza il volume e tieni il telefono vicino all’altro. Il QR serve solo se i fischi non arrivano.'

export type Role = 'host' | 'guest'

export type Problem =
  /** I telefoni si sono scambiati i dati ma non si raggiungono: quasi sempre manca un permesso. */
  | { kind: 'network' }
  | { kind: 'denied'; what: 'Fotocamera' | 'Microfono' }
  | { kind: 'other'; title: string; text: string }

export interface PairingState {
  /** Il codice da mostrare come QR. */
  code: number[] | null
  /** Cosa scrivere al posto del QR quando non c'è. */
  waiting: string
  step: string
  hint: string
  camera: Facing | null
  isListening: boolean
  canRepeat: boolean
  problem: Problem | null
}

const secondsSince = (start: number) => `${((performance.now() - start) / 1000).toFixed(1).replace('.', ',')} s`

export class Pairing {
  private state: PairingState = {
    code: null,
    waiting: '',
    step: '',
    hint: '',
    camera: null,
    isListening: false,
    canRepeat: false,
    problem: null,
  }
  private stopped = false
  private link?: Link
  private readonly scanner: Scanner
  private readonly listener = new Listener()
  private speaker?: Speaker
  private spoken: number[] | null = null
  private onCode: (code: number[] | null, how: string) => void = () => {}
  private startedAt = 0
  private hintTimer?: number
  private reachTimer?: number

  constructor(
    private readonly options: {
      role: Role
      reply: Reply
      video: HTMLVideoElement
      onState(state: PairingState): void
      /** Livello del microfono, da 0 a 1. */
      onLevel(level: number): void
      onLink(link: Link): void
    },
  ) {
    this.scanner = new Scanner(options.video, text => this.onCode(fromBase45(text), 'letta'), text => log(`Lettore QR: ${text}`))
  }

  async start() {
    const { role, reply } = this.options
    log(`${role === 'host' ? 'Aggiungo un giocatore' : 'Entro'}, ${reply === 'qr' ? 'faccia a faccia' : 'QR e fischi'}`)
    if (!navigator.mediaDevices) return this.fail({ kind: 'other', title: 'Pagina non sicura', text: 'Va aperta in HTTPS, con un browser aggiornato.' })
    try {
      await (role === 'host' ? this.waitForGuest() : this.waitForHost())
    } catch (error) {
      this.fail({ kind: 'other', title: 'Collegamento non riuscito', text: String(error) })
    }
  }

  stop() {
    this.release()
    this.link?.close()
  }

  async flipCamera() {
    await this.openCamera(this.scanner.facing === 'user' ? 'environment' : 'user')
  }

  /** Riserva per chi ospita: legge il QR di risposta invece di aspettare i fischi. */
  async readReply() {
    if (await this.openCamera('environment')) this.step('Inquadra il QR dell’altro telefono')
  }

  sing() {
    if (!this.spoken) return
    this.speaker?.stop()
    this.speaker = new Speaker()
    this.speaker
      .play(this.spoken, (count, duration) => log(`Fischi ${count}, durano ${duration.toFixed(1).replace('.', ',')} s`))
      .catch(error => log(`Fischi non riusciti: ${error}`))
  }

  private async waitForGuest() {
    const byFace = this.options.reply === 'qr'
    // Prima fotocamera o microfono: solo dopo un permesso il browser rivela l'indirizzo locale del telefono.
    this.set({ waiting: byFace ? 'Attivo la fotocamera…' : 'Attivo il microfono…' })
    this.step(byFace ? 'Consenti l’uso della fotocamera' : 'Consenti l’uso del microfono')
    if (!(await (byFace ? this.openCamera('user') : this.openMicrophone())) || this.stopped) return
    this.startedAt = performance.now()
    this.set({ waiting: 'Preparo il codice…' })
    const link = await Link.host(this.linkEvents(), this.options.reply)
    if (this.stopped) return link.close()
    this.link = link
    this.set({ code: link.code })
    this.step(byFace ? 'Fai leggere questo QR all’altro telefono' : 'Fai inquadrare questo QR')
    if (byFace) this.hint(FACE, FACE_SLOW)
    else this.hint(LISTEN, LISTEN_SLOW)

    let accepted = false
    this.onCode = async (code, how) => {
      if (accepted || decode(code)?.kind !== 'answer') return
      accepted = true
      try {
        // Una risposta a un'offerta vecchia non conta: si continua ad aspettare.
        if (!(accepted = await link.accept(code))) return
      } catch (error) {
        return this.fail({ kind: 'other', title: 'Codice non valido', text: String(error) })
      }
      if (this.stopped || link.isOpen) return
      this.set({ code: null, waiting: 'Ricevuto! Mi collego…' })
      this.step(`Risposta ${how} dopo ${secondsSince(this.startedAt)}, mi collego…`)
      this.hint('', '')
      this.reachTimer = window.setTimeout(() => this.fail({ kind: 'network' }), REACH_MS)
    }
  }

  private async waitForHost() {
    const byFace = this.options.reply === 'qr'
    this.set({ waiting: 'Inquadra il QR di chi ospita' })
    this.step('Consenti l’uso della fotocamera')
    if (!(await this.openCamera(byFace ? 'user' : 'environment')) || this.stopped) return
    this.startedAt = performance.now()
    this.step('Cerco il QR di chi ospita')
    if (byFace) this.hint(FACE, FACE_SLOW)
    else this.hint(AIM, AIM_SLOW)

    let session = ''
    this.onCode = async code => {
      const offer = decode(code)
      if (offer?.kind !== 'offer' || offer.session === session) return
      session = offer.session
      try {
        const link = await Link.guest(offer, this.linkEvents())
        if (this.stopped || session !== offer.session) return link.close()
        this.link?.close()
        this.link = link
        beep(880)
        navigator.vibrate?.(120)
        // Decide il QR letto, non la scelta fatta qui: così non serve che i due telefoni siano d'accordo.
        this.spoken = offer.reply === 'whistle' ? shorten(link.code) : null
        this.set({ code: link.code, canRepeat: !!this.spoken })
        const read = `QR letto in ${secondsSince(this.startedAt)}.`
        if (this.spoken) {
          this.step(`${read} Rispondo fischiando…`)
          this.hint(SING, SING)
          this.sing()
        } else if (offer.reply === 'whistle') {
          this.step(`${read} Ora fai leggere questo`)
          this.hint('Questo browser non può rispondere fischiando: chi ospita tocchi “Leggi il suo QR”.')
        } else {
          this.step(`${read} Ora fai leggere questo`)
          this.hint(FACE, FACE_SLOW)
        }
      } catch (error) {
        this.fail({ kind: 'other', title: 'Codice non valido', text: String(error) })
      }
    }
  }

  private linkEvents() {
    return {
      open: () => {
        if (this.stopped) return
        const link = this.link!
        this.link = undefined // da qui il collegamento vive da solo
        log(`Collegati in ${secondsSince(this.startedAt)}`)
        this.release()
        unlockAudio() // finito l'ascolto, su iPhone il suono torna all'altoparlante
        this.options.onLink(link)
      },
      failed: () => this.fail({ kind: 'network' }),
    }
  }

  private async openCamera(facing: Facing) {
    try {
      this.set({ camera: facing })
      const size = await this.scanner.start(facing)
      log(`Fotocamera ${facing === 'user' ? 'frontale' : 'posteriore'} attiva, ${size}`)
      return true
    } catch (error) {
      this.captureFailed(error, 'Fotocamera')
      return false
    }
  }

  private async openMicrophone() {
    try {
      await this.listener.start(
        code => this.onCode(code, 'sentita'),
        level => this.options.onLevel(Math.min(1, level * 6)),
        understood => understood || log('Fischi sentiti ma non capiti, aspetto la ripetizione'),
      )
      log('Microfono attivo')
      this.set({ isListening: true })
      return true
    } catch (error) {
      this.captureFailed(error, 'Microfono')
      return false
    }
  }

  private captureFailed(error: unknown, what: 'Fotocamera' | 'Microfono') {
    const name = error instanceof DOMException ? error.name : ''
    if (name === 'AbortError') return // sostituita da un'altra richiesta
    if (name === 'NotAllowedError') return this.fail({ kind: 'denied', what })
    const text =
      name === 'NotFoundError' || name === 'OverconstrainedError' ? 'Non risulta su questo telefono.'
      : name === 'NotReadableError' ? 'È in uso in un’altra app. Chiudila e riprova.'
      : `Errore imprevisto: ${error}`
    this.fail({ kind: 'other', title: `${what} non disponibile`, text })
  }

  private fail(problem: Problem) {
    if (this.stopped) return
    log(`Errore: ${problem.kind === 'other' ? `${problem.title}. ${problem.text}` : problem.kind === 'denied' ? `${problem.what}, permesso negato` : 'i telefoni non si raggiungono'}`)
    this.set({ problem })
    this.stop()
  }

  /** Spegne fotocamera, microfono e suoni. Da qui in poi non cambia più niente. */
  private release() {
    this.stopped = true
    clearTimeout(this.hintTimer)
    clearTimeout(this.reachTimer)
    this.scanner.stop()
    this.listener.stop()
    this.speaker?.stop()
  }

  private set(change: Partial<PairingState>) {
    if (this.stopped) return
    this.state = { ...this.state, ...change }
    this.options.onState(this.state)
  }

  private step(step: string) {
    if (this.stopped) return
    log(step)
    this.set({ step })
  }

  private hint(now: string, later = now) {
    clearTimeout(this.hintTimer)
    this.set({ hint: now })
    this.hintTimer = window.setTimeout(() => this.set({ hint: later }), HINT_MS)
  }
}
