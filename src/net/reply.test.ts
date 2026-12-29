import { expect, test } from 'vitest'
import { agreedCredentials, answerOf, Collector, credentialsOf, expected, speak, withCredentials } from './reply'
import { buildSdp, decode, encode } from './signal'

const offer = buildSdp({
  setup: 'actpass',
  ufrag: 'ab+/',
  pwd: 'abcdefghijklmnopqrstuvwx',
  fingerprint: Array.from({ length: 32 }, (_, i) => i),
  hosts: [{ host: '192.168.1.20', port: 50000 }],
})
const print = Array.from({ length: 20 }, (_, i) => 200 - i)
const invite = (reply: Parameters<typeof encode>[2]) => encode({ type: 'offer', sdp: offer } as RTCSessionDescription, '', reply).bytes

test('il QR dice quale suono usare, e che comincia chi ospita', () => {
  const signal = decode(invite('codec'))!
  expect(signal).toMatchObject({ kind: 'offer', reply: 'codec', session: '0001' })
  expect(signal.description.sdp).toContain('a=setup:active')
  expect(decode(invite('scan'))).toMatchObject({ kind: 'offer', reply: 'scan' })
})

test('i QR della v1 non cambiano', () => {
  expect(invite('qr')[0]).toBe(0x30)
  expect(invite('whistle')[0]).toBe(0x31)
  expect(decode(invite('qr'))!.description.sdp).toContain('a=setup:actpass')
})

test('i due telefoni concordano le stesse credenziali, diverse per ogni persona', async () => {
  const seen = decode(invite('droid'))!.description.sdp!
  const agreed = await agreedCredentials(seen, print)
  expect(agreed).toEqual(await agreedCredentials(offer, print))
  expect(agreed.ufrag).toMatch(/^[A-Za-z0-9+/]{4}$/)
  expect(agreed.pwd).toMatch(/^[A-Za-z0-9+/]{24}$/)
  expect(agreed).not.toEqual(await agreedCredentials(offer, [...print].reverse()))
  expect(credentialsOf(withCredentials(offer, agreed))).toEqual(agreed)
})

test('risposta corta: un suono con la sola impronta', () => {
  const spoken = speak('0a0b', print)!
  expect(spoken).toHaveLength(1)
  expect(spoken[0].seed).toBe(expected('0a0b')[0].seed)
  expect(new Collector().add(spoken[0].code, 0)).toEqual({ print })
})

test('risposta lunga: servono i due suoni, in qualunque ordine', () => {
  const own = { ufrag: 'QQ+/', pwd: 'zyxwvutsrqponmlkjihgfedc' }
  const spoken = speak('0a0b', print, own)!
  expect(spoken.map(s => s.code.length)).toEqual([20, 21])
  const collector = new Collector()
  expect(collector.add(spoken[1].code, 2)).toBeNull()
  expect(collector.add(spoken[0].code, 1)).toEqual({ print, credentials: own })
  expect(speak('0a0b', print, { ufrag: '12345678', pwd: 'x'.repeat(32) })).toBeNull()
})

test('la risposta ricostruita usa l’impronta corta e lascia cominciare chi ospita', () => {
  const { sdp } = answerOf(print, { ufrag: 'QQ+/', pwd: 'zyxwvutsrqponmlkjihgfedc' })
  expect(sdp).toContain('a=fingerprint:sha-1 C8:C7:')
  expect(sdp).toContain('a=setup:passive')
})
