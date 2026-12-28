import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { catalogueKey } from '@/lib/catalogue'
import { claimReward } from '@/lib/game-api'
import { cardsForMatch } from '@/lib/game-config'
import type { PublicGame } from '@/lib/game-protocol'
import { addPendingReward } from '@/lib/pending-rewards'
import { useAuthStore } from '@/store/auth-store'
import { useUnlockStore } from '@/store/unlock-store'

/** guest: earned, but only handed out once the player has an account. */
export type MatchCardsState = 'pending' | 'credited' | 'guest' | 'failed'

/** Fetches the cards for a finished multiplayer game; the server hands them out only once. */
export function useMatchCards(code: string, game: PublicGame, me: string) {
  const userId = useAuthStore((state) => state.user?.id)
  const isLoading = useAuthStore((state) => state.isLoading)
  const addUnlock = useUnlockStore((state) => state.add)
  const queryClient = useQueryClient()
  const [state, setState] = useState<MatchCardsState>('pending')
  /** Cards waiting for an account, this game included. */
  const [waiting, setWaiting] = useState(0)
  const [attempt, setAttempt] = useState(0)

  const gameId = game.id ?? null
  const eligible = gameId !== null && game.seats.includes(me)
  const count = cardsForMatch(game.winners, me)

  useEffect(() => {
    if (!eligible || !gameId || isLoading) return
    if (!userId) {
      setWaiting(addPendingReward({ code, gameId, count }))
      setState('guest')
      return
    }
    let active = true
    setState('pending')
    claimReward(code, gameId).then(({ cards }) => {
      addUnlock(gameId, userId, cards)
      void queryClient.invalidateQueries({ queryKey: catalogueKey(userId) })
      if (active) setState('credited')
    }).catch((error: unknown) => {
      console.error('Karten', error)
      if (active) setState('failed')
    })
    return () => { active = false }
  }, [eligible, gameId, isLoading, userId, code, count, addUnlock, queryClient, attempt])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  return eligible ? { state, count, waiting, retry } : null
}
