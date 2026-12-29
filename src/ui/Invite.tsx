import type { RefObject } from 'react'
import type { ReceptionState } from '../net/reception'
import { Dots, Icon } from './Icon'
import { QR } from './QR'
import './link.css'

const MIC = { off: 'Microfono spento', waiting: 'Il microfono ascolta', hearing: 'Sento un suono', understood: 'Suono capito' }
/** Dopo quanti suoni non capiti si mette in evidenza "Usa due QR". */
const LOUD_AFTER = 2

/** Il QR di chi ospita, sempre visibile, con il microfono e la riserva "Usa due QR". */
export function Invite(props: { state: ReceptionState; video: RefObject<HTMLVideoElement | null>; onScanner(isScanning: boolean): void }) {
  const { code, mic, isCovered, isScanning, misses, isStale } = props.state
  return (
    <>
      <div className="qrbox">
        <div className="qr" key={code?.join()}>
          {code ? <QR code={code} /> : <p>Preparo il QR…</p>}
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
        <video ref={props.video} className="lens" hidden={!isScanning} playsInline muted autoPlay />
        {isScanning ? (
          <div className="side">
            <span role="status">
              {isStale ? 'Quel QR è vecchio: deve inquadrare di nuovo il tuo.' : 'Quando compare un QR sull’altro telefono, inquadralo.'}
            </span>
            <button type="button" onClick={() => props.onScanner(false)}>
              <Icon name="sound" />
              Torna ai suoni
            </button>
          </div>
        ) : (
          <>
            <span>Stanza rumorosa o volume basso?</span>
            <button type="button" onClick={() => props.onScanner(true)}>
              <Icon name="qr" />
              Usa due QR
            </button>
          </>
        )}
      </div>
    </>
  )
}
