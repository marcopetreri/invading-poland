// Riduce i dati di connessione WebRTC al minimo che sta in un QR piccolo o in un suono breve, e li ricostruisce.
// Qui i valori generati dal browser (credenziali ICE, impronta DTLS) non cambiano: lo fa solo la risposta corta, in `reply.ts`.

import { SOUND_NAMES, type SoundName } from './sounds/sounds.ts'

export type Kind = 'offer' | 'answer'
/**
 * Come chi ospita vuole ricevere la risposta: con uno dei quattro suoni, o inquadrando il QR di chi entra ('scan').
 * 'qr' e 'whistle' sono quelli della v1: faccia a faccia e fischi.
 */
export type Reply = 'qr' | 'whistle' | 'scan' | SoundName

export interface Signal {
  kind: Kind
  /** Identifica l'offerta: la risposta lo ripete, così l'host scarta quelle vecchie. */
  session: string
  reply: Reply
  description: RTCSessionDescriptionInit
  addresses: AddressKind[]
}

type AddressKind = 'ipv4' | 'ipv6' | 'mdns'
interface Address {
  kind: AddressKind
  bytes: number[]
  port: number
}

const VERSION = 3
/** Nel primo byte, dopo la versione. */
const HEADERS: { kind: Kind; reply: Reply }[] = [
  { kind: 'offer', reply: 'qr' },
  { kind: 'offer', reply: 'whistle' },
  { kind: 'answer', reply: 'qr' },
  { kind: 'offer', reply: 'scan' },
  { kind: 'answer', reply: 'scan' },
  ...SOUND_NAMES.map(reply => ({ kind: 'offer' as const, reply })),
]
/** Nella v2 a cominciare è sempre chi ospita, dopo aver scelto chi entra: due persone con lo stesso QR non si disturbano. */
const isHostFirst = (reply: Reply) => reply !== 'qr' && reply !== 'whistle'
const SESSION_BYTES = 2
const MAX_ADDRESSES = 3
const SIZE: Record<AddressKind, number> = { ipv4: 4, ipv6: 16, mdns: 16 }
const KINDS: AddressKind[] = ['ipv4', 'ipv6', 'mdns']

const hex = (bytes: Iterable<number>) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
const unhex = (text: string) => (text.match(/../g) ?? []).map(b => parseInt(b, 16))

function field(sdp: string, pattern: RegExp): string {
  const found = sdp.match(pattern)
  if (!found) throw new Error(`Dato mancante nella descrizione WebRTC: ${pattern.source}`)
  return found[1]
}

function parseIPv6(text: string): number[] | null {
  const [head, tail] = text.split('::')
  const groups = (part?: string) => (part ? part.split(':') : [])
  const a = groups(head)
  const b = groups(tail)
  const all = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  if (all.length !== 8 || !all.every(g => /^[0-9a-f]{1,4}$/i.test(g))) return null
  return all.flatMap(g => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255])
}

function parseAddress(host: string, port: number): Address | null {
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) return { kind: 'ipv4', bytes: host.split('.').map(Number), port }
  const uuid = host.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.local$/i)
  if (uuid) return { kind: 'mdns', bytes: unhex(uuid[1].replaceAll('-', '')), port }
  if (host.includes(':')) {
    const bytes = parseIPv6(host)
    if (bytes) return { kind: 'ipv6', bytes, port }
  }
  return null
}

