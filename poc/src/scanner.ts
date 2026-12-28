import jsQR from 'jsqr'

export type Facing = 'user' | 'environment'

const LONG_SIDE = 960
const PAUSE_MS = 60

/** Tiene accesa una fotocamera e segnala ogni QR letto, finché non viene fermata. */
export class Scanner {
  facing: Facing = 'user'
  private stream?: MediaStream
  private timer?: number
  private readonly canvas = document.createElement('canvas')
  private crop = false
  private run = 0

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onText: (text: string) => void,
  ) {}

  /** Restituisce la risoluzione ottenuta. */
  async start(facing: Facing = this.facing): Promise<string> {
    this.stop()
    const run = this.run
    this.facing = facing
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
    })
    if (run !== this.run) {
      stream.getTracks().forEach(t => t.stop())
      throw new DOMException('Fotocamera non più richiesta', 'AbortError')
    }
    this.stream = stream
    this.video.srcObject = stream
    this.video.classList.toggle('mirror', facing === 'user')
    await this.video.play()
    this.loop()
    return `${this.video.videoWidth}×${this.video.videoHeight}`
  }

  stop() {
    this.run++
    clearTimeout(this.timer)
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = undefined
    this.video.srcObject = null
  }

  private loop = () => {
    const text = this.read()
    this.timer = window.setTimeout(this.loop, PAUSE_MS)
    if (text) this.onText(text)
  }

  private read(): string | null {
    const { videoWidth: w, videoHeight: h } = this.video
    if (!w || !h) return null
    // Alterna inquadratura intera e parte centrale ingrandita, per leggere sia da vicino sia da lontano.
    this.crop = !this.crop
    const part = this.crop ? 0.55 : 1
    const sw = w * part
    const sh = h * part
    const scale = Math.min(1, LONG_SIDE / Math.max(sw, sh))
    const cw = (this.canvas.width = Math.round(sw * scale))
    const ch = (this.canvas.height = Math.round(sh * scale))
    const context = this.canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(this.video, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, cw, ch)
    const { data } = context.getImageData(0, 0, cw, ch)
    return jsQR(data, cw, ch, { inversionAttempts: 'dontInvert' })?.data ?? null
  }
}
