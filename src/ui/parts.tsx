import { useEffect, useRef, type ReactNode } from 'react'
import type { BlackCard, WhiteCard } from '../game/types'
import { fill } from './fill'

export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`screen ${className}`}>{children}</main>
}

type Look = 'ink' | 'paper' | 'line' | 'danger' | 'plain'
export function Button(props: { children: ReactNode; onClick(): void; look?: Look; disabled?: boolean }) {
  return (
    <button type="button" className={`button ${props.look ?? 'ink'}`} disabled={props.disabled} onClick={props.onClick}>
      {props.children}
    </button>
  )
}

export function Black({ card, cards = [] }: { card: BlackCard; cards?: WhiteCard[] }) {
  return (
    <div className="black">
      {fill(card, cards).map((piece, i) =>
        'text' in piece ? piece.text : piece.answer === null ? <span key={i} className="blank" aria-label="spazio vuoto" /> : <u key={i}>{piece.answer}</u>,
      )}
    </div>
  )
}

export function Row({ name, detail, status }: { name: string; detail?: string; status?: string }) {
  return (
    <>
      <span className="row-name">
        <span>{name}</span>
        {detail && <small>{detail}</small>}
      </span>
      <span className="row-status">{status}</span>
    </>
  )
}

/** Pannello che sale dal basso. Si chiude anche toccando fuori. */
export function Sheet({ title, text, children, onClose }: { title: string; text?: string; children: ReactNode; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current!.showModal(), [])
  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-label={title}
      onCancel={onClose}
      onClick={event => event.target === dialog.current && onClose()}
    >
      <div>
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        {children}
      </div>
    </dialog>
  )
}
