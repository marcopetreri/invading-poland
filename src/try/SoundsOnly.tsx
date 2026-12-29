// Senza collegamento: un telefono suona, l'altro conta quanti suoni ha capito al primo ascolto.

import { useEffect, useRef, useState } from 'react'
import { log } from '../net/log'
import { captureProblem, describeProblem } from '../net/problem'
import { Microphone, Player, unlockAudio } from '../net/sound'
import { Ear } from '../net/sounds/listen'
import { render, SOUND_NAMES, type SoundName } from '../net/sounds/sounds'
import { Icon } from '../ui/Icon'
import { Button, Screen } from '../ui/parts'
import { Details } from '../ui/Permissions'
import { LABELS } from './labels'

const ROUNDS = 10
const PAUSE_MS = 1000
/** Diverso da quelli veri: qui non si collega nessuno. */
const SEED = -7

/** Un codice diverso per ogni volta, uguale sui due telefoni. */
function codeOf(round: number): number[] {
  let state = round + 1
  return Array.from({ length: 20 }, (_, i) => (i ? (state = Math.imul(state, 48271) % 2147483647) & 255 : round))
}
const isGenuine = (code: number[]) => code[0] < ROUNDS && codeOf(code[0]).every((byte, i) => byte === code[i])

type Mode = 'choose' | 'play' | 'listen'

export function SoundsOnly({ onBack }: { onBack(): void }) {
  const [sound, setSound] = useState<SoundName>('droid')
  const [mode, setMode] = useState<Mode>('choose')
  const start = (next: Mode) => () => {
    unlockAudio(next === 'listen' ? 'listen' : 'play')
    setMode(next)
  }
  const stop = () => setMode('choose')
  if (mode === 'play') return <Play sound={sound} onBack={stop} />
  if (mode === 'listen') return <Listen sound={sound} onBack={stop} />
  return (
    <Screen>
      <h1>Prova solo i suoni</h1>
      <p>Scegliete lo stesso suono su due telefoni. Uno ascolta, poi l’altro suona {ROUNDS} volte. Non serve il Wi-Fi.</p>
      <div className="modes" role="group" aria-label="Quale suono">
        {SOUND_NAMES.map(name => (
          <button key={name} type="button" aria-pressed={name === sound} onClick={() => setSound(name)}>
            {LABELS[name]}
          </button>
        ))}
      </div>
      <div className="grow" />
      <Button onClick={start('listen')}>1. Ascolta</Button>
      <Button look="paper" onClick={start('play')}>
        2. Suona {ROUNDS} volte
      </Button>
      <Button look="line" onClick={onBack}>
        Indietro
      </Button>
      <Details />
    </Screen>
  )
}

function Play({ sound, onBack }: { sound: SoundName; onBack(): void }) {
  const [round, setRound] = useState(0)
  const [isPlaying, setPlaying] = useState(false)
  useEffect(() => {
    const player = new Player()
    let isStopped = false
    void (async () => {
      for (let i = 0; i < ROUNDS && !isStopped; i++) {
        setRound(i + 1)
        setPlaying(true)
        await player.play(rate => render(sound, codeOf(i), SEED, rate))
        setPlaying(false)
        await new Promise(resolve => setTimeout(resolve, PAUSE_MS))
      }
      if (!isStopped) setRound(ROUNDS + 1)
    })()
    return () => {
      isStopped = true
      player.stop()
    }
  }, [sound])
  const isDone = round > ROUNDS
  return (
    <Screen>
      <div className="grow" />
      <div className={`speaker ${isPlaying ? 'on' : ''}`}>
        <Icon name="sound" />
      </div>
      <h1 className="center">{isDone ? 'Finito' : `${LABELS[sound]}, ${round} di ${ROUNDS}`}</h1>
      <p className="center">{isDone ? 'Guarda il risultato sull’altro telefono.' : 'Tieni il volume alto, come durante una partita.'}</p>
      <div className="grow" />
      <Button look="line" onClick={onBack}>
        Indietro
      </Button>
    </Screen>
  )
}

function Listen({ sound, onBack }: { sound: SoundName; onBack(): void }) {
  const [understood, setUnderstood] = useState<number[]>([])
  const [mic, setMic] = useState<'off' | 'waiting' | 'hearing' | 'understood'>('off')
  const [problem, setProblem] = useState('')
  const [attempt, setAttempt] = useState(0)
  const count = useRef(0)
  useEffect(() => {
    const microphone = new Microphone()
    count.current = 0
    setUnderstood([])
    let heardAt = 0
    const ear = new Ear(sound, [{ size: 20, seed: SEED }], {
      hearing: () => {
        heardAt = performance.now()
        setMic('hearing')
      },
      missed: () => {
        log(`${LABELS[sound]}: non capito`)
        setMic('waiting')
      },
      understood: code => {
        if (!isGenuine(code)) return log(`${LABELS[sound]}: codice sbagliato`)
        log(`${LABELS[sound]}: capito il numero ${code[0] + 1}${heardAt ? '' : ', senza accorgersi dell’inizio'}`)
        heardAt = 0
        setMic('understood')
        setUnderstood(all => (all.includes(code[0]) ? all : [...all, code[0]]))
      },
    })
    let isStopped = false
    microphone
      .start(samples => ear.push(samples))
      .then(() => setMic('waiting'))
      .catch(error => {
        const found = captureProblem(error, 'Microfono')
        if (found && !isStopped) setProblem(describeProblem(found))
      })
    return () => {
      isStopped = true
      microphone.stop()
    }
  }, [sound, attempt])
  return (
    <Screen>
      <h1>{LABELS[sound]}</h1>
      <p>{problem || 'Ora fai partire il suono sull’altro telefono.'}</p>
      <div className="score">
        <strong>{understood.length}</strong>
        <span>capiti su {ROUNDS}</span>
        <div className="mic" data-state={mic} role="img" aria-label="Microfono">
          <Icon name={mic === 'understood' ? 'check' : 'mic'} />
        </div>
      </div>
      <ol className="rounds" aria-hidden="true">
        {Array.from({ length: ROUNDS }, (_, i) => (
          <li key={i} className={understood.includes(i) ? 'on' : ''}>
            {i + 1}
          </li>
        ))}
      </ol>
      <div className="grow" />
      <Button onClick={() => setAttempt(attempt + 1)}>Ricomincia da zero</Button>
      <Button look="line" onClick={onBack}>
        Indietro
      </Button>
      <Details />
    </Screen>
  )
}
