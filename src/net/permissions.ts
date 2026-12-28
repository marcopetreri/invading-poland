// Permessi necessari, come si chiamano su ogni telefono e come farne comparire la richiesta.
import { probeAnswer } from './signal'

export type Need = 'camera' | 'microphone' | 'local'
export type State = 'granted' | 'denied' | 'prompt' | 'unknown'

type OS = 'android' | 'ios' | 'other'
const ua = navigator.userAgent
export const os: OS =
  /Android/.test(ua) ? 'android'
  : /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ios'
  : 'other'
export const browser =
  /CriOS/.test(ua) ? 'Chrome'
  : /FxiOS|Firefox/.test(ua) ? 'Firefox'
  : /EdgiOS|EdgA/.test(ua) ? 'Edge'
  : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
  : /Chrome/.test(ua) ? 'Chrome'
  : os === 'ios' ? 'Safari'
  : 'il browser'

/** Chrome nasconde la versione di Android nello user agent, ma la dà su richiesta. */
export async function androidVersion(): Promise<number | null> {
  if (os !== 'android') return null
  type Hints = { getHighEntropyValues?(names: string[]): Promise<{ platformVersion?: string }> }
  const hints = (navigator as { userAgentData?: Hints }).userAgentData
  const version = await hints?.getHighEntropyValues?.(['platformVersion']).catch(() => undefined)
  return parseInt(version?.platformVersion ?? '') || null
}

export async function stateOf(need: Need): Promise<State> {
  const name = need === 'local' ? 'local-network' : need
  try {
    return (await navigator.permissions.query({ name: name as PermissionName })).state
  } catch {
    return 'unknown'
  }
}

export interface Row {
  need: Need
  title: string
  why: string
  /** Dove si riattiva, se la richiesta non compare o è stata negata. */
  path: string
  /** Il telefono non lo richiede alle pagine web: non c'è niente da chiedere. */
  automatic?: boolean
}

export function rows(): Row[] {
  const inSettings = (name: string) =>
    os === 'android' ? `Impostazioni → App → ${browser} → Autorizzazioni → ${name}`
    : os === 'ios' ? `Impostazioni → App → ${browser} → ${name}`
    : 'Icona a sinistra dell’indirizzo → Impostazioni sito'
  const list: Row[] = [
    { need: 'camera', title: 'Fotocamera', why: 'Per leggere il QR.', path: inSettings('Fotocamera') },
    { need: 'microphone', title: 'Microfono', why: 'Solo per chi ospita, se usate i fischi: ascolta la risposta.', path: inSettings('Microfono') },
  ]
  const why = 'Per raggiungere l’altro telefono. Senza, il collegamento fallisce.'
  if (os === 'android')
    list.push({
      need: 'local',
      title: 'Dispositivi nelle vicinanze',
      why: `${why} Serve da Android 17. Prima può chiederlo ${browser}, poi Android: consenti entrambi.`,
      path: inSettings('Dispositivi nelle vicinanze'),
    })
  // Apple, TN3179: il traffico di Safari e delle pagine web negli altri browser non richiede questo permesso.
  if (os === 'ios')
    list.push({
      need: 'local',
      title: 'Rete locale (dispositivi vicini)',
      why: 'Per raggiungere l’altro telefono. Su iPhone le pagine web possono già farlo, quindi iOS non mostra nessuna richiesta.',
      path: `Se il collegamento fallisce: Impostazioni → Privacy e sicurezza → Rete locale. Se ${browser} è nell’elenco, attivalo.`,
      automatic: true,
    })
  return list
}

async function capture(constraints: MediaStreamConstraints) {
  const stream = await navigator.mediaDevices.getUserMedia(constraints)
  stream.getTracks().forEach(t => t.stop())
}

/** Fa comparire la richiesta del browser o del telefono, se è ancora possibile. */
export async function request(need: Need): Promise<void> {
  if (need === 'camera') return capture({ video: true })
  if (need === 'microphone') return capture({ audio: true })
  await contactRouter()
}

/**
 * Non esiste un modo per chiedere direttamente la rete locale: la richiesta compare quando si prova a usarla.
 * In Chrome serve che all'indirizzo risponda qualcosa, quindi si contatta il router. La risposta non viene letta.
 */
async function contactRouter() {
  const own = await ownAddress()
  const nets = own ? [own.replace(/\d+$/, '')] : ['192.168.1.', '192.168.0.']
  const routers = nets.flatMap(net => [`${net}1`, `${net}254`])
  const stop = new AbortController()
  const fetches = routers.map(ip =>
    fetch(`http://${ip}/`, { mode: 'no-cors', cache: 'no-store', signal: stop.signal, targetAddressSpace: 'local' } as RequestInit).catch(() => {}),
  )
  await Promise.all([...routers.map(knock), waitForChoice(Promise.all(fetches))])
  stop.abort()
}

/** Aspetta la scelta dell'utente, ma non all'infinito se la richiesta non compare. */
async function waitForChoice(done: Promise<unknown>) {
  let finished = false
  void done.then(() => (finished = true))
  for (let i = 0; i < 60 && !finished; i++) {
    await new Promise(resolve => setTimeout(resolve, 500))
    const state = await stateOf('local')
    if (state === 'granted' || state === 'denied') return
  }
}

/** L'indirizzo sul Wi-Fi è visibile solo mentre la pagina usa fotocamera o microfono. */
async function ownAddress(): Promise<string | null> {
  const stream = await navigator.mediaDevices.getUserMedia({ video: true })
  const pc = new RTCPeerConnection({ iceServers: [] })
  try {
    pc.createDataChannel('')
    await pc.setLocalDescription()
    for (let i = 0; i < 20 && pc.iceGatheringState !== 'complete'; i++) await new Promise(r => setTimeout(r, 100))
    const found = pc.localDescription!.sdp.match(/ ((?:192\.168|10\.\d+|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+) \d+ typ host/)
    return found?.[1] ?? null
  } finally {
    pc.close()
    stream.getTracks().forEach(t => t.stop())
  }
}

/** Manda qualche pacchetto WebRTC, lo stesso traffico che userà il gioco. */
async function knock(ip: string) {
  const pc = new RTCPeerConnection({ iceServers: [] })
  try {
    pc.createDataChannel('')
    await pc.setLocalDescription()
    await pc.setRemoteDescription(probeAnswer(ip))
    await new Promise(resolve => setTimeout(resolve, 2000))
  } finally {
    pc.close()
  }
}
