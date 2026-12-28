import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { catalogueKey } from '@/lib/catalogue'
import { claimReward, GameApiError, openGuestReward } from '@/lib/game-api'
import { cardsForMatch } from '@/lib/game-config'
import type { PublicGame } from '@/lib/game-protocol'
import { addPendingReward, removePendingReward, storeGuestCards } from '@/lib/pending-rewards'
import { useAuthStore } from '@/store/auth-store'
import { GUEST, useUnlockStore } from '@/store/unlock-store'

/** gone: the cards of this game are on an account that is no longer signed in here. */
export type MatchCardsState = 'pending' | 'credited' | 'gone' | 'failed'

/** Fetches the cards for a finished multiplayer game; the server hands them out only once. Guests keep theirs in this browser. */
export function useMatchCards(code: string, game: PublicGame, me: string) {
  const userId = useAuthStore((state) => state.user?.id)
  const isLoading = useAuthStore((state) => state.isLoading)
  const addUnlock = useUnlockStore((state) => state.add)
  const queryClient = useQueryClient()
  const [state, setState] = useState<MatchCardsState>('pending')
  const [attempt, setAttempt] = useState(0)

  const gameId = game.id ?? null
  const eligible = gameId !== null && game.seats.includes(me)
  const count = cardsForMatch(game.winners, me)

  useEffect(() => {
    if (!eligible || !gameId || isLoading) return
    // Remembered first, so a failed request is made up for on the next visit.
    if (!userId) addPendingReward({ code, gameId })
    let active = true
    setState('pending')
    const request = userId ? claimReward(code, gameId) : openGuestReward(code, gameId)
    request.then(({ cards }) => {
      if (!userId) storeGuestCards(gameId, cards)
      addUnlock(gameId, userId ?? GUEST, cards)
      void queryClient.invalidateQueries({ queryKey: catalogueKey(userId) })
      if (active) setState('credited')
    }).catch((error: unknown) => {
      const gone = !userId && error instanceof GameApiError && error.status === 409
      if (gone) removePendingReward(gameId)
      else console.error('Karten', error)
      if (active) setState(gone ? 'gone' : 'failed')
    })
    return () => { active = false }
  }, [eligible, gameId, isLoading, userId, code, addUnlock, queryClient, attempt])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  return eligible && state !== 'gone' ? { state, count, retry } : null
}
