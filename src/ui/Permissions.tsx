import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { lines, log } from '../net/log'
import * as permissions from '../net/permissions'
import { unlockAudio } from '../net/sound'
import { Button, Screen } from './parts'

const STATES: Record<permissions.State, string> = {
  granted: 'Consentito',
  denied: 'Negato',
  prompt: 'Da chiedere',
  unknown: 'Non leggibile da qui',
}

const SEEN = 'permessi-visti'

/** Vero la prima volta, sui telefoni dove il permesso per la rete locale va dato a parte. */
async function shouldAskFirst() {
  if (!permissions.rows().some(row => row.need === 'local' && !row.automatic)) return false
  return !localStorage.getItem(SEEN) || (await permissions.stateOf('local')) === 'denied'
}

function Need({ row }: { row: permissions.Row }) {
  const [state, setState] = useState<permissions.State | null>(null)
  const [isBusy, setBusy] = useState(false)
  const refresh = useCallback(async () => {
    const now = await permissions.stateOf(row.need)
    setState(now)
    return now
  }, [row.need])
  useEffect(() => void refresh(), [refresh])

  const ask = async () => {
    setBusy(true)
    try {
      await permissions.request(row.need)
    } catch (error) {
      log(`Richiesta ${row.title}: ${error}`)
    }
    log(`Permesso ${row.title}: ${STATES[await refresh()]}`)
    setBusy(false)
  }

  // Per la rete locale il browser conosce solo la propria scelta, non quella di Android.
  const isPartial = row.need === 'local' && state === 'granted'
  const badge = row.automatic ? 'Non va chiesto' : isPartial ? `Consentito in ${permissions.browser}` : state && STATES[state]
  return (
    <li className="need">
      <h2>{row.title}</h2>
      <strong>{badge}</strong>
      <p>{row.why}</p>
      <p className="small">{row.automatic ? row.path : `Se è negato o la richiesta non compare: ${row.path}`}</p>
      {!row.automatic && (
        <Button look="line" disabled={isBusy} onClick={ask}>
          Chiedi il permesso
        </Button>
      )}
    </li>
  )
}

export function Permissions(props: { title: string; text: string; action: string; onAction(): void; onBack?(): void }) {
  return (
    <Screen>
      <h1>{props.title}</h1>
      <p>{props.text}</p>
      <ul className="list">
        {permissions.rows().map(row => (
          <Need key={row.need} row={row} />
        ))}
      </ul>
      <p className="small">Servono anche lo stesso Wi-Fi, che non sia per ospiti, e nessuna VPN attiva.</p>
      <Button onClick={props.onAction}>{props.action}</Button>
      {props.onBack && (
        <Button look="line" onClick={props.onBack}>
          Indietro
        </Button>
      )}
      <Details />
    </Screen>
  )
}

/** Dove servono i permessi, la prima volta si chiedono prima di mostrare `children`. */
export function Gate({ children, onBack }: { children: ReactNode; onBack(): void }) {
  const [isReady, setReady] = useState<boolean | null>(null)
  useEffect(() => void shouldAskFirst().then(ask => setReady(!ask)), [])
  if (isReady === null) return null
  if (isReady) return children
  return (
    <Permissions
      title="Prima di iniziare"
      text="Questo telefono chiede un permesso anche per la rete locale. Basta farlo una volta."
      action="Continua"
      onAction={() => {
        unlockAudio()
        localStorage.setItem(SEEN, '1')
        setReady(true)
      }}
      onBack={onBack}
    />
  )
}

/** Diario tecnico da copiare quando qualcosa non va. */
export function Details() {
  const [isOpen, setOpen] = useState(false)
  const [label, setLabel] = useState('Copia i dettagli')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText([navigator.userAgent, ...lines].join('\n'))
      setLabel('Copiati')
    } catch {
      setLabel('Copia non riuscita: seleziona il testo')
    }
  }
  return (
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Dettagli tecnici</summary>
      {isOpen && (
        <>
          <Button look="line" onClick={copy}>
            {label}
          </Button>
          <ol className="log">
            {lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </>
      )}
    </details>
  )
}
