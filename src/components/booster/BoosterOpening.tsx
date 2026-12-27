import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, Crown, ScanLine, Sparkles } from 'lucide-react'
import { StreetCard } from '@/components/cards/StreetCard'
import { getRarityLabel } from '@/lib/utils'
import { applyCardStatModifiers } from '@/lib/card-condition'
import { Sparks } from './Sparks'
import { useBoosterCarousel } from './use-booster-carousel'
import type { Card, CardStats, Rarity } from '@/types'
import { STAT_LABELS } from '@/types/card-stats'

interface BoosterOpeningProps {
  cards: Card[]
  onComplete: () => void
}

const FRACTURE_EDGE = [
  [0, 0], [32, 0], [73, 0], [100, 0], [100, 34], [100, 76],
  [100, 100], [68, 100], [27, 100], [0, 100], [0, 68], [0, 29],
] as const

type RevealStage = 'charge' | 'break' | 'reveal'

/** The rarer the card, the longer the suspense. */
const STAGE_MS: Record<Rarity, Record<RevealStage, number>> = {
  common: { charge: 450, break: 320, reveal: 550 },
  rare: { charge: 700, break: 380, reveal: 800 },
  epic: { charge: 950, break: 440, reveal: 1050 },
  legendary: { charge: 1350, break: 540, reveal: 1500 },
}

