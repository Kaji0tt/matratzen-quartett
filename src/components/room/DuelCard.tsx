import type { CSSProperties } from 'react'
import { CardFoil } from '@/components/cards/CardFoil'
import { MattressArt } from '@/components/room/play-art'
import { BonusSources } from '@/components/room/BonusSources'
import { SpecialEmblem } from '@/components/room/SpecialEmblem'
import type { BonusSource } from '@/lib/bonus-sources'
import { describeCondition, signedModifier } from '@/lib/card-condition'
import type { SpecialId } from '@/lib/specials'
import { getRarityLabel } from '@/lib/utils'
import type { Card } from '@/types'

export type DuelOutcome = 'win' | 'lose' | 'tie' | null

/** One card in the arena. Without `card` it lies face down. */
export function DuelCard({ card, side, value, outcome = null, clash = false, mood = null, special = null, seen = false, sources = [], onOpen }: {
  card: Card | null
  side: 'left' | 'right' | 'center'
  /** The compared value, shown once the cards collide. */
  value: number | null
  outcome?: DuelOutcome
  clash?: boolean
  /** ready: it is my turn · thinking: this opponent is choosing. */
  mood?: 'ready' | 'thinking' | null
  /** The Special Action played with this card. */
  special?: SpecialId | null
  /** Only the viewer sees this card, thanks to Röntgenblick. */
  seen?: boolean
  /** What augments and Special Actions add to the card. */
  sources?: readonly BonusSource[]
  onOpen?: (card: Card) => void
}) {
  const condition = card && describeCondition(card)
  const classes = [
    'duel-card', `duel-card--${side}`, card ? `duel-card--${card.rarity}` : 'duel-card--hidden',
    clash && 'duel-card--clash', outcome && `duel-card--${outcome}`, mood && `duel-card--${mood}`, seen && 'duel-card--seen',
  ].filter(Boolean).join(' ')
  return (
    <div className={classes}>
      <div className="duel-card__mood">
        <div className="duel-card__flip">
          <div className="duel-card__face">
            {card && (
              <div className="duel-card__inner">
                <strong className="duel-card__name"><span>{card.name}</span></strong>
                <span className="duel-card__photo">
                  <img
                    src={card.image_url || '/art/street-mattress.svg'}
                    alt=""
                    style={card.image_url ? undefined : { objectPosition: '50% 78%' } satisfies CSSProperties}
                  />
                  <CardFoil rarity={card.rarity} />
                  <BonusSources sources={sources} />
                </span>
                <span className="duel-card__foot">
                  <span>{getRarityLabel(card.rarity)}</span>
                  {condition && <b className={condition.tier ? `condition-chip condition-chip--${condition.tier}` : undefined} title={`Zustand: ${condition.label}`}>{condition.code} {signedModifier(condition.total)}</b>}
                </span>
              </div>
            )}
          </div>
          <div className="duel-card__back" aria-hidden="true">
            <span><MattressArt /><b>Matratzen<br />Quartett</b></span>
          </div>
        </div>
      </div>
      {!card && <span className="sr-only">Verdeckte Karte</span>}
      {card && onOpen && <button type="button" className="duel-card__open" aria-label={`Details zu ${card.name}`} onClick={() => onOpen(card)} />}
      {special && <span className={`duel-card__special special--${special}`}><SpecialEmblem special={special} /></span>}
      {value !== null && <span className="duel-card__value">{value}</span>}
    </div>
  )
}
