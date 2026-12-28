import QRCode from 'qrcode'
import { Link, type LinkEvents } from './link'
import { Scanner } from './scanner'
import { decode } from './signal'

const REACH_MS = 15_000
const TIP_MS = 12_000
const TIP_FIRST = 'Mettete i telefoni uno davanti all’altro, a circa 25 cm, con gli schermi che si guardano.'
const TIP_SLOW =
  'Non riesco a leggere. Alza la luminosità, allontana un po’ i telefoni oppure passa alla fotocamera posteriore.'

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const seconds = (since: number) => `${((performance.now() - since) / 1000).toFixed(1).replace('.', ',')} s`

type Role = 'host' | 'guest'
let role: Role = 'host'
let players = 0
/** Cambia a ogni tentativo: gli eventi di quelli precedenti vengono ignorati. */
let attempt = 0
let pending: Link | undefined
let accepted = false
let startedAt = 0
let tipTimer: number | undefined
let reachTimer: number | undefined
let onScan: (text: string) => void = () => {}
const scanner = new Scanner(el<HTMLVideoElement>('camera'), text => onScan(text))

// --- Interfaccia ---

function show(...ids: string[]) {
  for (const id of ['home', 'pair', 'error', 'connected']) el(id).hidden = !ids.includes(id)
}

const logLines: string[] = []
const openedAt = performance.now()
function log(text: string) {
  const line = `${seconds(openedAt)} · ${text}`
  logLines.push(line)
  const item = document.createElement('li')
  item.textContent = line
  el('log').append(item)
}

function step(text: string) {
  el('step').textContent = text
  log(text)
}

async function drawQR(text: string | null, wait = '') {
  el('qr').hidden = text === null
  el('qr-wait').hidden = text !== null
  el('qr-wait').textContent = wait
  if (text !== null) await QRCode.toCanvas(el<HTMLCanvasElement>('qr'), text, { margin: 3, scale: 12, errorCorrectionLevel: 'L' })
  el('qr').removeAttribute('style') // la dimensione la decide il CSS
}

function startTip() {
  clearTimeout(tipTimer)
  el('tip').textContent = TIP_FIRST
  tipTimer = window.setTimeout(() => (el('tip').textContent = TIP_SLOW), TIP_MS)
}

let audio: AudioContext | undefined
/** Va chiamata da un tocco: i telefoni bloccano i suoni non avviati dall'utente. */
function unlockAudio() {
  audio ??= new AudioContext()
  void audio.resume()
}

function notify(...notes: number[]) {
  navigator.vibrate?.(notes.flatMap(() => [120, 60]))
  if (audio?.state !== 'running') return
  notes.forEach((frequency, i) => {
    const at = audio!.currentTime + i * 0.14
    const tone = audio!.createOscillator()
    const volume = audio!.createGain()
    tone.frequency.value = frequency
    volume.gain.setValueAtTime(0.3, at)
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.13)
    tone.connect(volume).connect(audio!.destination)
    tone.start(at)
    tone.stop(at + 0.14)
  })
}

let flashTimer: number | undefined
function flash(text: string) {
  el('flash').textContent = text
  el('flash').hidden = false
  clearTimeout(flashTimer)
  flashTimer = window.setTimeout(() => (el('flash').hidden = true), 900)
}

let wakeLock: WakeLockSentinel | undefined
async function keepAwake() {
  if (document.visibilityState !== 'visible' || (wakeLock && !wakeLock.released)) return
  try {
    wakeLock = await navigator.wakeLock?.request('screen')
  } catch {
    log('Il telefono non permette di tenere acceso lo schermo')
  }
}

// --- Collegamento ---

function endAttempt() {
  attempt++
  clearTimeout(tipTimer)
  clearTimeout(reachTimer)
  onScan = () => {}
  scanner.stop()
  pending?.close()
  pending = undefined
}

function showError(title: string, text: string) {
  endAttempt()
  log(`Errore: ${title}. ${text}`)
  el('error-title').textContent = title
  el('error-text').textContent = text
  show('error', ...(el('links').childElementCount ? ['connected'] : []))
}

const networkError = () =>
  showError(
    'Rete: i telefoni non si raggiungono',
    'I QR sono stati letti, ma il collegamento non parte. Controllate di essere sullo stesso Wi-Fi, che non sia una rete per ospiti e che non ci siano VPN attive.',
  )

function cameraError(error: unknown) {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'AbortError') return
  const text =
    name === 'NotAllowedError' ? 'Il permesso è stato negato. Consentilo nelle impostazioni del browser per questo sito.'
    : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'Non trovo questa fotocamera sul telefono.'
    : name === 'NotReadableError' ? 'Un’altra app la sta usando. Chiudila e riprova.'
    : `Errore imprevisto: ${error}`
  showError('Fotocamera non disponibile', text)
}

async function openCamera(facing = scanner.facing) {
  if (!navigator.mediaDevices) {
    showError('Fotocamera non disponibile', 'La pagina va aperta in HTTPS, con un browser aggiornato.')
    return false
  }
  try {
    const size = await scanner.start(facing)
    log(`Fotocamera ${facing === 'user' ? 'frontale' : 'posteriore'} attiva, ${size}`)
    return true
  } catch (error) {
    cameraError(error)
    return false
  }
}

async function begin(newRole: Role) {
  endAttempt()
  const mine = attempt
  role = newRole
  accepted = false
  unlockAudio()
  void keepAwake()
  show('pair')
  void drawQR(null, 'Attivo la fotocamera…')
  el('tip').textContent = ''
  step('Consenti l’uso della fotocamera')
  // La fotocamera va accesa prima: solo dopo il permesso il browser rivela l'indirizzo locale del telefono.
  if (!(await openCamera()) || mine !== attempt) return
  startedAt = performance.now()
  startTip()
  try {
    await (role === 'host' ? waitForGuest(mine) : waitForHost(mine))
  } catch (error) {
    if (mine === attempt) showError('Collegamento non riuscito', String(error))
  }
}

