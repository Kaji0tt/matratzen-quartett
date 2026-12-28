import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { catalogueKey } from '@/lib/catalogue'
import { claimReward } from '@/lib/game-api'
import type { PublicGame } from '@/lib/game-protocol'
import { addPendingReward } from '@/lib/pending-rewards'
import { useAuthStore } from '@/store/auth-store'
import { useUnlockStore } from '@/store/unlock-store'

/** guest: earned, but only handed out once the player has an account. */
export type MatchCardState = 'pending' | 'credited' | 'guest' | 'failed'

/** Fetches the card for a finished multiplayer game; the server hands out one per game. */
export function useMatchCard(code: string, game: PublicGame, me: string) {
  const userId = useAuthStore((state) => state.user?.id)
  const isLoading = useAuthStore((state) => state.isLoading)
  const addUnlock = useUnlockStore((state) => state.add)
  const queryClient = useQueryClient()
  const [state, setState] = useState<MatchCardState>('pending')
  /** Cards waiting for an account, this game included. */
  const [waiting, setWaiting] = useState(0)
  const [attempt, setAttempt] = useState(0)

  const gameId = game.id ?? null
  const eligible = gameId !== null && game.seats.includes(me)

  useEffect(() => {
    if (!eligible || !gameId || isLoading) return
    if (!userId) {
      setWaiting(addPendingReward({ code, gameId }).length)
      setState('guest')
      return
    }
    let active = true
    setState('pending')
    claimReward(code, gameId).then(({ card }) => {
      if (card) addUnlock({ gameId, userId, card })
      void queryClient.invalidateQueries({ queryKey: catalogueKey(userId) })
      if (active) setState('credited')
    }).catch((error: unknown) => {
      console.error('Karte', error)
      if (active) setState('failed')
    })
    return () => { active = false }
  }, [eligible, gameId, isLoading, userId, code, addUnlock, queryClient, attempt])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  return eligible ? { state, waiting, retry } : null
}