function formatAddress({ kind, bytes }: Address): string {
  if (kind === 'ipv4') return bytes.join('.')
  const h = hex(bytes)
  if (kind === 'ipv6') return h.match(/.{4}/g)!.join(':')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}.local`
}

function localAddresses(sdp: string): Address[] {
  const isPrivate = ({ kind, bytes: [a, b] }: Address) =>
    kind === 'ipv4' && (a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168))
  const rank = (a: Address) => (isPrivate(a) ? 0 : 1 + KINDS.indexOf(a.kind))
  return [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)]
    .map(m => parseAddress(m[1], Number(m[2])))
    .filter(a => a !== null)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MAX_ADDRESSES)
}

export const sessionOf = (sdp: string) =>
  field(sdp, /^a=fingerprint:sha-256 (\S+)/im).replaceAll(':', '').slice(0, SESSION_BYTES * 2).toLowerCase()

// Chrome e Safari usano credenziali di 4 + 24 caratteri base64: così stanno in 21 byte invece di 30.
function packCredentials(ufrag: string, pwd: string): number[] {
  if (/^[A-Za-z0-9+/]{4}$/.test(ufrag) && /^[A-Za-z0-9+/]{24}$/.test(pwd))
    return [0, ...[...atob(ufrag + pwd)].map(c => c.charCodeAt(0))]
  const text = new TextEncoder()
  return [ufrag.length, ...text.encode(ufrag), pwd.length, ...text.encode(pwd)]
}

export function encode(description: RTCSessionDescription, session: string, reply: Reply): { bytes: number[]; addresses: AddressKind[] } {
  const { sdp } = description
  const kind = description.type as Kind
  const fingerprint = unhex(field(sdp, /^a=fingerprint:sha-256 (\S+)/im).replaceAll(':', ''))
  const addresses = localAddresses(sdp)
  if (kind === 'offer' && addresses.length === 0) throw new Error('Il telefono non ha indirizzi di rete utilizzabili')
  const answers = kind === 'answer' && reply === 'whistle' ? 'qr' : reply
  const bytes = [
    VERSION * 16 + HEADERS.findIndex(h => h.kind === kind && h.reply === answers),
    ...(kind === 'answer' ? unhex(session) : []), // nell'offerta si ricava dall'impronta
    ...fingerprint,
    ...packCredentials(field(sdp, /^a=ice-ufrag:(\S+)/m), field(sdp, /^a=ice-pwd:(\S+)/m)),
    ...addresses.flatMap(a => [KINDS.indexOf(a.kind), ...a.bytes, a.port >> 8, a.port & 255]),
  ]
  return { bytes, addresses: addresses.map(a => a.kind) }
}

/**
 * La risposta senza indirizzi, per farla stare in un fischio breve: l'host ricava l'indirizzo dai pacchetti che riceve.
 * Restituisce null se il browser usa credenziali più lunghe del previsto.
 */
export function shorten(answer: number[]): number[] | null {
  const fixed = 1 + SESSION_BYTES + 32
  return answer[fixed] === 0 ? answer.slice(0, fixed + 1 + 21) : null
}

/** Restituisce null se i dati non sono un codice di questo gioco. */
export function decode(bytes: number[] | null): Signal | null {
  const header = bytes?.length && bytes[0] >> 4 === VERSION && HEADERS[bytes[0] & 15]
  if (!bytes || !header) return null
  const { kind, reply } = header
  let at = 1
  const take = (n: number) => {
    if (at + n > bytes.length) throw new RangeError()
    return bytes.slice(at, (at += n))
  }
  try {
    const answered = kind === 'answer' ? hex(take(SESSION_BYTES)) : ''
    const fingerprint = take(32)
    const length = take(1)[0]
    const compact = length === 0 ? btoa(String.fromCharCode(...take(21))) : ''
    const ufrag = compact ? compact.slice(0, 4) : String.fromCharCode(...take(length))
    const pwd = compact ? compact.slice(4) : String.fromCharCode(...take(take(1)[0]))
    // Finiscono in righe SDP: accetto solo i caratteri previsti dallo standard ICE.
    if (!/^[\w+/-]{4,}$/.test(ufrag) || !/^[\w+/-]{22,}$/.test(pwd)) return null
    const addresses: Address[] = []
    while (at < bytes.length) {
      const type = KINDS[take(1)[0]]
      if (!type) return null
      const raw = take(SIZE[type])
      const [hi, lo] = take(2)
      addresses.push({ kind: type, bytes: raw, port: hi * 256 + lo })
    }
    const lines = addresses.map(a => ({ host: formatAddress(a), port: a.port }))
    const setup = isHostFirst(reply) ? (kind === 'offer' ? 'active' : 'passive') : kind === 'offer' ? 'actpass' : 'active'
    const sdp = buildSdp({ setup, ufrag, pwd, fingerprint, hosts: lines })
    return {
      kind,
      reply,
      session: kind === 'offer' ? hex(fingerprint.slice(0, SESSION_BYTES)) : answered,
      description: { type: kind, sdp },
      addresses: addresses.map(a => a.kind),
    }
  } catch {
    return null
  }
}

interface Description {
  /** Chi dei due inizia la parte cifrata del collegamento. */
  setup: 'actpass' | 'active' | 'passive'
  ufrag: string
  pwd: string
  /** 32 byte se è SHA-256, 20 se è SHA-1. */
  fingerprint: number[]
  hosts?: { host: string; port: number }[]
}

export function buildSdp({ setup, ufrag, pwd, fingerprint, hosts = [] }: Description) {
  return [
    'v=0', 'o=- 1 1 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
    `a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`,
    `a=fingerprint:${fingerprint.length === 20 ? 'sha-1' : 'sha-256'} ${fingerprint.map(b => hex([b]).toUpperCase()).join(':')}`,
    `a=setup:${setup}`,
    'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144',
    ...hosts.map((a, i) => `a=candidate:${i + 1} 1 udp ${2122260223 - i * 256} ${a.host} ${a.port} typ host`),
    'a=end-of-candidates', '',
  ].join('\r\n')
}

/** Risposta finta verso un indirizzo locale: serve solo a far partire dei pacchetti. */
export const probeAnswer = (host: string): RTCSessionDescriptionInit => ({
  type: 'answer',
  sdp: buildSdp({ setup: 'active', ufrag: 'prova', pwd: 'prova'.repeat(5), fingerprint: Array(32).fill(1), hosts: [{ host, port: 9 }] }),
})

// Base45 (RFC 9285): usa solo i caratteri del modo alfanumerico dei QR, che così restano più piccoli.
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'

export function toBase45(bytes: number[]): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 2) {
    const pair = i + 1 < bytes.length
    let n = pair ? bytes[i] * 256 + bytes[i + 1] : bytes[i]
    for (let k = 0; k < (pair ? 3 : 2); k++) {
      out += ALPHABET[n % 45]
      n = Math.floor(n / 45)
    }
  }
  return out
}

export function fromBase45(text: string): number[] | null {
  const out: number[] = []
  if (!text || text.length % 3 === 1) return null
  for (let i = 0; i < text.length; i += 3) {
    const digits = [...text.slice(i, i + 3)].map(c => ALPHABET.indexOf(c))
    if (digits.includes(-1)) return null
    const n = digits.reduceRight((sum, d) => sum * 45 + d, 0)
    if (digits.length === 3) {
      if (n > 65535) return null
      out.push(n >> 8, n & 255)
    } else {
      if (n > 255) return null
      out.push(n)
    }
  }
  return out
}
