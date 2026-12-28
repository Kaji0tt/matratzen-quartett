import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { catalogueKey } from '@/lib/catalogue'
import { claimReward, GameApiError } from '@/lib/game-api'
import { readPendingRewards, removePendingReward } from '@/lib/pending-rewards'
import { useAuthStore } from '@/store/auth-store'
import { useUnlockStore } from '@/store/unlock-store'

/** After signing in, hands out the cards for games this browser finished as a guest and opens them. */
export function usePendingRewards() {
  const userId = useAuthStore((state) => state.profile?.id)
  const signedIn = useAuthStore((state) => !!state.user && !state.isLoading)
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!signedIn || !userId) return
    let active = true
    const claimAll = async () => {
      let received = 0
      for (const { code, gameId } of readPendingRewards()) {
        if (!active) return
        try {
          const { card } = await claimReward(code, gameId)
          removePendingReward(gameId)
          if (!card) continue
          useUnlockStore.getState().add({ gameId, userId, card })
          received += 1
        } catch (error) {
          // 409: expired or already taken by another account. Anything else is tried again next time.
          if (error instanceof GameApiError && error.status === 409) removePendingReward(gameId)
          else console.error('Karte', error)
        }
      }
      if (received === 0) return
      void queryClient.invalidateQueries({ queryKey: catalogueKey(userId) })
      if (active) useUnlockStore.getState().show(userId)
    }
    void claimAll()
    return () => { active = false }
  }, [signedIn, userId, queryClient])
}
