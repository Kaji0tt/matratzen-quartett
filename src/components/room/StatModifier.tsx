import { signedModifier } from '@/lib/card-condition'
import type { StatKey } from '@/lib/quartett-engine'
import type { Card } from '@/types'

/** What the card's condition and augments add to or take from a value. Shows nothing for ±0. */
export function StatModifier({ card, stat, bonus = 0 }: { card: Card | null; stat: StatKey; bonus?: number }) {
  const modifier = card ? (card.stat_modifiers?.[stat] ?? 0) + (card.game_bonus?.[stat] ?? 0) + bonus : 0
  if (modifier === 0) return null
  return <small className={`duel-modifier duel-modifier--${modifier > 0 ? 'up' : 'down'}`}>{signedModifier(modifier)}</small>
}
