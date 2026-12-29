import { useRef, useState } from 'react'
import cards from '../data/cards.it.json'
import { GuestTable } from '../net/client'
import { HostTable } from '../net/host'
import type { Link } from '../net/link'
import { beep } from '../net/sound'
import { Credits } from './Credits'
import { Guest } from './Guest'
import { Home } from './Home'
import { useAwake, useBack } from './hooks'
import { Host } from './Host'
import { Join } from './Join'
import { loadMe } from './me'
import { Gate, Permissions } from './Permissions'

const FLASH_MS = 900

type Place = { at: 'home' | 'permissions' | 'credits' | 'join' } | { at: 'host'; table: HostTable } | { at: 'guest'; table: GuestTable }

export function App() {
  const [place, setPlace] = useState<Place>({ at: 'home' })
  const [hasFlash, setFlash] = useState(false)
  const flashTimer = useRef(0)
  const home = () => setPlace({ at: 'home' })
  useBack(place.at === 'join' || place.at === 'permissions' || place.at === 'credits', home)
  useAwake(place.at === 'host' || place.at === 'guest' || place.at === 'join')

  const celebrate = () => {
    navigator.vibrate?.([120, 60, 120])
    beep(660, 880)
    setFlash(true)
    clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(false), FLASH_MS)
  }
  const enter = (link: Link) => {
    const table = new GuestTable(loadMe())
    table.connect(link)
    celebrate()
    setPlace({ at: 'guest', table })
  }

  return (
    <>
      {place.at === 'home' && (
        <Home
          onCreate={me => setPlace({ at: 'host', table: HostTable.create(cards, me) })}
          onResume={() => {
            const table = HostTable.resume()
            if (table) setPlace({ at: 'host', table })
          }}
          onJoin={() => setPlace({ at: 'join' })}
          onPermissions={() => setPlace({ at: 'permissions' })}
          onCredits={() => setPlace({ at: 'credits' })}
        />
      )}
      {place.at === 'permissions' && (
        <Permissions title="Permessi del telefono" text="Servono per collegare i telefoni tra loro." action="Fatto" onAction={home} />
      )}
      {place.at === 'credits' && <Credits onBack={home} />}
      {place.at === 'join' && (
        <Gate onBack={home}>
          <Join onLink={enter} onBack={home} />
        </Gate>
      )}
      {place.at === 'host' && (
        <Gate onBack={home}>
          <Host table={place.table} onClosed={home} />
        </Gate>
      )}
      {place.at === 'guest' && <Guest table={place.table} onLinked={celebrate} onLeave={home} />}
      {hasFlash && (
        <div className="flash" role="alert">
          Sei dentro!
        </div>
      )}
    </>
  )
}
