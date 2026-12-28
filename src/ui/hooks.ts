import { useEffect, useRef, useSyncExternalStore } from 'react'
import { log } from '../net/log'
import type { Table } from '../net/table'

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
