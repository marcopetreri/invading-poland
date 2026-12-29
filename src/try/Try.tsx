// Pagina di prova del nuovo collegamento, separata dal gioco: serve a provarlo su telefoni veri.

import { useEffect, useRef, useState } from 'react'
import type { Trip } from '../net/arrival'
import type { Link } from '../net/link'
import { log } from '../net/log'
import { browser, os } from '../net/permissions'
import { describeProblem } from '../net/problem'
import { Reception, type ReceptionState } from '../net/reception'
import { beep, unlockAudio } from '../net/sound'
import { SOUND_NAMES, type SoundName } from '../net/sounds/sounds'
import { Invite } from '../ui/Invite'
import { Join } from '../ui/Join'
import { Button, Row, Screen } from '../ui/parts'
import { Details, Permissions } from '../ui/Permissions'
import { useAwake, useBack } from '../ui/hooks'
import { LABELS } from './labels'
import { SoundsOnly } from './SoundsOnly'

const FLASH_MS = 900

const isTablet = /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const device = `${os === 'android' ? 'Android' : os === 'ios' ? (isTablet ? 'iPad' : 'iPhone') : 'Computer'}, ${browser}`

/** Quello che si dicono i due telefoni una volta collegati. */
type Message = { type: 'hello'; device: string; trip: Trip } | { type: 'wave' }

function parse(data: unknown): Message | null {
  const { type, device, trip } = (data ?? {}) as Partial<Record<string, any>>
  if (type === 'wave') return { type }
  const isTrip = trip && (trip.how === 'scan' || SOUND_NAMES.includes(trip.how)) && [trip.sounds, trip.seconds].every(Number.isFinite)
  return type === 'hello' && typeof device === 'string' && isTrip ? { type, device: device.slice(0, 40), trip } : null
}

function tell({ how, sounds, isLong, seconds }: Trip): string {
  const time = `${seconds.toFixed(1).replace('.', ',')} s`
  return how === 'scan' ? `Due QR, ${time}` : `${LABELS[how]}${isLong ? ' lungo' : ''}, al ${sounds}° suono, ${time}`
}

type Place = 'home' | 'host' | 'join' | 'sounds' | 'permissions'

export function Try() {
  const [place, setPlace] = useState<Place>('home')
  const [isLong, setLong] = useState(false)
  const [linked, setLinked] = useState<{ link: Link; trip: Trip } | null>(null)
  const [flash, setFlash] = useState('')
  const timer = useRef(0)
  useAwake(place !== 'home')

  const show = (text: string) => {
    navigator.vibrate?.([120, 60, 120])
    setFlash(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setFlash(''), FLASH_MS)
  }
  const go = (next: Place) => () => {
    unlockAudio()
    linked?.link.close()
    setLinked(null)
    setPlace(next)
  }
  useBack(place !== 'home', go('home'))

  return (
    <>
      {place === 'home' && (
        <Screen>
          <h1>Prova del collegamento</h1>
          <p>Serve a provare i suoni nuovi sui telefoni veri. Il gioco non cambia.</p>
          <Button onClick={go('host')}>Ospita</Button>
          <Button look="paper" onClick={go('join')}>
            Entra
          </Button>
          <p className="small">I due telefoni devono essere sullo stesso Wi-Fi.</p>
          <label className="check">
            <input type="checkbox" checked={isLong} onChange={event => setLong(event.target.checked)} />
            Chi entra usa il suono lungo
          </label>
          <h2>Senza Wi-Fi</h2>
          <Button look="line" onClick={go('sounds')}>
            Prova solo i suoni
          </Button>
          <div className="grow" />
          <nav>
            <button type="button" onClick={go('permissions')}>
              Permessi del telefono
            </button>
          </nav>
          <Details />
        </Screen>
      )}
      {place === 'permissions' && (
        <Permissions title="Permessi del telefono" text="Servono per collegare i telefoni tra loro." action="Fatto" onAction={go('home')} />
      )}
      {place === 'host' && <Host onFlash={show} onBack={go('home')} />}
      {place === 'join' && !linked && (
        <Join
          isLong={isLong}
          onBack={go('home')}
          onLink={(link, trip) => {
            setLinked({ link, trip })
            show('Collegati!')
          }}
        />
      )}
      {place === 'join' && linked && <Inside {...linked} onFlash={show} onAgain={go('join')} onBack={go('home')} />}
      {place === 'sounds' && <SoundsOnly onBack={go('home')} />}
      {flash && (
        <div className="flash" role="alert">
          {flash}
        </div>
      )}
    </>
  )
}

interface Guest {
  link: Link
  device: string
  trip?: Trip
  isGone?: boolean
}

