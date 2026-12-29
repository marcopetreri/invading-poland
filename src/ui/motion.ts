// Le animazioni che il CSS non sa fare da solo: girare una carta a metà strada, o farla volare su un'altra.

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const FADE: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }]

/** "Riduci movimento" attivo sul telefono: restano solo dissolvenze. */
const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

async function run(element: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
  // Se l'elemento sparisce nel frattempo, l'animazione viene annullata: non è un errore.
  await element.animate(frames, options).finished.catch(() => {})
}

export const enter = (element: Element, frames: Keyframe[], duration: number) =>
  run(element, isCalm() ? FADE : frames, { duration: isCalm() ? 200 : duration, easing: EASE })

/** Gira una carta. A metà giro, quando è di taglio, `change` ne cambia il contenuto. */
export async function flip(element: Element, change: () => void) {
  if (isCalm()) {
    change()
    return run(element, FADE, { duration: 200 })
  }
  const turn = (from: number, to: number) => [from, to].map(angle => ({ transform: `perspective(800px) rotateY(${angle}deg)` }))
  await run(element, turn(0, 90), { duration: 170, easing: 'ease-in' })
  change()
  await run(element, turn(-90, 0), { duration: 260, easing: 'ease-out' })
}

/** Fa volare delle copie delle carte `from` fin sopra `to`, una dopo l'altra. */
export async function fly(from: Element[], to: Element) {
  if (isCalm()) return
  const target = to.getBoundingClientRect()
  await Promise.all(
    from.map(async (card, i) => {
      const { left, top, width, height } = card.getBoundingClientRect()
      const copy = card.cloneNode(true) as HTMLElement
      copy.classList.add('fly')
      copy.removeAttribute('aria-pressed')
      copy.setAttribute('aria-hidden', 'true')
      Object.assign(copy.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })
      document.body.append(copy)
      const there = `translate(${target.left + target.width / 2 - left - width / 2}px, ${target.top + target.height / 2 - top - height / 2}px) rotate(-5deg)`
      await run(
        copy,
        [{ transform: 'none' }, { transform: `${there} scale(0.9)`, opacity: 1, offset: 0.8 }, { transform: `${there} scale(0.6)`, opacity: 0 }],
        { duration: 450, delay: i * 90, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' },
      )
      copy.remove()
    }),
  )
}