async function waitForGuest(mine: number) {
  void drawQR(null, 'Preparo il codice…')
  const link = await Link.host(eventsFor(mine))
  if (mine !== attempt) return link.close()
  pending = link
  await drawQR(link.code)
  step('Fai leggere questo QR all’altro telefono')
  onScan = async text => {
    if (accepted || decode(text)?.kind !== 'answer') return
    accepted = true
    try {
      if (!(await link.accept(text))) {
        accepted = false // risposta a un'offerta vecchia: continuo a leggere
        return
      }
    } catch (error) {
      return showError('Codice non valido', String(error))
    }
    if (mine !== attempt) return
    clearTimeout(tipTimer)
    step(`Risposta letta in ${seconds(startedAt)}, mi collego…`)
    void drawQR(null, 'Letto! Mi collego…')
    if (!link.isOpen) reachTimer = window.setTimeout(networkError, REACH_MS)
  }
}

async function waitForHost(mine: number) {
  void drawQR(null, 'Inquadra il QR di chi ospita')
  step('Cerco il QR di chi ospita')
  let session = ''
  onScan = async text => {
    const offer = decode(text)
    if (offer?.kind !== 'offer' || offer.session === session) return
    session = offer.session
    try {
      const link = await Link.guest(offer, eventsFor(mine))
      if (mine !== attempt || session !== offer.session) return link.close()
      pending?.close()
      pending = link
      await drawQR(link.code)
      step(`QR letto in ${seconds(startedAt)}. Ora fai leggere questo`)
      startTip()
    } catch (error) {
      if (mine === attempt) showError('Codice non valido', String(error))
    }
  }
}

function eventsFor(mine: number): LinkEvents {
  let card: Card | undefined
  return {
    log: text => {
      if (card || mine === attempt) log(text)
    },
    open() {
      const link = pending!
      pending = undefined // da qui il collegamento vive da solo
      const name = role === 'host' ? `Giocatore ${++players + 1}` : 'Chi ospita'
      endAttempt()
      card = addCard(name, link)
      log(`${name}: collegato in ${seconds(startedAt)}`)
      show('connected')
      el('more').hidden = role !== 'host'
      el('again').hidden = true
      notify(660, 880)
      flash('Collegati!')
    },
    beat: ms => card?.beat(ms),
    ping() {
      if (!card) return
      log(`${card.name}: ping ricevuto`)
      notify(880, 880)
      flash(`Ping da: ${card.name}`)
    },
    silent: isSilent => card?.silent(isSilent),
    failed() {
      if (card) {
        card.lost()
        if (role === 'guest') el('again').hidden = false
      } else if (mine === attempt) networkError()
    },
  }
}

type Card = ReturnType<typeof addCard>
function addCard(name: string, link: Link) {
  if (role === 'guest') el('links').replaceChildren()
  const item = (el<HTMLTemplateElement>('link-card').content.cloneNode(true) as DocumentFragment).querySelector('li')!
  const part = (selector: string) => item.querySelector<HTMLElement>(selector)!
  const button = item.querySelector<HTMLButtonElement>('.ping')!
  const state = (text: string, isLost: boolean) => {
    part('.state').textContent = text
    item.classList.toggle('lost', isLost)
  }
  part('.name').textContent = name
  state('Collegato', false)
  button.onclick = () => {
    unlockAudio()
    link.ping()
    log(`${name}: ping inviato`)
  }
  el('links').append(item)
  return {
    name,
    beat(ms: number) {
      part('.ms').textContent = `Risponde in ${Math.max(1, Math.round(ms))} ms`
      part('.heart').animate([{ transform: 'scale(1)' }, { transform: 'scale(0.75)' }, { transform: 'scale(1)' }], 350)
    },
    silent(isSilent: boolean) {
      state(isSilent ? 'Non risponde…' : 'Collegato', isSilent)
      if (isSilent) part('.ms').textContent = 'Ultima risposta più di 4 secondi fa'
      log(`${name}: ${isSilent ? 'non risponde' : 'risponde di nuovo'}`)
    },
    lost() {
      state('Collegamento perso', true)
      part('.ms').textContent = ''
      button.disabled = true
      log(`${name}: collegamento perso`)
      notify(220)
    },
  }
}

// --- Pulsanti ---

el('add').onclick = el('more').onclick = () => void begin('host')
el('join').onclick = el('again').onclick = () => void begin('guest')
el('retry').onclick = () => void begin(role)
el('cancel').onclick = () => {
  endAttempt()
  log('Annullato')
  show(el('links').childElementCount ? 'connected' : 'home')
}
el('flip').onclick = async () => {
  const facing = scanner.facing === 'user' ? 'environment' : 'user'
  el('flip').textContent = facing === 'user' ? 'Usa fotocamera posteriore' : 'Usa fotocamera frontale'
  if (await openCamera(facing)) startTip()
}
el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText([navigator.userAgent, ...logLines].join('\n'))
    el('copy').textContent = 'Copiati'
  } catch {
    el('copy').textContent = 'Copia non riuscita: seleziona il testo qui sotto'
  }
  setTimeout(() => (el('copy').textContent = 'Copia i dettagli'), 2000)
}
document.addEventListener('visibilitychange', () => {
  log(document.visibilityState === 'visible' ? 'Pagina di nuovo visibile' : 'Pagina in secondo piano')
  if (wakeLock) void keepAwake()
})
