import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from '@/hooks/use-toast'
import { claimReward, GameApiError } from '@/lib/game-api'
import { readPendingRewards, removePendingReward } from '@/lib/pending-rewards'
import { formatCurrency } from '@/lib/rewards'
import { useAuthStore } from '@/store/auth-store'

/** After signing in, credits the games this browser finished as a guest. */
export function usePendingRewards() {
  const userId = useAuthStore((state) => state.profile?.id)
  const signedIn = useAuthStore((state) => !!state.user && !state.isLoading)
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!signedIn || !userId) return
    let active = true
    const claimAll = async () => {
      let total = 0
      for (const { code, gameId } of readPendingRewards()) {
        if (!active) return
        try {
          const { amount, coins } = await claimReward(code, gameId)
          removePendingReward(gameId)
          total += amount
          const { profile, setProfile } = useAuthStore.getState()
          if (profile && profile.id === userId) setProfile({ ...profile, coins })
        } catch (error) {
          // 409: expired or already taken by another account. Anything else is tried again next time.
          if (error instanceof GameApiError && error.status === 409) removePendingReward(gameId)
          else console.error('Belohnung', error)
        }
      }
      if (total === 0) return
      void queryClient.invalidateQueries({ queryKey: ['booster-balance', userId] })
      toast({ title: `${formatCurrency(total)} gutgeschrieben`, description: 'Deine Belohnung aus den Spielen als Gast.' })
    }
    void claimAll()
    return () => { active = false }
  }, [signedIn, userId, queryClient])
}
