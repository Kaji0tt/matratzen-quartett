import { useEffect, useRef, useState } from 'react'
import { REVEAL_MS } from '@/lib/quartett-engine'

/**
 * special: played Special Actions are still being shown · flip: cards turn over · clash: values collide ·
 * result: the trick is decided · unlock: new Special Actions are presented.
 */
export type RevealStage = 'special' | 'flip' | 'clash' | 'result' | 'unlock'

const CLASH_AT_MS = 800
const RESULT_AT_MS = 1_250
const UNLOCK_AT_MS = 2_500

/**
 * Splits the server's reveal phase into its animation steps. Purely visual: the outcome
 * is already known. Late arrivals jump straight to the step that is due.
 */
export function useRevealStage(
  revealEndsAt: number | null, clockOffset: number,
  { introMs = 0, revealMs = REVEAL_MS, unlocks = false }: { introMs?: number; revealMs?: number; unlocks?: boolean } = {},
): RevealStage {
  const [current, setCurrent] = useState<{ endsAt: number | null; stage: RevealStage }>({ endsAt: null, stage: 'flip' })
  const offsetRef = useRef(clockOffset)
  useEffect(() => { offsetRef.current = clockOffset }, [clockOffset])

  useEffect(() => {
    if (revealEndsAt === null) return
    const elapsed = Date.now() + offsetRef.current - (revealEndsAt - revealMs) - introMs
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const steps: [RevealStage, number][] = [
      ...(still ? [] : [['flip', 0], ['clash', CLASH_AT_MS]] satisfies [RevealStage, number][]),
      ['result', still ? 0 : RESULT_AT_MS],
      ...(unlocks ? [['unlock', UNLOCK_AT_MS]] satisfies [RevealStage, number][] : []),
    ]
    // Of the steps that are already due only the last one is shown.
    const due = steps.filter(([, at]) => at <= elapsed).length
    const timers = steps.slice(Math.max(0, due - 1)).map(([stage, at]) =>
      window.setTimeout(() => setCurrent({ endsAt: revealEndsAt, stage }), Math.max(0, at - elapsed)))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [revealEndsAt, introMs, revealMs, unlocks])

  return revealEndsAt !== null && current.endsAt === revealEndsAt ? current.stage : introMs > 0 ? 'special' : 'flip'
}
