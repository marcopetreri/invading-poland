import { useEffect, useRef, useState } from 'react'
import { Arrival, TRIES, type ArrivalState, type Trip } from '../net/arrival'
import type { Link } from '../net/link'
import { unlockAudio } from '../net/sound'
import { Icon } from './Icon'
import { Button, Screen } from './parts'
import { Permissions } from './Permissions'
import { QR } from './QR'
import './link.css'

/** Chi entra: inquadra, suona, è dentro. */
export function Join(props: { isLong?: boolean; onLink(link: Link, trip: Trip): void; onBack(): void }) {
  const [state, setState] = useState<ArrivalState>({ step: 'aim' })
  const video = useRef<HTMLVideoElement>(null)
  const arrival = useRef<Arrival>(null)
  const linked = useRef(props.onLink)
  linked.current = props.onLink

  useEffect(() => {
    const current = (arrival.current = new Arrival({
      video: video.current!,
      isLong: props.isLong,
      onState: setState,
      onLink: (link, trip) => linked.current(link, trip),
    }))
    void current.aim()
    return () => current.stop()
  }, [props.isLong])

  // I telefoni lasciano suonare la pagina solo dopo un tocco.
  const aim = () => (unlockAudio(), void arrival.current?.aim())
  const retry = () => (unlockAudio(), void arrival.current?.retry())
  const back = (
    <Button look="line" onClick={props.onBack}>
      Annulla
    </Button>
  )
  const { step } = state

  return (
    <>
      <Screen className={step === 'aim' ? 'fixed' : 'off'}>
        <div className="camera">
          <video ref={video} playsInline muted autoPlay />
          <div className="frame">
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
        <h1>Inquadra il QR di chi ospita</h1>
        {back}
      </Screen>
      {step === 'sound' && (
        <Screen>
          <div className="grow" />
          <div className={`speaker ${state.isPlaying ? 'on' : ''}`}>
            <Icon name="sound" />
          </div>
          <div className="tries" role="img" aria-label={`Suono ${state.tries} di ${TRIES}`}>
            {Array.from({ length: TRIES }, (_, i) => (
              <i key={i} className={i < state.tries ? 'on' : ''} />
            ))}
          </div>
          <h1 className="center">Avvicina il telefono</h1>
          <p className="center">Chi ospita deve sentire il suono. Alza il volume.</p>
          <div className="grow" />
          {back}
        </Screen>
      )}
      {step === 'unheard' && (
        <Screen>
          <div className="grow" />
          <h1 className="center">Non ci sentiamo</h1>
          <p className="center">
            Alza il volume, oppure chiedi a chi ospita di toccare <b>Usa due QR</b>.
          </p>
          <p className="center">Forse è entrato qualcun altro: in quel caso inquadra il nuovo QR.</p>
          {!state.isReached && <p className="center">Controllate anche di essere sullo stesso Wi-Fi.</p>}
          <div className="grow" />
          <Button onClick={retry}>Riprova</Button>
          <Button look="paper" onClick={aim}>
            Inquadra di nuovo
          </Button>
          {back}
        </Screen>
      )}
      {step === 'silent' && (
        <Screen>
          <h1>Questo telefono non può rispondere con il suono</h1>
          <p>
            Chiedi a chi ospita di toccare <b>Usa due QR</b>, poi inquadra di nuovo.
          </p>
          <div className="grow" />
          <Button onClick={aim}>Inquadra di nuovo</Button>
          {back}
        </Screen>
      )}
      {step === 'show' && (
        <Screen>
          <div className="qr large">
            <QR code={state.code} />
          </div>
          <h1>Mostra questo QR a chi ospita</h1>
          <p>Lo inquadra con la sua fotocamera.</p>
          <div className="grow" />
          <Button look="paper" onClick={aim}>
            Inquadra di nuovo
          </Button>
          {back}
        </Screen>
      )}
      {step === 'problem' &&
        (state.problem.kind === 'other' ? (
          <Screen>
            <h1>{state.problem.title}</h1>
            <p>{state.problem.text}</p>
            <div className="grow" />
            <Button onClick={aim}>Riprova</Button>
            {back}
          </Screen>
        ) : (
          <Permissions
            title={state.problem.kind === 'denied' ? `${state.problem.what}: permesso negato` : 'I telefoni non si raggiungono'}
            text="Senza questi permessi non posso collegare i telefoni."
            action="Riprova"
            onAction={aim}
            onBack={props.onBack}
          />
        ))}
    </>
  )
}
