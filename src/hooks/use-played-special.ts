import { useEffect, useRef, useState } from 'react'
import { SPECIAL_SHOW_MS, type PlayedSpecial } from '@/lib/specials'

/**
 * The Special Action whose animation is due. The server gives each one its own time slot,
 * so everyone sees them one after the other and before the cards turn over.
 */
export function usePlayedSpecial(played: readonly PlayedSpecial[], clockOffset: number): PlayedSpecial | null {
  const [showing, setShowing] = useState<number | null>(null)
  const offsetRef = useRef(clockOffset)
  useEffect(() => { offsetRef.current = clockOffset }, [clockOffset])

  const slots = played.map((entry) => entry.showAt).join()
  useEffect(() => {
    const now = Date.now() + offsetRef.current
    const timers = (slots ? slots.split(',').map(Number) : []).flatMap((showAt) => {
      const end = showAt + SPECIAL_SHOW_MS - now
      if (end <= 0) return []
      return [
        window.setTimeout(() => setShowing(showAt), Math.max(0, showAt - now)),
        window.setTimeout(() => setShowing((current) => current === showAt ? null : current), end),
      ]
    })
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [slots])

  return played.find((entry) => entry.showAt === showing) ?? null
}
