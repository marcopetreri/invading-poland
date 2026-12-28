import type { Me } from '../net/table'

const SAVED = 'giocatore'

/** Chi sono, su questo telefono. L'identificativo resta lo stesso, così si rientra con le proprie carte. */
export function loadMe(): Me {
  try {
    const { key, name } = JSON.parse(localStorage.getItem(SAVED) ?? 'null')
    if (typeof key === 'string' && typeof name === 'string') return { key, name }
  } catch {
    // mai salvato, o illeggibile
  }
  return { key: crypto.randomUUID(), name: '' }
}

export function saveMe(me: Me) {
  localStorage.setItem(SAVED, JSON.stringify(me))
}
