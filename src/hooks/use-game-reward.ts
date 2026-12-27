import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { claimReward } from '@/lib/game-api'
import type { PublicGame } from '@/lib/game-protocol'
import { MATCH_REWARDS, matchResult } from '@/lib/rewards'
import { useAuthStore } from '@/store/auth-store'
import { useDemoGameStore } from '@/store/demo-game-store'

export type RewardState = 'pending' | 'credited' | 'failed'

/**
 * Pays out a finished multiplayer game once: accounts through the server, guests into the
 * balance kept in this browser. Repeating it is safe on both sides.
 */
export function useGameReward(code: string, game: PublicGame, me: string) {
  const userId = useAuthStore((state) => state.user?.id)
  const isLoading = useAuthStore((state) => state.isLoading)
  const creditGame = useDemoGameStore((state) => state.creditGame)
  const queryClient = useQueryClient()
  const [state, setState] = useState<RewardState>('pending')
  const [attempt, setAttempt] = useState(0)

  const gameId = game.id ?? null
  const result = matchResult(game.winners, me)
  const eligible = gameId !== null && game.seats.includes(me)

  useEffect(() => {
    if (!eligible || !gameId || isLoading) return
    let active = true
    const pay = async () => {
      setState('pending')
      try {
        if (userId) {
          const { coins } = await claimReward(code, gameId)
          const { profile, setProfile } = useAuthStore.getState()
          if (profile && profile.id === userId) setProfile({ ...profile, coins })
          void queryClient.invalidateQueries({ queryKey: ['booster-balance', userId] })
        } else {
          creditGame(gameId, result)
        }
        if (active) setState('credited')
      } catch (error) {
        console.error('Belohnung', error)
        if (active) setState('failed')
      }
    }
    void pay()
    return () => { active = false }
  }, [eligible, gameId, isLoading, userId, code, result, creditGame, queryClient, attempt])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  return eligible ? { amount: MATCH_REWARDS[result], state, retry } : null
}
