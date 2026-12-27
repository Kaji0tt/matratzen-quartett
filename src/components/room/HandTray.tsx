import type { CSSProperties } from 'react'
import { StatModifier } from '@/components/room/StatModifier'
import { statValue, STAT_KEYS, type StatKey } from '@/lib/quartett-engine'
import { boostedValue, type PlayedSpecial } from '@/lib/specials'
import type { Card } from '@/types'
import { STAT_LABELS } from '@/types/card-stats'

/**
 * The own hand in hand mode as one table: a column per card, a row per value.
 * Announcing taps a row, laying taps a card's value in the announced row.
 */
export function HandTray({ cards, stat, laidId, locked, special = null, lowestWins = false, canAnnounce, canLay, onAnnounce, onLay, onOpen }: {
  cards: Card[]
  /** The announced value of the running trick. */
  stat: StatKey | null
  laidId: string | null
  /** Someone else is announcing a value: the rows are greyed out. */
  locked: boolean
  /** The own Special Action of this trick changes the values shown. */
  special?: PlayedSpecial | null
  lowestWins?: boolean
  canAnnounce: boolean
  canLay: boolean
  onAnnounce: (stat: StatKey) => void
  onLay: (cardId: string) => void
  onOpen: (card: Card) => void
}) {
  const valueOf = (card: Card, key: StatKey) => boostedValue(statValue(card, key), key, special)
  const playable = cards.filter((card) => card.id !== laidId)
  const columnClass = (card: Card) => card.id === laidId ? ' is-laid' : ''
  return (
    <section className={`hand-tray${locked ? ' is-locked' : ''}`} aria-label="Deine Handkarten" style={{ '--cards': cards.length } as CSSProperties}>
      <div className="hand-tray__row hand-tray__cards">
        <span className="hand-tray__title">Deine Hand</span>
        {cards.map((card) => (
          <button key={card.id} type="button" className={`hand-tray__card hand-tray__card--${card.rarity}${columnClass(card)}`} aria-label={`Details zu ${card.name}`} onClick={() => onOpen(card)}>
            <img src={card.image_url || '/art/street-mattress.svg'} alt="" />
            <span>{card.name}</span>
          </button>
        ))}
      </div>
      {STAT_KEYS.map((key) => {
        const best = playable.length > 0 ? Math[lowestWins ? 'min' : 'max'](...playable.map((card) => valueOf(card, key))) : null
        const value = (card: Card) => (
          <><b className={valueOf(card, key) === best && card.id !== laidId ? 'is-best' : undefined}>{valueOf(card, key)}</b><StatModifier card={card} stat={key} /></>
        )
        if (canAnnounce) {
          return (
            <button key={key} type="button" className="hand-tray__row hand-tray__row--choose" onClick={() => onAnnounce(key)}
              aria-label={`${STAT_LABELS[key]} ansagen. Deine Werte: ${cards.map((card) => `${card.name} ${valueOf(card, key)}`).join(', ')}`}>
              <span className="hand-tray__label">{STAT_LABELS[key]}</span>
              {cards.map((card) => <span key={card.id} className="hand-tray__value">{value(card)}</span>)}
            </button>
          )
        }
        return (
          <div key={key} className={`hand-tray__row${stat === key ? ' is-announced' : stat ? ' is-dimmed' : ''}`}>
            <span className="hand-tray__label">{STAT_LABELS[key]}</span>
            {cards.map((card) => stat === key && canLay ? (
              <button key={card.id} type="button" className="hand-tray__lay" aria-label={`${card.name} legen, ${STAT_LABELS[key]} ${valueOf(card, key)}`} onClick={() => onLay(card.id)}>
                <span>{value(card)}</span><em>legen</em>
              </button>
            ) : <span key={card.id} className={`hand-tray__value${columnClass(card)}`}>{value(card)}</span>)}
          </div>
        )
      })}
    </section>
  )
}
