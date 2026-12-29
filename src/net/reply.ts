// La risposta di chi entra, ridotta a quello che sta in un suono di 2 secondi.
//
// Di solito bastano 20 byte: l'impronta del telefono. Nome e password del collegamento li ricavano tutti e due
// dal QR e dall'impronta. Se il browser non permette di sceglierli, un secondo suono porta quelli veri.

import { buildSdp } from './signal'
import type { Expected } from './sounds/listen'

const PRINT_BYTES = 20
const CREDENTIAL_BYTES = 21
const IDENTITY_MS = 4000

export interface Credentials {
  ufrag: string
  pwd: string
}
/** Il certificato di questo telefono e la sua impronta SHA-1. */
export interface Identity {
  certificate: RTCCertificate
  print: number[]
}
/** I suoni da fare uno dopo l'altro. */
export type Spoken = { code: number[]; seed: number }[]

const toText = (bytes: number[]) => btoa(String.fromCharCode(...bytes))
const split = (text: string): Credentials => ({ ufrag: text.slice(0, 4), pwd: text.slice(4) })

export function credentialsOf(sdp: string): Credentials {
  return { ufrag: sdp.match(/^a=ice-ufrag:(\S+)/m)?.[1] ?? '', pwd: sdp.match(/^a=ice-pwd:(\S+)/m)?.[1] ?? '' }
}

export const withCredentials = (sdp: string, { ufrag, pwd }: Credentials) =>
  sdp.replace(/^a=ice-ufrag:\S+/gm, `a=ice-ufrag:${ufrag}`).replace(/^a=ice-pwd:\S+/gm, `a=ice-pwd:${pwd}`)

/** Dipendono anche dall'impronta: due persone che inquadrano lo stesso QR non si confondono. */
export async function agreedCredentials(offerSdp: string, print: number[]): Promise<Credentials> {
  const { ufrag, pwd } = credentialsOf(offerSdp)
  const secret = new TextEncoder().encode(`${ufrag}:${pwd}:${print.join()}`)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', secret))
  return split(toText([...hash.slice(0, CREDENTIAL_BYTES)]))
}

const seedOf = (session: string, part: number) => parseInt(session, 16) * 4 + part

/** Cosa può sentire chi ospita: l'impronta da sola, oppure l'impronta e poi le credenziali. */
export const expected = (session: string): Expected[] => [
  { size: PRINT_BYTES, seed: seedOf(session, 0) },
  { size: PRINT_BYTES, seed: seedOf(session, 1) },
  { size: CREDENTIAL_BYTES, seed: seedOf(session, 2) },
]

/** Restituisce null se le credenziali di questo browser sono troppo lunghe per un suono. */
export function speak(session: string, print: number[], own?: Credentials): Spoken | null {
  if (!own) return [{ code: print, seed: seedOf(session, 0) }]
  if (!/^[A-Za-z0-9+/]{4}$/.test(own.ufrag) || !/^[A-Za-z0-9+/]{24}$/.test(own.pwd)) return null
  const secret = [...atob(own.ufrag + own.pwd)].map(c => c.charCodeAt(0))
  return [
    { code: print, seed: seedOf(session, 1) },
    { code: secret, seed: seedOf(session, 2) },
  ]
}

/** Mette insieme quello che si sente. Restituisce la risposta appena è completa. */
export class Collector {
  private print?: number[]
  private credentials?: Credentials

  add(code: number[], which: number): { print: number[]; credentials?: Credentials } | null {
    if (which === 0) return { print: code }
    if (which === 1) this.print = code
    else this.credentials = split(toText(code))
    return this.print && this.credentials ? { print: this.print, credentials: this.credentials } : null
  }
}

export const answerOf = (fingerprint: number[], credentials: Credentials): RTCSessionDescriptionInit => ({
  type: 'answer',
  sdp: buildSdp({ setup: 'passive', fingerprint, ...credentials }),
})

let own: Promise<Identity | null> | undefined
/** Vale finché la pagina è aperta. È null se il browser non lascia leggere il proprio certificato: la volta dopo si riprova. */
export const ownIdentity = () =>
  (own ??= readIdentity()
    .catch(() => null)
    .then(identity => {
      if (!identity) own = undefined
      return identity
    }))

/** Il browser dà solo l'impronta lunga: quella corta si calcola dal certificato, che si legge collegandosi a sé stessi. */
async function readIdentity(): Promise<Identity | null> {
  const certificate = await RTCPeerConnection.generateCertificate({ name: 'ECDSA', namedCurve: 'P-256' } as EcKeyGenParams)
  const near = new RTCPeerConnection({ certificates: [certificate] })
  const far = new RTCPeerConnection()
  try {
    // Quelli arrivati troppo presto sono già nella descrizione.
    near.onicecandidate = e => e.candidate && far.addIceCandidate(e.candidate).catch(() => {})
    far.onicecandidate = e => e.candidate && near.addIceCandidate(e.candidate).catch(() => {})
    near.createDataChannel('')
    await near.setLocalDescription()
    await far.setRemoteDescription(near.localDescription!)
    await far.setLocalDescription()
    await near.setRemoteDescription(far.localDescription!)
    for (const end = performance.now() + IDENTITY_MS; performance.now() < end; ) {
      const [raw] = far.sctp?.transport.getRemoteCertificates?.() ?? []
      if (raw) return { certificate, print: [...new Uint8Array(await crypto.subtle.digest('SHA-1', raw))] }
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    return null
  } finally {
    near.close()
    far.close()
  }
}