function Host({ onFlash, onBack }: { onFlash(text: string): void; onBack(): void }) {
  const [state, setState] = useState<ReceptionState | null>(null)
  const [guests, setGuests] = useState<Guest[]>([])
  const [sound, setSound] = useState<SoundName | 'random'>('random')
  const video = useRef<HTMLVideoElement>(null)
  const reception = useRef<Reception>(null)
  const latest = useRef({ sound, onFlash })
  latest.current = { sound, onFlash }

  useEffect(() => {
    const links = new Set<Link>()
    const change = (link: Link, news: Partial<Guest>) => setGuests(all => all.map(one => (one.link === link ? { ...one, ...news } : one)))
    const current = (reception.current = new Reception({
      video: video.current!,
      onState: setState,
      onLink: link => {
        links.add(link)
        setGuests(all => [{ link, device: 'Un telefono' }, ...all])
        latest.current.onFlash('Collegati!')
        link.events = {
          message: data => {
            const message = parse(data)
            if (message?.type === 'wave') {
              beep(660, 880)
              latest.current.onFlash('Ciao!')
            }
            if (message?.type === 'hello') {
              log(`${message.device}: ${tell(message.trip)}`)
              change(link, { device: message.device, trip: message.trip })
            }
          },
          failed: () => change(link, { isGone: true }),
        }
      },
      chooseSound: previous => {
        const { sound } = latest.current
        if (sound !== 'random') return sound
        const others = SOUND_NAMES.filter(name => name !== previous)
        return others[Math.floor(Math.random() * others.length)]
      },
    }))
    void current.start()
    return () => {
      current.stop()
      links.forEach(link => link.close())
    }
  }, [])

  const choose = (next: SoundName | 'random') => {
    latest.current.sound = next
    setSound(next)
    void reception.current?.change()
  }
  const { problem } = state ?? {}
  if (problem?.kind === 'denied')
    return (
      <Permissions title={`${problem.what}: permesso negato`} text="Senza questo permesso non posso collegare i telefoni." action="Fatto" onAction={onBack} />
    )
  return (
    <Screen>
      <label className="pick">
        Suono
        <select value={sound} disabled={state?.isScanning} onChange={event => choose(event.target.value as SoundName | 'random')}>
          <option value="random">A caso</option>
          {SOUND_NAMES.map(name => (
            <option key={name} value={name}>
              {LABELS[name]}
            </option>
          ))}
        </select>
      </label>
      <Invite
        state={state ?? { code: null, mic: 'off', isCovered: false, isScanning: false, misses: 0, isStale: false, problem: null }}
        video={video}
        onScanner={isScanning => (unlockAudio(), void reception.current?.useScanner(isScanning))}
      />
      {problem && (
        <p className="notice" role="alert">
          {problem.kind === 'network'
            ? 'La risposta è arrivata, ma i telefoni non si raggiungono. Controllate il Wi-Fi e i permessi, poi inquadrate il nuovo QR.'
            : describeProblem(problem)}
        </p>
      )}
      <ul className="list">
        {guests.map(({ link, device, trip, isGone }, i) => (
          <li key={i}>
            <button type="button" className="row" disabled={isGone} onClick={() => link.send({ type: 'wave' } satisfies Message)}>
              <Row name={device} detail={trip && tell(trip)} status={isGone ? 'Uscito' : 'Saluta'} />
            </button>
          </li>
        ))}
      </ul>
      <div className="grow" />
      <Button look="line" onClick={onBack}>
        Fine
      </Button>
      <Details />
    </Screen>
  )
}

function Inside(props: { link: Link; trip: Trip; onFlash(text: string): void; onAgain(): void; onBack(): void }) {
  const { link, trip } = props
  const [isGone, setGone] = useState(false)
  const flash = useRef(props.onFlash)
  flash.current = props.onFlash
  useEffect(() => {
    link.events = {
      message: data => {
        if (parse(data)?.type !== 'wave') return
        beep(660, 880)
        flash.current('Ciao!')
      },
      failed: () => setGone(true),
    }
    link.send({ type: 'hello', device, trip } satisfies Message)
  }, [link, trip])
  return (
    <Screen>
      <h1>{isGone ? 'Collegamento perso' : 'Collegati!'}</h1>
      <p>{tell(trip)}</p>
      <div className="grow" />
      <Button disabled={isGone} onClick={() => link.send({ type: 'wave' } satisfies Message)}>
        Saluta l’altro telefono
      </Button>
      <Button look="paper" onClick={props.onAgain}>
        Rifai la prova
      </Button>
      <Button look="line" onClick={props.onBack}>
        Fine
      </Button>
      <Details />
    </Screen>
  )
}
