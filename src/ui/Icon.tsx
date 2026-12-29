const SHAPES = {
  people: (
    <>
      <circle cx="8.5" cy="7.2" r="3.8" />
      <path d="M1.2 20c0-4.6 3-7.4 7.3-7.4s7.3 2.8 7.3 7.4z" />
      <circle cx="17" cy="8.4" r="3" />
      <path d="M17.8 20h5.2c0-3.9-2.3-6.4-5.8-6.4-.8 0-1.5.1-2.2.4 1.7 1.4 2.7 3.5 2.8 6z" />
    </>
  ),
  check: <path className="stroke" strokeWidth="3.6" d="M4 12.8l5.2 5.2L20 6.6" />,
  qr: (
    <>
      <path fillRule="evenodd" d="M2 2h9v9H2zM5 5v3h3V5zM13 2h9v9h-9zM16 5v3h3V5zM2 13h9v9H2zM5 16v3h3v-3z" />
      <path d="M13 13h4v4h-4zM18 18h4v4h-4zM18 13h4v3h-4zM13 19h3v3h-3z" />
    </>
  ),
  sound: (
    <>
      <path d="M2 8.5h4.5L13 3v18l-6.5-5.5H2z" />
      <path className="stroke" strokeWidth="2.6" d="M16.5 8.5a5 5 0 0 1 0 7M19.4 5.5a9.2 9.2 0 0 1 0 13" />
    </>
  ),
  mic: (
    <>
      <rect x="8.6" y="1.8" width="6.8" height="12.4" rx="3.4" />
      <path className="stroke" strokeWidth="2.4" d="M4.8 11.2a7.2 7.2 0 0 0 14.4 0M12 18.6V22" />
    </>
  ),
}

export function Icon({ name }: { name: keyof typeof SHAPES }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {SHAPES[name]}
    </svg>
  )
}

export function Dots({ label }: { label: string }) {
  return (
    <span className="dots" role="img" aria-label={label}>
      <i />
      <i />
      <i />
    </span>
  )
}
