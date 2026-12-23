import { useEffect, useRef, useState } from 'react'
import { REVEAL_MS } from '@/lib/quartett-engine'

/** flip: cards turn over · clash: values collide · result: the trick is decided. */
export type RevealStage = 'flip' | 'clash' | 'result'

const CLASH_AT_MS = 800
const RESULT_AT_MS = 1_250

/**
 * Splits the server's reveal phase into its animation steps. Purely visual: the outcome
 * is already known. Late arrivals jump straight to the step that is due.
 */
export function useRevealStage(revealEndsAt: number | null, clockOffset: number): RevealStage {
  const [current, setCurrent] = useState<{ endsAt: number | null; stage: RevealStage }>({ endsAt: null, stage: 'flip' })
  const offsetRef = useRef(clockOffset)
  useEffect(() => { offsetRef.current = clockOffset }, [clockOffset])

  useEffect(() => {
    if (revealEndsAt === null) return
    const elapsed = Date.now() + offsetRef.current - (revealEndsAt - REVEAL_MS)
    const show = (stage: RevealStage) => setCurrent({ endsAt: revealEndsAt, stage })
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timers = [window.setTimeout(() => show('result'), still ? 0 : Math.max(0, RESULT_AT_MS - elapsed))]
    if (!still && elapsed < RESULT_AT_MS) timers.push(window.setTimeout(() => show('clash'), Math.max(0, CLASH_AT_MS - elapsed)))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [revealEndsAt])

  return revealEndsAt !== null && current.endsAt === revealEndsAt ? current.stage : 'flip'
}
