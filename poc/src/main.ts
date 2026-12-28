import QRCode from 'qrcode'
import { Link, type LinkEvents } from './link'
import { Scanner } from './scanner'
import * as permissions from './permissions'
import { decode, fromBase45, shorten, toBase45 } from './signal'
import { beep, Listener, Speaker, unlockAudio } from './sound'

const REACH_MS = 15_000
const TIP_MS = 12_000
const TIP_FACE = 'Mettete i telefoni uno davanti all’altro, a circa 25 cm, con gli schermi che si guardano.'
const TIP_FACE_SLOW = 'Non riesco a leggere. Alzate la luminosità, allontanate un po’ i telefoni ed evitate i riflessi.'
const TIP_HOST = 'L’altro telefono lo inquadra e risponde fischiando. Tenete i telefoni vicini.'
const TIP_HOST_SLOW = 'Non sento la risposta. Avvicinate i telefoni e alzate il volume, oppure leggi il suo QR.'
const TIP_GUEST = 'Inquadra il QR sullo schermo di chi ospita, a circa 20 cm.'
const TIP_GUEST_SLOW = 'Non riesco a leggere. Alzate la luminosità, allontana un po’ il telefono ed evita i riflessi.'
const TIP_ANSWER = 'Alza il volume e tieni il telefono vicino all’altro. Il QR serve solo se i fischi non arrivano.'

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const seconds = (since: number) => `${((performance.now() - since) / 1000).toFixed(1).replace('.', ',')} s`

type Role = 'host' | 'guest'
type Mode = 'face' | 'whistle'
let role: Role = 'host'
let mode: Mode = 'whistle'
let players = 0
/** Cambia a ogni tentativo: gli eventi di quelli precedenti vengono ignorati. */
let attempt = 0
let pending: Link | undefined
let accepted = false
let startedAt = 0
let tipTimer: number | undefined
let reachTimer: number | undefined
let listener: Listener | undefined
let speaker: Speaker | undefined
let onScan: (code: number[] | null) => void = () => {}
const scanner = new Scanner(el<HTMLVideoElement>('camera'), text => onScan(fromBase45(text)), text => log(`Lettore QR: ${text}`))

// --- Interfaccia ---

