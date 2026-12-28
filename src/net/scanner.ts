export type Facing = 'user' | 'environment'

const LONG_SIDE = 1280
const PAUSE_MS = 40

/** Tiene accesa una fotocamera e segnala ogni QR letto, finché non viene fermata. */
export class Scanner {
  facing: Facing = 'environment'
  private stream?: MediaStream
  private worker?: Worker
  private readonly canvas = document.createElement('canvas')
  private run = 0

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly onText: (text: string) => void,
    private readonly onError: (text: string) => void,
  ) {}

  get active() {
    return !!this.stream
  }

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
    void this.loop(run)
    return `${this.video.videoWidth}×${this.video.videoHeight}`
  }

  stop() {
    this.run++
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = undefined
    this.video.srcObject = null
  }

  private async loop(run: number) {
    while (run === this.run) {
      const frame = this.frame()
      const text = frame && (await this.read(frame))
      if (run !== this.run) return
      if (text) this.onText(text)
      await new Promise(resolve => setTimeout(resolve, PAUSE_MS))
    }
  }

  private frame(): ImageData | null {
    const { videoWidth: w, videoHeight: h } = this.video
    if (!w || !h) return null
    const scale = Math.min(1, LONG_SIDE / Math.max(w, h))
    const cw = (this.canvas.width = Math.round(w * scale))
    const ch = (this.canvas.height = Math.round(h * scale))
    const context = this.canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(this.video, 0, 0, cw, ch)
    return context.getImageData(0, 0, cw, ch)
  }

  private read(frame: ImageData): Promise<string | null> {
    this.worker ??= new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' })
    const worker = this.worker
    return new Promise(resolve => {
      worker.onmessage = ({ data }) => {
        if (data.error) this.onError(data.error)
        resolve(data.text)
      }
      worker.onerror = event => {
        this.onError(event.message || 'Il lettore di QR non parte')
        resolve(null)
      }
      worker.postMessage(frame, [frame.data.buffer])
    })
  }
}
