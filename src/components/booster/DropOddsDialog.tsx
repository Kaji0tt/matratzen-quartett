import { Info } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { cardOdds, formatOdds, guaranteedRarity, packOdds, RARITY_ORDER } from '@/lib/booster-odds'
import { getRarityColor, getRarityLabel } from '@/lib/utils'
import type { BoosterPack } from '@/types'

function OddsTable({ packs, activeId, caption, value }: {
  packs: BoosterPack[]
  activeId?: string
  caption: string
  value: (pack: BoosterPack, rarity: typeof RARITY_ORDER[number]) => string
}) {
  return (
    <table className="drop-odds__table">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <td />
          {packs.map((pack) => (
            <th key={pack.id} scope="col" className={pack.id === activeId ? 'is-active' : undefined}>
              {pack.name.replace(' Pack', '')}<small>{pack.card_count} Karten</small>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {RARITY_ORDER.map((rarity) => (
          <tr key={rarity}>
            <th scope="row" className={getRarityColor(rarity)}>{getRarityLabel(rarity)}</th>
            {packs.map((pack) => <td key={pack.id} className={pack.id === activeId ? 'is-active' : undefined}>{value(pack, rarity)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The "i" next to the packs: every chance, calculated from the weights the packs are drawn with. */
export function DropOddsDialog({ packs, activeId }: { packs: BoosterPack[]; activeId?: string }) {
  const guaranteed = packs.filter((pack) => guaranteedRarity(pack) !== 'common')
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="booster-info" aria-label="Drop-Chancen ansehen" title="Drop-Chancen"><Info aria-hidden="true" /></button>
      </DialogTrigger>
      <DialogContent className="drop-odds">
        <DialogTitle className="drop-odds__title">Drop-Chancen</DialogTitle>
        <DialogDescription className="sr-only">Wie wahrscheinlich jede Seltenheit in den Booster-Packs ist.</DialogDescription>
        <OddsTable packs={packs} activeId={activeId} caption="Pro Karte" value={(pack, rarity) => formatOdds(cardOdds(pack.rarity_weights)[rarity])} />
        <OddsTable packs={packs} activeId={activeId} caption="Mindestens eine im Pack" value={(pack, rarity) => {
          const chance = packOdds(pack, rarity)
          // Rounding must not promise a certainty that does not exist.
          return chance > .99 && chance < 1 ? '> 99 %' : formatOdds(chance, 0)
        }} />
        {guaranteed.map((pack) => {
          const min = guaranteedRarity(pack)
          const odds = cardOdds(pack.rarity_weights, min)
          return (
            <p key={pack.id} className="drop-odds__note">
              <b>{pack.name}:</b> Eine Karte ist garantiert mindestens „{getRarityLabel(min)}“
              ({RARITY_ORDER.filter((rarity) => odds[rarity] > 0).map((rarity) => `${getRarityLabel(rarity)} ${formatOdds(odds[rarity], 0)}`).join(', ')}).
            </p>
          )
        })}
        <p className="drop-odds__note">Innerhalb einer Seltenheit ist jedes Motiv gleich wahrscheinlich.</p>
      </DialogContent>
    </Dialog>
  )
}
