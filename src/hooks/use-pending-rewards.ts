import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from '@/hooks/use-toast'
import { catalogueKey } from '@/lib/catalogue'
import { claimReward, GameApiError, openGuestReward } from '@/lib/game-api'
import { readPendingRewards, removePendingReward, storeGuestCards } from '@/lib/pending-rewards'
import { useAuthStore } from '@/store/auth-store'
import { GUEST, useUnlockStore } from '@/store/unlock-store'

/**
 * After signing in, moves the cards this browser collected as a guest to the account. While nobody is
 * signed in, fetches the cards of games that are still missing theirs.
 */
export function usePendingRewards() {
  const userId = useAuthStore((state) => state.profile?.id)
  const user = useAuthStore((state) => state.user)
  const isLoading = useAuthStore((state) => state.isLoading)
  const signedIn = !!user
  const queryClient = useQueryClient()

  useEffect(() => {
    if (isLoading || (signedIn && !userId)) return
    const owner = signedIn ? userId! : GUEST
    let active = true
    const fetchAll = async () => {
      let received = 0
      for (const { code, gameId, cards: opened } of readPendingRewards()) {
        if (!active) return
        if (!signedIn && opened) continue
        try {
          const { cards } = signedIn ? await claimReward(code, gameId) : await openGuestReward(code, gameId)
          if (signedIn) removePendingReward(gameId)
          else storeGuestCards(gameId, cards)
          useUnlockStore.getState().add(gameId, owner, cards)
          received += cards.length
        } catch (error) {
          // 409: expired or already taken by another account. Anything else is tried again next time.
          if (error instanceof GameApiError && error.status === 409) removePendingReward(gameId)
          else console.error('Karten', error)
        }
      }
      if (received === 0) return
      void queryClient.invalidateQueries({ queryKey: catalogueKey(signedIn ? userId : undefined) })
      if (!active || !signedIn) return
      toast({ title: received === 1 ? 'Deine Karte gehört jetzt zu deinem Profil' : `Deine ${received} Karten gehören jetzt zu deinem Profil` })
      useUnlockStore.getState().show(owner)
    }
    void fetchAll()
    return () => { active = false }
  }, [signedIn, isLoading, userId, queryClient])
}
