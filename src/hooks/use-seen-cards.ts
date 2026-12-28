import { useEffect, useState } from 'react'
import type { Card } from '@/types'

/** How long Röntgenblick is announced before the cards turn over. */
const XRAY_SHOW_MS = 1_500

/** Röntgenblick: first the announcement, then the others' cards. Once a value is announced nothing is held back. */
export function useSeenCards(seen: Record<string, Card> | null, round: number, choosing: boolean) {
  const [openRound, setOpenRound] = useState<number | null>(null)
  const lucky = seen !== null
  useEffect(() => {
    if (!lucky) return
    const timer = window.setTimeout(() => setOpenRound(round), XRAY_SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [lucky, round])
  const announcing = lucky && choosing && openRound !== round
  return { announcing, seen: announcing ? null : seen }
}
