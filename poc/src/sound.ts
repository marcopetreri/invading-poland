import type { GGWave } from 'ggwave'

export type Style = 'melody' | 'short'

const VOLUME = 40
/** Oltre i 15 kHz molti altoparlanti sono più deboli. */
const HIGH_VOLUME = 50
const FRAME = 1024
const CODEC_RATE = 48_000
const PAUSE_MS = 800

/** Tentativi in ordine: prima i più gradevoli e brevi, poi quelli che resistono meglio al rumore. */
const PLAYS: Record<Style, string[]> = {
  // I dati viaggiano oltre i 15 kHz, quasi inudibili, sotto una melodia.
  melody: ['ULTRASOUND_FASTEST', 'ULTRASOUND_FAST', 'AUDIBLE_FASTEST', 'AUDIBLE_FAST', 'AUDIBLE_NORMAL'],
  short: ['AUDIBLE_FASTEST', 'AUDIBLE_FASTEST', 'AUDIBLE_FAST', 'AUDIBLE_NORMAL'],
}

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

let codec: Promise<{ gg: GGWave; instance: number }> | undefined
function loadCodec(sampleRate: number) {
  codec ??= import('ggwave').then(async ({ default: factory }) => {
    const gg = await factory({ print: () => {}, printErr: () => {} })
    const instance = gg.init({ ...gg.getDefaultParameters(), sampleRateInp: CODEC_RATE, sampleRateOut: sampleRate })
    return { gg, instance }
  })
  return codec
}

const NOTES = [523.25, 659.25, 783.99, 987.77, 1174.66, 987.77, 1318.51, 1567.98]

/** Aggiunge una melodia di campanelle, tutta sotto i 4 kHz: non disturba i dati, che stanno più in alto. */
function addMelody(samples: Float32Array, rate: number) {
  const step = samples.length / rate / (NOTES.length + 1.5)
  NOTES.forEach((note, i) => {
    const start = Math.floor(i * step * rate)
    const end = Math.min(samples.length, start + 1.6 * rate)
    for (let k = start; k < end; k++) {
      const t = (k - start) / rate
      const envelope = 0.16 * Math.min(1, t / 0.012) * Math.exp(-4.2 * t)
      const tone = Math.sin(2 * Math.PI * note * t) + 0.25 * Math.exp(-5 * t) * Math.sin(4 * Math.PI * note * t)
      samples[k] += envelope * tone
    }
  })
}

/** Ripete il codice via suono finché non viene fermato. */
export class Speaker {
  private source?: AudioBufferSourceNode
  private stopped = false

  async play(code: number[], style: Style, onPlay: (count: number, seconds: number, protocol: string) => void): Promise<void> {
    const audio = unlockAudio('play')
    const { gg, instance } = await loadCodec(audio.sampleRate)
    for (const [i, protocol] of PLAYS[style].entries()) {
      if (this.stopped) return
      const isHigh = protocol.startsWith('ULTRASOUND')
      const wave = gg.encode(instance, Uint8Array.from(code), gg.ProtocolId[`GGWAVE_PROTOCOL_${protocol}`], isHigh ? HIGH_VOLUME : VOLUME)
      const samples = new Float32Array(new Int8Array(wave).buffer) // copia: la libreria riusa la memoria
      if (isHigh) addMelody(samples, audio.sampleRate)
      const buffer = audio.createBuffer(1, samples.length, audio.sampleRate)
      buffer.copyToChannel(samples, 0)
      const source = (this.source = audio.createBufferSource())
      source.buffer = buffer
      source.connect(audio.destination)
      onPlay(i + 1, buffer.duration, protocol)
      await new Promise(resolve => {
        source.onended = resolve
        source.start()
      })
      await new Promise(resolve => setTimeout(resolve, PAUSE_MS))
    }
  }

  stop() {
    this.stopped = true
    this.source?.stop()
  }
}

// Porta l'audio a 48 kHz in modo continuo. ggwave saprebbe farlo da sola, ma a blocchi piccoli perde il segnale.
const WORKLET = `registerProcessor('tap', class extends AudioWorkletProcessor {
  buffer = new Float32Array(${FRAME}); used = 0; last = 0; at = 0
  process([[input]]) {
    const step = sampleRate / ${CODEC_RATE}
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

/** Ascolta dal microfono i codici inviati da un altro telefono. */
export class Listener {
  private stream?: MediaStream
  private nodes: AudioNode[] = []
  private stopped = false

  async start(onCode: (code: number[]) => void, onLevel: (level: number) => void) {
    const audio = unlockAudio('listen')
    // I filtri pensati per la voce cancellerebbero il segnale.
    const stream = await navigator.mediaDevices.getUserMedia({
      video: false,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    this.stream = stream
    if (this.stopped) return this.stop()
    worklet ??= audio.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))
    const [{ gg, instance }] = await Promise.all([loadCodec(audio.sampleRate), worklet])
    if (this.stopped) return
    const source = audio.createMediaStreamSource(stream)
    const tap = new AudioWorkletNode(audio, 'tap')
    tap.port.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer>>) => {
      if (this.stopped) return
      onLevel(Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length))
      const found = gg.decode(instance, new Int8Array(data.buffer))
      if (found.length) onCode([...new Uint8Array(new Int8Array(found).buffer)])
    }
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