function show(...ids: string[]) {
  for (const id of ['home', 'permissions', 'pair', 'error', 'connected']) el(id).hidden = !ids.includes(id)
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

async function drawQR(code: number[] | null, wait = '') {
  const text = code && toBase45(code)
  el('qr').hidden = text === null
  el('qr-wait').hidden = text !== null
  el('qr-wait').textContent = wait
  if (text !== null) await QRCode.toCanvas(el<HTMLCanvasElement>('qr'), text, { margin: 3, scale: 12, errorCorrectionLevel: 'L' })
  el('qr').removeAttribute('style') // la dimensione la decide il CSS
}

function startTip(first: string, slow: string) {
  clearTimeout(tipTimer)
  el('tip').textContent = first
  tipTimer = window.setTimeout(() => (el('tip').textContent = slow), TIP_MS)
}

function notify(...notes: number[]) {
  navigator.vibrate?.(notes.flatMap(() => [120, 60]))
  beep(...notes)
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
  stopCamera()
  listener?.stop()
  speaker?.stop()
  listener = speaker = undefined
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

/** I telefoni si sono letti ma non si raggiungono: quasi sempre manca il permesso per la rete locale. */
function networkError() {
  endAttempt()
  log('Errore: rete, i telefoni non si raggiungono')
  void showPermissions(
    'I telefoni non si raggiungono',
    'Si sono scambiati i dati, ma il collegamento non parte. Di solito manca un permesso su uno dei due: controllate questa pagina su entrambi.',
    'Riprova',
    () => void begin(role),
  )
}

function captureError(error: unknown, what: 'Fotocamera' | 'Microfono') {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'AbortError') return
  if (name === 'NotAllowedError') {
    endAttempt()
    log(`Errore: ${what.toLowerCase()}, permesso negato`)
    void showPermissions(`${what}: permesso negato`, 'Senza questo permesso non posso collegare i telefoni.', 'Riprova', () => void begin(role))
    return
  }
  const text =
    name === 'NotFoundError' || name === 'OverconstrainedError' ? 'Non lo trovo su questo telefono.'
    : name === 'NotReadableError' ? 'Lo sta usando un’altra app. Chiudila e riprova.'
    : `Errore imprevisto: ${error}`
  showError(`${what} non disponibile`, text)
}

function stopCamera() {
  scanner.stop()
  el('camera').hidden = el('flip').hidden = true
}

async function openCamera(facing = scanner.facing) {
  try {
    el('camera').hidden = el('flip').hidden = false
    const size = await scanner.start(facing)
    el('flip').textContent = facing === 'user' ? 'Usa fotocamera posteriore' : 'Usa fotocamera frontale'
    log(`Fotocamera ${facing === 'user' ? 'frontale' : 'posteriore'} attiva, ${size}`)
    return true
  } catch (error) {
    captureError(error, 'Fotocamera')
    return false
  }
}

async function begin(newRole: Role) {
  endAttempt()
  const mine = attempt
  role = newRole
  mode = document.querySelector<HTMLInputElement>('[name=mode]:checked')!.value as Mode
  accepted = false
  log(mode === 'face' ? 'Modo: faccia a faccia' : 'Modo: QR e fischi')
  unlockAudio(role === 'host' && mode === 'whistle' ? 'listen' : 'play')
  void keepAwake()
  show('pair')
  for (const id of ['meter', 'repeat', 'read-qr']) el(id).hidden = true
  el('tip').textContent = ''
  if (!navigator.mediaDevices) return showError('Pagina non sicura', 'Va aperta in HTTPS, con un browser aggiornato.')
  try {
    await (role === 'host' ? waitForGuest(mine) : waitForHost(mine))
  } catch (error) {
    if (mine === attempt) showError('Collegamento non riuscito', String(error))
  }
}

async function openMicrophone(onCode: (code: number[]) => void) {
  const mine = attempt
  listener = new Listener()
  try {
    await listener.start(
      onCode,
      level => (el('level').style.transform = `scaleX(${Math.min(1, level * 6)})`),
      understood => understood || log('Fischi sentiti ma non capiti, aspetto la ripetizione'),
    )
    log('Microfono attivo')
    return true
  } catch (error) {
    if (mine === attempt) captureError(error, 'Microfono')
    return false
  }
}

async function waitForGuest(mine: number) {
  let answer: (code: number[] | null, how: string) => void = () => {}
  // Prima fotocamera o microfono: solo dopo un permesso il browser rivela l'indirizzo locale del telefono.
  void drawQR(null, mode === 'face' ? 'Attivo la fotocamera…' : 'Attivo il microfono…')
  step(mode === 'face' ? 'Consenti l’uso della fotocamera' : 'Consenti l’uso del microfono')
  const ready = await (mode === 'face' ? openCamera('user') : openMicrophone(code => answer(code, 'sentita')))
  if (!ready || mine !== attempt) return
  startedAt = performance.now()
  void drawQR(null, 'Preparo il codice…')
  const link = await Link.host(eventsFor(mine))
  if (mine !== attempt) return link.close()
  pending = link
  await drawQR(link.code)
  step(mode === 'face' ? 'Fai leggere questo QR all’altro telefono' : 'Fai inquadrare questo QR')
  if (mode === 'face') startTip(TIP_FACE, TIP_FACE_SLOW)
  else startTip(TIP_HOST, TIP_HOST_SLOW)
  el('meter').hidden = el('read-qr').hidden = mode === 'face'
  answer = async (code, how) => {
    if (accepted || decode(code)?.kind !== 'answer') return
    accepted = true
    try {
      if (!(await link.accept(code))) {
        accepted = false // risposta a un'offerta vecchia: continuo ad ascoltare
        return
      }
    } catch (error) {
      return showError('Codice non valido', String(error))
    }
    if (mine !== attempt) return
    clearTimeout(tipTimer)
    el('tip').textContent = ''
    step(`Risposta ${how} dopo ${seconds(startedAt)}, mi collego…`)
    void drawQR(null, 'Ricevuto! Mi collego…')
    if (!link.isOpen) reachTimer = window.setTimeout(networkError, REACH_MS)
  }
  onScan = code => answer(code, 'letta')
}

async function waitForHost(mine: number) {
  void drawQR(null, 'Inquadra il QR di chi ospita')
  step('Consenti l’uso della fotocamera')
  if (!(await openCamera(mode === 'face' ? 'user' : 'environment')) || mine !== attempt) return
  startedAt = performance.now()
  step('Cerco il QR di chi ospita')
  if (mode === 'face') startTip(TIP_FACE, TIP_FACE_SLOW)
  else startTip(TIP_GUEST, TIP_GUEST_SLOW)
  let session = ''
  onScan = async code => {
    const offer = decode(code)
    if (offer?.kind !== 'offer' || offer.session === session) return
    session = offer.session
    try {
      const link = await Link.guest(offer, eventsFor(mine))
      if (mine !== attempt || session !== offer.session) return link.close()
      pending?.close()
      pending = link
      notify(880)
      await drawQR(link.code)
      const spoken = mode === 'whistle' && shorten(link.code)
      if (spoken) {
        step(`QR letto in ${seconds(startedAt)}. Rispondo fischiando…`)
        startTip(TIP_ANSWER, TIP_ANSWER)
        el('repeat').hidden = false
        el('repeat').onclick = () => sing(spoken)
        sing(spoken)
      } else {
        step(`QR letto in ${seconds(startedAt)}. Ora fai leggere questo`)
        if (mode === 'face') startTip(TIP_FACE, TIP_FACE_SLOW)
        else el('tip').textContent = 'Questo browser non può rispondere fischiando: chi ospita tocchi “Leggi il suo QR”.'
      }
    } catch (error) {
      if (mine === attempt) showError('Codice non valido', String(error))
    }
  }
}

function sing(code: number[]) {
  speaker?.stop()
  speaker = new Speaker()
  speaker
    .play(code, (count, duration) => log(`Fischi ${count}, durano ${duration.toFixed(1).replace('.', ',')} s`))
    .catch(error => log(`Fischi non riusciti: ${error}`))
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
      unlockAudio() // finito l'ascolto, su iPhone il suono torna all'altoparlante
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

// --- Permessi ---

const SEEN = 'permessi-visti'
const STATES: Record<permissions.State, string> = {
  granted: 'Consentito',
  denied: 'Negato',
  prompt: 'Da chiedere',
  unknown: 'Non leggibile da qui',
}

/** La prima volta mostra i permessi, sui telefoni dove quello per la rete locale va dato a parte. */
async function prepare(newRole: Role) {
  const local = permissions.rows().some(row => row.need === 'local' && !row.automatic)
  const state = local ? await permissions.stateOf('local') : 'granted'
  if (!local || (localStorage.getItem(SEEN) && state !== 'denied')) return begin(newRole)
  await showPermissions(
    'Prima di iniziare',
    'Questo telefono chiede un permesso anche per la rete locale. Basta farlo una volta.',
    'Continua',
    () => {
      localStorage.setItem(SEEN, '1')
      void begin(newRole)
    },
  )
}

async function showPermissions(title: string, text: string, action: string, proceed: () => void) {
  el('permissions-title').textContent = title
  el('permissions-text').textContent = text
  el('proceed').textContent = action
  el('proceed').onclick = proceed
  el('needs').replaceChildren()
  show('permissions')
  scrollTo(0, 0)
  for (const row of permissions.rows()) {
    const item = (el<HTMLTemplateElement>('need-row').content.cloneNode(true) as DocumentFragment).querySelector('li')!
    const part = (selector: string) => item.querySelector<HTMLElement>(selector)!
    const button = item.querySelector<HTMLButtonElement>('.ask')!
    part('.title').textContent = row.title
    part('.why').textContent = row.why
    part('.path').textContent = row.automatic ? row.path : `Se è negato o la richiesta non compare: ${row.path}`
    button.hidden = !!row.automatic
    const refresh = async () => {
      if (row.automatic) {
        part('.badge').textContent = 'Non va chiesto'
        part('.badge').className = 'badge granted'
        return 'granted'
      }
      const state = await permissions.stateOf(row.need)
      // Per la rete locale il browser conosce solo la propria scelta, non quella di Android o iOS.
      const partial = row.need === 'local' && state === 'granted'
      part('.badge').textContent = partial ? `Consentito in ${permissions.browser}` : STATES[state]
      part('.badge').className = `badge ${partial ? '' : state}`
      return state
    }
    button.onclick = async () => {
      button.disabled = true
      try {
        await permissions.request(row.need)
      } catch (error) {
        log(`Richiesta ${row.title}: ${error}`)
      }
      log(`Permesso ${row.title}: ${STATES[await refresh()]}`)
      button.disabled = false
    }
    el('needs').append(item)
    await refresh()
  }
}

// --- Pulsanti ---

el('add').onclick = el('more').onclick = () => void prepare('host')
el('join').onclick = el('again').onclick = () => void prepare('guest')
el('open-permissions').onclick = () =>
  void showPermissions('Permessi del telefono', 'Servono per collegare i telefoni tra loro.', 'Fatto', () => show('home'))
el('permissions-home').onclick = () => show(el('links').childElementCount ? 'connected' : 'home')
el('retry').onclick = () => void begin(role)
el('cancel').onclick = () => {
  endAttempt()
  log('Annullato')
  show(el('links').childElementCount ? 'connected' : 'home')
}
el('flip').onclick = () => void openCamera(scanner.facing === 'user' ? 'environment' : 'user')
el('read-qr').onclick = async () => {
  el('read-qr').hidden = true
  if (await openCamera('environment')) step('Inquadra il QR dell’altro telefono')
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
void permissions.androidVersion().then(version =>
  log(`${permissions.os} ${version ?? ''}, ${permissions.browser}`),
)
document.addEventListener('visibilitychange', () => {
  log(document.visibilityState === 'visible' ? 'Pagina di nuovo visibile' : 'Pagina in secondo piano')
  if (wakeLock) void keepAwake()
})