export function BoosterOpening({ cards, onComplete }: BoosterOpeningProps) {
  const [opened, setOpened] = useState<Set<number>>(() => new Set())
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set())
  const reduceMotion = useReducedMotion()
  const markRevealed = useCallback((index: number) => setRevealed(previous => new Set([...previous, index])), [])
  const { carouselRef, activeIndex, isCarouselMoving, selectItem } = useBoosterCarousel()
  const pressedCard = useRef<{ index: number; x: number; y: number; selected: boolean } | null>(null)
  const allRevealed = revealed.size === cards.length

  return (
    <div className="booster-opening">
      <div className="booster-reveal-status">
        <span><Sparkles aria-hidden="true" /> DEIN DROP</span>
        <span role="status" aria-live="polite">{revealed.size} / {cards.length} aufgedeckt</span>
      </div>
      <p id="booster-card-instructions" className="sr-only">Wische oder nutze die Pfeiltasten, um eine Karte auszuwählen. Pos1 und Ende wählen die erste und letzte Karte. Tippe die mittige Karte an oder drücke die Eingabetaste, um sie aufzudecken.</p>
      <div ref={carouselRef} className="booster-pack-grid booster-drop-carousel" role="group" aria-label="Erhaltene Karten auswählen">
        {cards.map((card, index) => (
          <div className="booster-pack-slot" key={`${card.id}-${index}`}>
            <div
              className={`booster-option booster-drop-card${index === activeIndex ? ' is-selected' : ''}${revealed.has(index) ? ' is-revealed' : ''}`}
            >
            <button
              type="button"
              className="booster-drop-trigger"
              aria-pressed={index === activeIndex}
              aria-label={revealed.has(index) ? `Karte ${index + 1}: ${card.name}, ${getRarityLabel(card.rarity)}, aufgedeckt. ${card.city}, ${card.country}. ${Object.entries(STAT_LABELS).map(([key, label]) => `${label}: ${applyCardStatModifiers(card.stats, card.stat_modifiers)[key as keyof CardStats]}`).join(', ')}` : `Karte ${index + 1}, verdeckt, ${index === activeIndex ? 'zum Aufdecken antippen' : 'auswählen'}`}
              aria-describedby="booster-card-instructions"
              onPointerDown={event => {
                pressedCard.current = { index, x: event.clientX, y: event.clientY, selected: index === activeIndex && !isCarouselMoving }
              }}
              onPointerCancel={() => { pressedCard.current = null }}
              onClick={event => {
                const start = pressedCard.current
                pressedCard.current = null
                if (event.detail > 0 && (!start || start.index !== index || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8)) return
                if (index !== activeIndex || (event.detail > 0 && !start?.selected) || isCarouselMoving) selectItem(index)
                else if (!opened.has(index)) {
                  setOpened(previous => new Set([...previous, index]))
                  if (reduceMotion) markRevealed(index)
                } else if (event.detail <= 1) markRevealed(index) // A second tap skips ahead, a double tap does not.
              }}
              onKeyDown={event => {
                const next = event.key === 'ArrowRight' ? Math.min(index + 1, cards.length - 1)
                  : event.key === 'ArrowLeft' ? Math.max(index - 1, 0)
                    : event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 : null
                if (next === null) return
                event.preventDefault()
                selectItem(next)
                carouselRef.current?.children[next]?.querySelector('button')?.focus({ preventScroll: true })
              }}
            />
              <span className="booster-card-reveal">
                {opened.has(index) ? <CardReveal card={card} index={index} done={revealed.has(index)} onRevealed={markRevealed} /> : (
                  <span className="booster-card-back">
                    <CardSleeve />
                    <span className="booster-card-number">{String(index + 1).padStart(2, '0')}</span>
                  </span>
                )}
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="booster-reveal-actions">
        {allRevealed ? (
          <>
            <p><Check aria-hidden="true" /> Alle Karten sind in deiner Sammlung.</p>
            <Link to="/collection" className="home-cta">Zur Sammlung<ArrowRight aria-hidden="true" /></Link>
            <button className="booster-text-button" onClick={onComplete}>Nächstes Pack wählen<ArrowRight aria-hidden="true" /></button>
          </>
        ) : (
          <p>Wähle eine Karte und tippe sie zum Aufdecken an.</p>
        )}
      </div>
    </div>
  )
}

/** Three stages after the tap: the sleeve charges up, breaks open, and the card lands. */
function CardReveal({ card, index, done, onRevealed }: {
  card: Card
  index: number
  done: boolean
  onRevealed: (index: number) => void
}) {
  const [stage, setStage] = useState<RevealStage>('charge')
  const current = done ? 'done' : stage
  const duration = STAGE_MS[card.rarity][stage]

  useEffect(() => {
    if (done) return
    const timer = window.setTimeout(() => {
      if (stage === 'charge') setStage('break')
      else if (stage === 'break') setStage('reveal')
      else onRevealed(index)
    }, duration)
    return () => window.clearTimeout(timer)
  }, [done, stage, duration, index, onRevealed])

  return (
    <span className={`booster-reveal booster-reveal--${card.rarity} is-${current}`} style={{ '--stage': `${duration}ms` } as CSSProperties}>
      {current !== 'done' && (
        <span className="booster-reveal__light" key={`light-${current}`}>
          <span className="booster-reveal__aura" />
          {current === 'reveal' && card.rarity !== 'common' && <span className="booster-reveal__rays" />}
        </span>
      )}
      {current === 'charge' && (
        <>
          <span className="booster-reveal__sleeve"><CardSleeve /><FractureLines /></span>
          <span className="booster-reveal__motes">
            {FRACTURE_EDGE.map(([x, y], mote) => (
              <i key={mote} style={{ '--mote-x': `${(x - 50) * 2.6}px`, '--mote-y': `${(y - 50) * 3.6}px`, '--mote-delay': `${mote * 5 % 12 / 12}` } as CSSProperties} />
            ))}
          </span>
        </>
      )}
      {current === 'break' && (
        <>
          <span className="booster-reveal__core" />
          <span className="booster-shatter">
            {FRACTURE_EDGE.map((edge, piece) => {
              const next = FRACTURE_EDGE[(piece + 1) % FRACTURE_EDGE.length]
              return (
                <span key={piece} className="booster-shard" style={{
                  clipPath: `polygon(52% 48%, ${edge[0]}% ${edge[1]}%, ${next[0]}% ${next[1]}%)`,
                  '--shard-x': `${((edge[0] + next[0]) / 2 - 52) * 1.5}%`,
                  '--shard-y': `${((edge[1] + next[1]) / 2 - 48) * 1.2}%`,
                  '--shard-turn': `${(piece % 2 ? 1 : -1) * (12 + piece * 3)}deg`,
                } as CSSProperties}><CardSleeve /></span>
              )
            })}
          </span>
          <span className="booster-reveal__ring" />
        </>
      )}
      {(current === 'reveal' || current === 'done') && (
        <span className="booster-card-front" key="front"><StreetCard card={card} /></span>
      )}
      {current === 'reveal' && <Sparks rarity={card.rarity} />}
    </span>
  )
}

/** Light leaking through the sleeve along the edges it will break at. */
function FractureLines() {
  return (
    <svg className="booster-reveal__cracks" viewBox="0 0 100 100" preserveAspectRatio="none">
      {FRACTURE_EDGE.map(([x, y], line) => <path key={line} d={`M52 48L${x} ${y}`} pathLength="1" />)}
    </svg>
  )
}

function CardSleeve() {
  return (
    <span className="booster-sleeve">
      <span className="booster-sleeve__serial">MQ / STREET ARCHIVE</span>
      <span className="booster-sleeve__emblem"><Crown /><strong>MQ</strong><span>FUNDSTÜCK</span></span>
      <span className="booster-sleeve__tap"><ScanLine /> ZUM AUFDECKEN TIPPEN</span>
    </span>
  )
}
