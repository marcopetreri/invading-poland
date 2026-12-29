// Chi entra: inquadra il QR di chi ospita, poi risponde con il suono o, se glielo chiede il QR, con un altro QR.

import { Link } from './link'
import { log } from './log'
import { captureProblem, describeProblem, type Problem } from './problem'
import { ownIdentity, type Spoken } from './reply'
import { Scanner } from './scanner'
import { decode, fromBase45, type Signal } from './signal'
import { Player } from './sound'
import { render, type SoundName } from './sounds/sounds'

export const TRIES = 3
/** A caso una delle due: se due persone suonano insieme, al giro dopo di solito non si sovrappongono più. */
const PAUSES_MS = [1500, 3000]
const BETWEEN_PARTS_MS = 250
/** Dopo l'ultimo suono, il tempo che serve per collegarsi. */
const LAST_CHANCE_MS = 2500
const RENEW_MS = 1000

export type ArrivalState =
  | { step: 'aim' }
  | { step: 'sound'; tries: number; isPlaying: boolean }
  /** Tre suoni senza risposta. */
  | { step: 'unheard'; isReached: boolean }
  /** "Due QR": questo lo inquadra chi ospita. */
  | { step: 'show'; code: number[] }
  /** Questo browser non può rispondere con il suono. */
  | { step: 'silent' }
  | { step: 'problem'; problem: Problem }

/** Com'è andata, per la pagina di prova. */
export interface Trip {
  how: SoundName | 'scan'
  sounds: number
  isLong: boolean
  seconds: number
}

interface Options {
  video: HTMLVideoElement
  /** Prova la versione lunga anche se non serve. */
  isLong?: boolean
  onState(state: ArrivalState): void
  onLink(link: Link, trip: Trip): void
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export class Arrival {
  private isStopped = false
  private readonly scanner: Scanner
  private player?: Player
  private link?: Link
  private offer?: Signal
  private run = 0
  private trip: Trip = { how: 'scan', sounds: 0, isLong: false, seconds: 0 }
  private startedAt = 0

  constructor(private readonly options: Options) {
    this.scanner = new Scanner(options.video, text => void this.read(text), text => log(`Lettore QR: ${text}`))
  }

  /** Accende la fotocamera e cerca il QR. Serve anche per ricominciare con un QR nuovo. */
  async aim() {
    this.run++
    this.drop()
    this.offer = undefined
    this.set({ step: 'aim' })
    void ownIdentity() // si prepara mentre si inquadra
    try {
      log(`Fotocamera attiva, ${await this.scanner.start('environment')}`)
    } catch (error) {
      const problem = captureProblem(error, 'Fotocamera')
      if (problem) this.fail(problem)
    }
  }

  /** Altri tre suoni per lo stesso QR. */
  async retry() {
    if (this.offer) await this.answer(this.offer)
  }

  stop() {
    this.isStopped = true
    this.run++
    this.scanner.stop()
    this.player?.stop()
    this.drop()
  }

  private async read(text: string) {
    const offer = decode(fromBase45(text))
    if (offer?.kind !== 'offer' || this.offer || this.isStopped) return
    this.offer = offer
    log(`QR letto: rispondo con ${offer.reply === 'scan' ? 'un QR' : `il suono ${offer.reply}`}`)
    navigator.vibrate?.(80)
    this.trip.sounds = 0
    this.startedAt = performance.now()
    await this.answer(offer)
  }

  private async answer(offer: Signal) {
    const run = ++this.run
    try {
      if (offer.reply === 'scan') return await this.show(offer, run)
      if (offer.reply === 'qr' || offer.reply === 'whistle')
        return this.fail({ kind: 'other', title: 'QR di un’altra versione', text: 'L’altro telefono deve aprire questa stessa pagina.' })
      await this.sing(offer, offer.reply, run)
    } catch (error) {
      if (run === this.run) this.fail({ kind: 'other', title: 'Collegamento non riuscito', text: String(error) })
    }
  }

  private async show(offer: Signal, run: number) {
    const link = await this.connect(offer, run)
    this.scanner.stop()
    if (!link) return
    this.trip = { ...this.trip, how: 'scan', isLong: false }
    this.set({ step: 'show', code: link.code })
  }

  private async sing(offer: Signal, sound: SoundName, run: number) {
    const link = await this.connect(offer, run)
    // Il collegamento si prepara prima di spegnere la fotocamera, che dà accesso alla rete locale.
    this.scanner.stop()
    if (!link) return
    if (!link.spoken) return this.set({ step: 'silent' })
    this.trip = { ...this.trip, how: sound, isLong: link.spoken.length > 1 }
    for (let tries = 1; tries <= TRIES; tries++) {
      this.trip.sounds++
      this.set({ step: 'sound', tries, isPlaying: true })
      log(`Suono ${sound}, volta ${this.trip.sounds}`)
      await this.play(sound, this.link?.spoken ?? link.spoken, run)
      if (run !== this.run) return
      this.set({ step: 'sound', tries, isPlaying: false })
      await wait(tries === TRIES ? LAST_CHANCE_MS : PAUSES_MS[Math.floor(Math.random() * PAUSES_MS.length)])
      if (run !== this.run) return
    }
    const isReached = !!this.link?.isReached
    log(`Nessuna risposta. L’altro telefono ${isReached ? 'si raggiunge' : 'non si raggiunge ancora'}`)
    this.set({ step: 'unheard', isReached })
  }

  private async play(sound: SoundName, spoken: Spoken, run: number) {
    for (const [i, { code, seed }] of spoken.entries()) {
      if (i) await wait(BETWEEN_PARTS_MS)
      if (run !== this.run) return
      this.player = new Player()
      await this.player.play(rate => render(sound, code, seed, rate))
    }
  }

  private async connect(offer: Signal, run: number): Promise<Link | null> {
    this.drop()
    const identity = offer.reply === 'scan' ? undefined : await ownIdentity()
    if (identity === null) log('Questo browser non lascia leggere il proprio certificato')
    // Senza certificato non c'è un suono: il collegamento serve solo a non lasciare la schermata vuota.
    const link: Link = await Link.guest(offer, {
      open: () => this.arrive(link),
      failed: () => void this.renew(link, offer, run),
    }, identity ?? undefined, this.options.isLong)
    if (run !== this.run) {
      link.close()
      return null
    }
    return (this.link = link)
  }

  /** Il browser rinuncia dopo un po', ma chi ospita può ancora capire: si riprova con gli stessi dati. */
  private async renew(link: Link, offer: Signal, run: number) {
    if (run !== this.run || link !== this.link) return
    log('Il collegamento è scaduto prima della risposta: lo rifaccio')
    await wait(RENEW_MS)
    if (run !== this.run) return
    try {
      const next = await this.connect(offer, run)
      if (next && offer.reply === 'scan') this.set({ step: 'show', code: next.code })
    } catch (error) {
      log(`Non riesco a rifarlo: ${error}`)
    }
  }

  private arrive(link: Link) {
    if (this.isStopped || link !== this.link) return
    this.link = undefined // da qui il collegamento vive da solo
    this.run++
    this.trip.seconds = (performance.now() - this.startedAt) / 1000
    log(`Collegati in ${this.trip.seconds.toFixed(1).replace('.', ',')} s`)
    this.options.onLink(link, this.trip)
  }

  private drop() {
    this.link?.close()
    this.link = undefined
  }

  private fail(problem: Problem) {
    log(`Errore: ${describeProblem(problem)}`)
    this.scanner.stop()
    this.set({ step: 'problem', problem })
  }

  private set(state: ArrivalState) {
    if (!this.isStopped) this.options.onState(state)
  }
}
