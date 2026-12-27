import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { claimReward } from '@/lib/game-api'
import type { PublicGame } from '@/lib/game-protocol'
import { addPendingReward } from '@/lib/pending-rewards'
import { MATCH_REWARDS, matchResult } from '@/lib/rewards'
import { useAuthStore } from '@/store/auth-store'

/** guest: earned, but only credited once the player has an account. */
export type RewardState = 'pending' | 'credited' | 'guest' | 'failed'

/** Credits a finished multiplayer game to the account; the server pays each game only once. */
export function useGameReward(code: string, game: PublicGame, me: string) {
  const userId = useAuthStore((state) => state.user?.id)
  const isLoading = useAuthStore((state) => state.isLoading)
  const queryClient = useQueryClient()
  const [state, setState] = useState<RewardState>('pending')
  /** Everything waiting for an account, this game included. */
  const [waiting, setWaiting] = useState(0)
  const [attempt, setAttempt] = useState(0)

  const gameId = game.id ?? null
  const amount = MATCH_REWARDS[matchResult(game.winners, me)]
  const eligible = gameId !== null && game.seats.includes(me)

  useEffect(() => {
    if (!eligible || !gameId || isLoading) return
    if (!userId) {
      setWaiting(addPendingReward({ code, gameId, amount }).reduce((sum, entry) => sum + entry.amount, 0))
      setState('guest')
      return
    }
    let active = true
    setState('pending')
    claimReward(code, gameId).then(({ coins }) => {
      const { profile, setProfile } = useAuthStore.getState()
      if (profile && profile.id === userId) setProfile({ ...profile, coins })
      void queryClient.invalidateQueries({ queryKey: ['booster-balance', userId] })
      if (active) setState('credited')
    }).catch((error: unknown) => {
      console.error('Belohnung', error)
      if (active) setState('failed')
    })
    return () => { active = false }
  }, [eligible, gameId, isLoading, userId, code, amount, queryClient, attempt])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  return eligible ? { amount, state, waiting, retry } : null
}
