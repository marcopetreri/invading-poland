import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import type { Link } from '../net/link'
import { Pairing, type PairingState, type Role } from '../net/pairing'
import { toBase45, type Reply } from '../net/signal'
import { unlockAudio } from '../net/sound'
import { Button, Screen } from './parts'
import { Details, markSeen, Permissions, shouldAskFirst } from './Permissions'

const MODES: [Reply, string][] = [
  ['qr', 'Faccia a faccia'],
  ['whistle', 'QR e fischi'],
]
// Resta quello scelto per tutta la serata, finché la pagina è aperta.
let lastMode: Reply = 'qr'

interface Props {
  role: Role
  title: string
  onLink(link: Link): void
  onBack(): void
}

export function Pair(props: Props) {
  const [isReady, setReady] = useState<boolean | null>(null)
  useEffect(() => void shouldAskFirst().then(ask => setReady(!ask)), [])
  if (isReady === null) return null
  if (isReady) return <Connect {...props} />
  return (
    <Permissions
      title="Prima di iniziare"
      text="Questo telefono chiede un permesso anche per la rete locale. Basta farlo una volta."
      action="Continua"
      onAction={() => {
        unlockAudio()
        markSeen()
        setReady(true)
      }}
      onBack={props.onBack}
    />
  )
}

function Connect({ role, title, onLink, onBack }: Props) {
  const [mode, setMode] = useState(lastMode)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<PairingState | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const level = useRef<HTMLElement>(null)
  const pairing = useRef<Pairing>(null)
  const linked = useRef(onLink)
  linked.current = onLink

  useEffect(() => {
    const current = (pairing.current = new Pairing({
      role,
      reply: mode,
      video: video.current!,
      onState: setState,
      onLevel: value => level.current && (level.current.style.transform = `scaleX(${value})`),
      onLink: link => linked.current(link),
    }))
    void current.start()
    return () => current.stop()
  }, [role, mode, attempt])

  const retry = () => {
    unlockAudio()
    setState(null)
    setAttempt(attempt + 1)
  }
  const choose = (next: Reply) => {
    if (next === mode) return
    unlockAudio()
    lastMode = next
    setState(null)
    setMode(next)
  }

  const problem = state?.problem
  if (problem?.kind === 'network')
    return (
      <Permissions
        title="I telefoni non si raggiungono"
        text="Si sono scambiati i dati, ma il collegamento non parte. Di solito manca un permesso su uno dei due: controllate questa pagina su entrambi."
        action="Riprova"
        onAction={retry}
        onBack={onBack}
      />
    )
  if (problem?.kind === 'denied')
    return (
      <Permissions
        title={`${problem.what}: permesso negato`}
        text="Senza questo permesso non posso collegare i telefoni."
        action="Riprova"
        onAction={retry}
        onBack={onBack}
      />
    )

  return (
    <Screen>
      <div className="qr">{state?.code ? <QR code={state.code} /> : <p>{problem ? 'Collegamento interrotto' : state?.waiting}</p>}</div>
      <h1>{problem ? problem.title : title}</h1>
      <div role="status">
        <p className="step">{problem ? problem.text : state?.step}</p>
        {!problem && <p>{state?.hint}</p>}
      </div>
      {problem && <Button onClick={retry}>Riprova</Button>}
      <div className="modes" role="group" aria-label="Come vi collegate">
        {MODES.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={value === mode} onClick={() => choose(value)}>
            {label}
          </button>
        ))}
      </div>
      {state?.isListening && !problem && (
        <div className="meter">
          <span>Microfono</span>
          <div>
            <i ref={level} />
          </div>
        </div>
      )}
      <div className="viewfinder" hidden={!state?.camera || !!problem}>
        <video ref={video} playsInline muted autoPlay />
        <button type="button" onClick={() => void pairing.current?.flipCamera()}>
          Usa la fotocamera {state?.camera === 'user' ? 'posteriore' : 'frontale'}
        </button>
      </div>
      {state?.canRepeat && !problem && (
        <Button look="line" onClick={() => pairing.current?.sing()}>
          Ripeti i fischi
        </Button>
      )}
      {role === 'host' && state?.isListening && !state.camera && !problem && (
        <Button look="line" onClick={() => void pairing.current?.readReply()}>
          Non sente? Leggi il suo QR
        </Button>
      )}
      <div className="grow" />
      <Button look="line" onClick={onBack}>
        {role === 'host' ? 'Torna alla stanza' : 'Annulla'}
      </Button>
      <Details />
    </Screen>
  )
}

function QR({ code }: { code: number[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current!
    void QRCode.toCanvas(element, toBase45(code), { margin: 3, scale: 12, errorCorrectionLevel: 'L' })
    element.removeAttribute('style') // la dimensione la decide il CSS
  }, [code])
  return <canvas ref={canvas} role="img" aria-label="Codice QR da far leggere all’altro telefono" />
}
