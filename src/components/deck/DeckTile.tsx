import { Check, Info } from 'lucide-react'
import { describeCondition } from '@/lib/card-condition'
import { cardStrength } from '@/lib/deck'
import type { Card } from '@/types'

/** One card to tap in or out, with its own button for the details. */
export function DeckTile({ card, chosen, blocked, tag, onTap, onInfo }: {
  card: Card
  chosen: boolean
  blocked: boolean
  /** Extra label on the picture, also read out. */
  tag?: { text: string; className?: string }
  onTap: () => void
  /** Without it there is no details button. */
  onInfo?: () => void
}) {
  const strength = Math.round(cardStrength(card))
  const condition = describeCondition(card)
  return (
    <li className={`deck-card street-card--${card.rarity}${chosen ? ' is-chosen' : blocked ? ' is-blocked' : ''}`}>
      <button type="button" className="deck-card__pick" aria-pressed={chosen} onClick={onTap}
        aria-label={`${card.name}, Stärke ${strength}, ${tag ? `${tag.text}, ` : ''}${chosen ? 'herausnehmen' : 'hinzufügen'}`}>
        <img src={card.image_url || '/art/street-mattress.svg'} alt="" loading="lazy" />
        <span className="deck-card__name">{card.name}</span>
        <span className="deck-card__facts"><b>{strength}</b>{condition && <span className={condition.tier ? `condition-chip condition-chip--${condition.tier}` : undefined}>{condition.code}</span>}</span>
        {tag && <span className={`deck-card__tag ${tag.className ?? ''}`} aria-hidden="true">{tag.text}</span>}
        {chosen && <span className="deck-card__check" aria-hidden="true"><Check /></span>}
      </button>
      {onInfo && <button type="button" className="deck-card__info" aria-label={`${card.name}: Details ansehen`} onClick={onInfo}><Info aria-hidden="true" /></button>}
    </li>
  )
}
