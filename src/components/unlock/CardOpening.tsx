import { useEffect, useState, type CSSProperties } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Crown, ScanLine } from 'lucide-react'
import { StreetCard } from '@/components/cards/StreetCard'
import { applyCardStatModifiers } from '@/lib/card-condition'
import { getRarityLabel } from '@/lib/utils'
import type { Card, CardStats, Rarity } from '@/types'
import { STAT_LABELS } from '@/types/card-stats'
import { Sparks } from './Sparks'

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

/** One face-down card. A tap opens it, a second tap skips the animation. */
export function CardOpening({ card, onRevealed }: { card: Card; onRevealed: () => void }) {
  const [opened, setOpened] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const reduceMotion = useReducedMotion()
  const finish = () => {
    if (revealed) return
    setRevealed(true)
    onRevealed()
  }

  return (
    <div className="unlock-card">
      <button
        type="button"
        className="unlock-card__trigger"
        autoFocus
        aria-label={revealed
          ? `${card.name}, ${getRarityLabel(card.rarity)}. ${card.city}. ${Object.entries(STAT_LABELS).map(([key, label]) => `${label}: ${applyCardStatModifiers(card.stats, card.stat_modifiers)[key as keyof CardStats]}`).join(', ')}`
          : 'Verdeckte Karte, zum Aufdecken antippen'}
        onClick={(event) => {
          if (!opened) {
            setOpened(true)
            if (reduceMotion) finish()
          } else if (event.detail <= 1) finish() // A second tap skips ahead, a double tap does not.
        }}
      />
      <span className="unlock-card__face">
        {opened ? <CardReveal card={card} done={revealed} onRevealed={finish} /> : <CardSleeve />}
      </span>
    </div>
  )
}

/** Three stages after the tap: the sleeve charges up, breaks open, and the card lands. */
function CardReveal({ card, done, onRevealed }: { card: Card; done: boolean; onRevealed: () => void }) {
  const [stage, setStage] = useState<RevealStage>('charge')
  const current = done ? 'done' : stage
  const duration = STAGE_MS[card.rarity][stage]

  useEffect(() => {
    if (done) return
    const timer = window.setTimeout(() => {
      if (stage === 'charge') setStage('break')
      else if (stage === 'break') setStage('reveal')
      else onRevealed()
    }, duration)
    return () => window.clearTimeout(timer)
  }, [done, stage, duration, onRevealed])

  return (
    <span className={`unlock-reveal unlock-reveal--${card.rarity} is-${current}`} style={{ '--stage': `${duration}ms` } as CSSProperties}>
      {current !== 'done' && (
        <span className="unlock-reveal__light" key={`light-${current}`}>
          <span className="unlock-reveal__aura" />
        </span>
      )}
      {current === 'charge' && (
        <>
          <span className="unlock-reveal__sleeve"><CardSleeve /><FractureLines /></span>
          <span className="unlock-reveal__motes">
            {FRACTURE_EDGE.map(([x, y], mote) => (
              <i key={mote} style={{ '--mote-x': `${(x - 50) * 2.6}px`, '--mote-y': `${(y - 50) * 3.6}px`, '--mote-delay': `${mote * 5 % 12 / 12}` } as CSSProperties} />
            ))}
          </span>
        </>
      )}
      {current === 'break' && (
        <>
          <span className="unlock-reveal__core" />
          <span className="unlock-shatter">
            {FRACTURE_EDGE.map((edge, piece) => {
              const next = FRACTURE_EDGE[(piece + 1) % FRACTURE_EDGE.length]
              return (
                <span key={piece} className="unlock-shard" style={{
                  clipPath: `polygon(52% 48%, ${edge[0]}% ${edge[1]}%, ${next[0]}% ${next[1]}%)`,
                  '--shard-x': `${((edge[0] + next[0]) / 2 - 52) * 1.5}%`,
                  '--shard-y': `${((edge[1] + next[1]) / 2 - 48) * 1.2}%`,
                  '--shard-turn': `${(piece % 2 ? 1 : -1) * (12 + piece * 3)}deg`,
                } as CSSProperties}><CardSleeve /></span>
              )
            })}
          </span>
          <span className="unlock-reveal__ring" />
        </>
      )}
      {(current === 'reveal' || current === 'done') && (
        <span className="unlock-card__front" key="front"><StreetCard card={card} /></span>
      )}
      {current === 'reveal' && <Sparks rarity={card.rarity} />}
    </span>
  )
}

/** Light leaking through the sleeve along the edges it will break at. */
function FractureLines() {
  return (
    <svg className="unlock-reveal__cracks" viewBox="0 0 100 100" preserveAspectRatio="none">
      {FRACTURE_EDGE.map(([x, y], line) => <path key={line} d={`M52 48L${x} ${y}`} pathLength="1" />)}
    </svg>
  )
}

function CardSleeve() {
  return (
    <span className="unlock-sleeve">
      <span className="unlock-sleeve__serial">MQ / STREET ARCHIVE</span>
      <span className="unlock-sleeve__emblem"><Crown /><strong>MQ</strong><span>FUNDSTÜCK</span></span>
      <span className="unlock-sleeve__tap"><ScanLine /> ZUM AUFDECKEN TIPPEN</span>
    </span>
  )
}
