import { RATE } from './sounds/sounds'

const FRAME = 1024
/** Il più forte possibile senza far gracchiare l'altoparlante. */
const PEAK = 0.85

let context: AudioContext | undefined
/** Va chiamata da un tocco: i telefoni bloccano i suoni non avviati dall'utente. */
export function unlockAudio(use: 'play' | 'listen' = 'play') {
  // Su iPhone fa suonare la pagina anche con l'interruttore del silenzioso attivo.
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = use === 'listen' ? 'play-and-record' : 'playback'
  context ??= new AudioContext()
  void context.resume()
  return context
}

export function beep(...notes: number[]) {
  if (context?.state !== 'running') return
  notes.forEach((frequency, i) => {
    const at = context!.currentTime + i * 0.14
    const tone = context!.createOscillator()
    const volume = context!.createGain()
    tone.frequency.value = frequency
    volume.gain.setValueAtTime(0.3, at)
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.13)
    tone.connect(volume).connect(context!.destination)
    tone.start(at)
    tone.stop(at + 0.14)
  })
}

/** Suona dei campioni una volta. La promessa finisce insieme al suono, anche se viene fermato. */
export class Player {
  private source?: AudioBufferSourceNode

  async play(paint: (rate: number) => Float32Array<ArrayBuffer>): Promise<void> {
    const audio = unlockAudio('play')
    const samples = paint(audio.sampleRate)
    const loudest = samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
    const buffer = audio.createBuffer(1, samples.length, audio.sampleRate)
    buffer.copyToChannel(samples.map(x => (x / loudest) * PEAK), 0)
    const source = (this.source = audio.createBufferSource())
    source.buffer = buffer
    source.connect(audio.destination)
    await new Promise(resolve => {
      source.onended = resolve
      source.start()
    })
  }

  stop() {
    this.source?.stop()
  }
}

// Porta l'audio alla frequenza attesa da chi riconosce i suoni, qualunque sia quella del telefono.
const WORKLET = `registerProcessor('tap', class extends AudioWorkletProcessor {
  buffer = new Float32Array(${FRAME}); used = 0; last = 0; at = 0
  process([[input]]) {
    const step = sampleRate / ${RATE}
    if (input) for (const sample of input) {
      for (; this.at < 1; this.at += step) {
        this.buffer[this.used++] = this.last + (sample - this.last) * this.at
        if (this.used === ${FRAME}) { this.port.postMessage(this.buffer); this.used = 0 }
      }
      this.at--
      this.last = sample
    }
    return true
  }
})`
let worklet: Promise<void> | undefined

/** Dà i campioni del microfono, alla frequenza `RATE`. */
export class Microphone {
  private stream?: MediaStream
  private nodes: AudioNode[] = []
  private stopped = false

  async start(onSamples: (samples: Float32Array<ArrayBuffer>) => void) {
    const audio = unlockAudio('listen')
    // I filtri pensati per la voce cancellerebbero il segnale.
    const stream = await navigator.mediaDevices.getUserMedia({
      video: false,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    this.stream = stream
    if (this.stopped) return this.stop()
    worklet ??= audio.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))
    await worklet
    if (this.stopped) return
    const source = audio.createMediaStreamSource(stream)
    const tap = new AudioWorkletNode(audio, 'tap')
    tap.port.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer>>) => this.stopped || onSamples(data)
    source.connect(tap)
    tap.connect(audio.destination) // non emette nulla, ma alcuni browser fermano i nodi scollegati
    this.nodes = [source, tap]
  }

  stop() {
    this.stopped = true
    this.stream?.getTracks().forEach(t => t.stop())
    this.nodes.forEach(node => node.disconnect())
  }
}
