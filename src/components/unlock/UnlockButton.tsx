import { ChevronRight, Crown } from 'lucide-react'
import { useAuthStore } from '@/store/auth-store'
import { GUEST, useUnlockStore } from '@/store/unlock-store'

/** Offers the cards that are still face down; nothing when there are none. */
export function UnlockButton({ large = false }: { large?: boolean }) {
  const userId = useAuthStore((state) => state.user?.id ?? (state.isLoading ? undefined : GUEST))
  const count = useUnlockStore((state) => state.waiting.filter((unlock) => unlock.userId === userId).length)
  const show = useUnlockStore((state) => state.show)
  if (!userId || count === 0) return null
  return (
    <button type="button" className={`unlock-button${large ? ' unlock-button--large' : ''}`} onClick={() => show(userId)}>
      <span className="unlock-button__card" aria-hidden="true"><Crown /></span>
      <span className="unlock-button__text">
        <strong>{count === 1 ? 'Neue Karte freigeschaltet' : `${count} neue Karten freigeschaltet`}</strong>
        <small>Zum Aufdecken tippen</small>
      </span>
      <ChevronRight aria-hidden="true" />
    </button>
  )
}
