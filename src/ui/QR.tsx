import QRCode from 'qrcode'
import { useEffect, useRef } from 'react'
import { toBase45 } from '../net/signal'

export function QR({ code }: { code: number[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current!
    void QRCode.toCanvas(element, toBase45(code), { margin: 3, scale: 12, errorCorrectionLevel: 'L' })
    element.removeAttribute('style') // la dimensione la decide il CSS
  }, [code])
  return <canvas ref={canvas} role="img" aria-label="Codice QR da far leggere all’altro telefono" />
}
