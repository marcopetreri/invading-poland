import { useEffect, useRef, useState } from 'react'
import type { Link } from '../net/link'
import { describeProblem, type Problem } from '../net/problem'
import { CLOSED, Reception } from '../net/reception'
import { unlockAudio } from '../net/sound'
import { Dots, Icon } from './Icon'
import { QR } from './QR'

const MIC = { off: 'Microfono spento', waiting: 'Il microfono ascolta', hearing: 'Sento un suono', understood: 'Suono capito' }
/** Dopo quanti suoni non capiti si mette in evidenza "Usa due QR". */
const LOUD_AFTER = 2

// La riserva resta scelta per tutta la serata, finché la pagina è aperta.
let usesTwoQr = false

/** Il QR di chi ospita, con il microfono e la riserva "Usa due QR". Il microfono è acceso solo finché si vede. */
export function Invite({ onLink, onHelp }: { onLink(link: Link): void; onHelp(problem: Problem): void }) {
  const [state, setState] = useState(CLOSED)
  const video = useRef<HTMLVideoElement>(null)
  const reception = useRef<Reception>(null)
  const linked = useRef(onLink)
  linked.current = onLink

  useEffect(() => {
    const current = (reception.current = new Reception({
      video: video.current!,
      isScanning: usesTwoQr,
      onState: setState,
      onLink: link => linked.current(link),
    }))
    void current.start()
    return () => current.stop()
  }, [])

  const useScanner = (isScanning: boolean) => () => {
    unlockAudio()
    usesTwoQr = isScanning
    void reception.current!.useScanner(isScanning)
  }
  const { code, mic, isCovered, isScanning, misses, isStale, problem } = state
  const isBlocked = !code && problem
  return (
    <>
      <div className="qrbox">
        <div className="qr" key={code?.join()}>
          {code ? (
            <QR code={code} />
          ) : isBlocked ? (
            <div className="blocked" role="alert">
              <p>{describeProblem(problem)}</p>
              <button type="button" onClick={() => (unlockAudio(), problem.kind === 'other' ? void reception.current!.open() : onHelp(problem))}>
                {problem.kind === 'other' ? 'Riprova' : 'Vedi i permessi'}
              </button>
            </div>
          ) : (
            <p>Preparo il QR…</p>
          )}
        </div>
        {isCovered && (
          <div className="cloak" role="status">
            <span>Sta entrando qualcuno…</span>
            <Dots label="Un momento" />
          </div>
        )}
        {!isScanning && (
          <div className="mic" data-state={mic} role="img" aria-label={MIC[mic]}>
            <Icon name={mic === 'understood' ? 'check' : 'mic'} />
          </div>
        )}
      </div>
      <div className={`hint ${!isScanning && misses >= LOUD_AFTER ? 'loud' : ''}`}>
        <video ref={video} className="lens" hidden={!isScanning} playsInline muted autoPlay />
        {isScanning ? (
          <div className="side">
            <span role="status">
              {isStale ? 'Quel QR è vecchio: deve inquadrare di nuovo il tuo.' : 'Quando compare un QR sull’altro telefono, inquadralo.'}
            </span>
            <button type="button" onClick={useScanner(false)}>
              <Icon name="sound" />
              Torna ai suoni
            </button>
          </div>
        ) : (
          <>
            <span>Stanza rumorosa o volume basso?</span>
            <button type="button" onClick={useScanner(true)}>
              <Icon name="qr" />
              Usa due QR
            </button>
          </>
        )}
      </div>
      {problem?.kind === 'network' && (
        <div className="hint loud" role="alert">
          <span>La risposta è arrivata, ma i telefoni non si raggiungono.</span>
          <button type="button" onClick={() => onHelp(problem)}>
            Controlla
          </button>
        </div>
      )}
    </>
  )
}
