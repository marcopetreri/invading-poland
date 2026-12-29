/** Perché due telefoni non si collegano. */
export type Problem =
  /** Si sono scambiati i dati ma non si raggiungono: quasi sempre manca un permesso, o il Wi-Fi è diverso. */
  | { kind: 'network' }
  | { kind: 'denied'; what: 'Fotocamera' | 'Microfono' }
  | { kind: 'other'; title: string; text: string }

/** Restituisce null se la richiesta è stata sostituita da un'altra: non è un problema. */
export function captureProblem(error: unknown, what: 'Fotocamera' | 'Microfono'): Problem | null {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'AbortError') return null
  if (name === 'NotAllowedError') return { kind: 'denied', what }
  const text =
    name === 'NotFoundError' || name === 'OverconstrainedError' ? 'Non risulta su questo telefono.'
    : name === 'NotReadableError' ? 'È in uso in un’altra app. Chiudila e riprova.'
    : `Errore imprevisto: ${error}`
  return { kind: 'other', title: `${what} non disponibile`, text }
}

export function describeProblem(problem: Problem): string {
  if (problem.kind === 'network') return 'i telefoni non si raggiungono'
  return problem.kind === 'denied' ? `${problem.what}, permesso negato` : `${problem.title}. ${problem.text}`
}
