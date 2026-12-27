import { Button } from '@/components/ui/button'
import { describeBand, fitStats, statsFit } from '@/lib/card-balance'
import { getRarityLabel } from '@/lib/utils'
import type { CardStats, Rarity } from '@/types'

/** Whether the values fit the rarity, with a button that moves them into its range. */
export function BalanceStatus({ stats, rarity, onFit }: { stats: CardStats; rarity: Rarity; onFit: (stats: CardStats) => void }) {
  const fits = statsFit(stats, rarity)
  const values = Object.values(stats)
  return (
    <div role="status" className={fits ? 'text-sm text-muted-foreground' : 'space-y-2 text-sm text-red-300'}>
      <p>{getRarityLabel(rarity)}: {describeBand(rarity)}. Aktuell: {Math.max(...values)} und {values.reduce((sum, value) => sum + value, 0)}.</p>
      {!fits && <Button type="button" variant="outline" onClick={() => onFit(fitStats(stats, rarity))}>Werte anpassen</Button>}
    </div>
  )
}
