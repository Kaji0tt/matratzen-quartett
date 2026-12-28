import { AUGMENT_NAMES } from '@/lib/augment-texts'
import { FAVORITE_BONUS, LAST_SHEET_BONUS, LAST_SHEET_CARDS, stacksOf, type AugmentId, type PickedAugment } from '@/lib/augments'
import { STAT_KEYS, type StatKey } from '@/lib/quartett-engine'
import { SPECIAL_NAMES } from '@/lib/special-texts'
import type { PlayedSpecial, SpecialId } from '@/lib/specials'
import type { Card } from '@/types'

/** One reason why a card counts more or less than printed on it. */
export type BonusSource = { name: string; text: string } & ({ augment: AugmentId } | { special: SpecialId })

const signed = (points: number) => points < 0 ? `−${-points}` : `+${points}`

/**
 * Everything that changes a card's values, with its source. With `stat` only what counts for that value,
 * without it what the card has altogether. `cards` counts the player's pile including this card.
 */
export function bonusSources(
  card: Card, stat: StatKey | null, { augments, cards, played }: { augments?: readonly PickedAugment[]; cards: number; played?: PlayedSpecial | null },
): BonusSource[] {
  const points: Partial<Record<AugmentId, number>> = {}
  for (const id of ['fresh', 'memory', 'bugs'] as const) {
    const bonus = card.game_bonuses?.[id]
    if (bonus) points[id] = stat ? bonus[stat] : STAT_KEYS.reduce((sum, key) => sum + bonus[key], 0)
  }
  points.favorite = (augments ?? []).filter((augment) => augment.id === 'favorite' && (!stat || augment.stat === stat)).length * FAVORITE_BONUS
  if (cards <= LAST_SHEET_CARDS) points.lastsheet = stacksOf(augments, 'lastsheet') * LAST_SHEET_BONUS
  const sources: BonusSource[] = (Object.entries(points) as [AugmentId, number][])
    .filter(([, value]) => value !== 0)
    .map(([augment, value]) => ({ augment, name: AUGMENT_NAMES[augment], text: signed(value) }))
  if (played?.special === 'junk' && (!stat || played.stat === stat)) sources.push({ special: 'junk', name: SPECIAL_NAMES.junk, text: signed(played.amount ?? 0) })
  if (played?.special === 'shot') sources.push({ special: 'shot', name: SPECIAL_NAMES.shot, text: '×2' })
  return sources
}
