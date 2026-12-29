import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { log } from '../net/log'
import type { Table } from '../net/table'
import { enter, flip, wait } from './motion'

/** Ridisegna a ogni cambiamento del tavolo. */
export function useTable(table: Table) {
  useSyncExternalStore(table.subscribe, table.snapshot)
}

/** Durante la partita lo schermo resta acceso, dove il browser lo permette. */
export function useAwake(active: boolean) {
  useEffect(() => {
    if (!active) return
    let lock: WakeLockSentinel | undefined
    let ended = false
    const keep = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        lock = await navigator.wakeLock?.request('screen')
        if (ended) void lock?.release()
      } catch {
        log('Il telefono non permette di tenere acceso lo schermo')
      }
    }
    void keep()
    document.addEventListener('visibilitychange', keep)
    return () => {
      ended = true
      document.removeEventListener('visibilitychange', keep)
      void lock?.release()
    }
  }, [active])
}

/** Il tasto Indietro non fa uscire per sbaglio dalla pagina: bisognerebbe ricollegarsi. */
export function useBack(active: boolean, onBack: () => void) {
  const latest = useRef(onBack)
  latest.current = onBack
  useEffect(() => {
    if (!active) return
    history.pushState(null, '')
    const back = () => {
      history.pushState(null, '')
      latest.current()
    }
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [active])
}

/** Rimpicciolisce il testo finché sta nella sua carta. */
export function useFit(ref: RefObject<HTMLElement | null>, text: string, smallest = 12) {
  useLayoutEffect(() => {
    const element = ref.current!
    const fit = () => {
      element.style.fontSize = ''
      for (let size = parseFloat(getComputedStyle(element).fontSize); element.scrollHeight > element.clientHeight + 1 && size > smallest; size -= 0.5)
        element.style.fontSize = `${size}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, text, smallest])
}

/** La carta nera del turno arriva coperta e si gira. Vero finché è coperta. */
export function useDealt(ref: RefObject<HTMLElement | null>, isNew = true): boolean {
  const [isBack, setBack] = useState(isNew)
  useEffect(() => {
    const card = ref.current
    if (!isNew || !card) return
    void (async () => {
      await enter(card, [{ transform: 'translateY(-130%) rotate(-7deg)' }, { transform: 'none' }], 420)
      await wait(350)
      await flip(card, () => flushSync(() => setBack(false)))
    })()
  }, []) // solo all'arrivo
  return isBack
}
