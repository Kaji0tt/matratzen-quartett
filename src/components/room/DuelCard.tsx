import type { CSSProperties } from 'react'
import { MattressArt } from '@/components/room/play-art'
import { getRarityLabel } from '@/lib/utils'
import type { Card } from '@/types'

export type DuelOutcome = 'win' | 'lose' | 'tie' | null

/** One card in the arena. Without `card` it lies face down. */
export function DuelCard({ card, side, value, outcome = null, clash = false, mood = null }: {
  card: Card | null
  side: 'left' | 'right' | 'center'
  /** The compared value, shown once the cards collide. */
  value: number | null
  outcome?: DuelOutcome
  clash?: boolean
  /** ready: it is my turn · thinking: this opponent is choosing. */
  mood?: 'ready' | 'thinking' | null
}) {
  const classes = [
    'duel-card', `duel-card--${side}`, card ? `duel-card--${card.rarity}` : 'duel-card--hidden',
    clash && 'duel-card--clash', outcome && `duel-card--${outcome}`, mood && `duel-card--${mood}`,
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
                  <span className="duel-card__city">{card.city}</span>
                  <span className="duel-card__rarity">{getRarityLabel(card.rarity)}</span>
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
      {value !== null && <span className="duel-card__value">{value}</span>}
    </div>
  )
}
