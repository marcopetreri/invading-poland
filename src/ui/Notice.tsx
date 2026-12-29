import { useEffect, useState } from 'react'
import type { Table } from '../net/table'

const NOTICE_MS = 3500

/** Avviso breve, per esempio per una mossa non permessa. */
export function Notice({ table }: { table: Table }) {
  const { notice } = table
  const [hidden, setHidden] = useState(0)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setHidden(notice.id), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])
  if (!notice || notice.id <= hidden) return null
  return (
    <p className="toast" role="alert">
      {notice.text}
    </p>
  )
}
