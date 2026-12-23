import type { CSSProperties, ReactNode } from 'react'
import { Dices } from 'lucide-react'
import type { Rarity } from '@/types'
import { avatarGradient, initial, MAX_NAME_LENGTH, randomGuestName } from '@/lib/room'

export function MattressArt({ tint = 'grey' }: { tint?: 'grey' | 'warm' }) {
  const [top, left, right, seam] = tint === 'warm'
    ? ['#e6dcc8', '#9a8c7a', '#b8a890', '#a89880']
    : ['#e4dde0', '#8f8aa0', '#aaa4b4', '#9a92a6']
  return (
    <svg viewBox="0 0 62 40" aria-hidden="true">
      <path d="M4 16 38 6l20 9-34 11z" fill={top} />
      <path d="M4 16l20 10v6L4 22z" fill={left} />
      <path d="M24 26l34-11v6L24 32z" fill={right} />
      <path d="M14 15l8 3M26 11l8 3M36 16l8 3M24 20l8 3" stroke={seam} strokeWidth="1" />
    </svg>
  )
}

/** Decorative card made from CSS only. */
export function MiniCard({ rarity, name, tag, meters = [70, 45, 85], plain = false, children }: {
  rarity: Rarity
  name?: string
  tag?: string
  meters?: number[]
  plain?: boolean
  children?: ReactNode
}) {
  return (
    <span className={`play-mini-card play-mini-card--${rarity}${plain ? ' play-mini-card--plain' : ''}`} aria-hidden="true">
      <span className="play-mini-card__inner">
        {children ?? (
          <>
            <span className="play-mini-card__name">{name}</span>
            <span className="play-mini-card__art"><MattressArt tint={rarity === 'legendary' ? 'warm' : 'grey'} /></span>
            <span className="play-mini-card__meters">
              {meters.map((fill, index) => <i key={index} style={{ '--fill': `${fill}%` } as CSSProperties} />)}
            </span>
          </>
        )}
        {tag && <span className="play-mini-card__tag">{tag}</span>}
      </span>
    </span>
  )
}

export function PlayerAvatar({ id, name, small = false }: { id: string; name: string; small?: boolean }) {
  return (
    <span className={`play-avatar${small ? ' play-avatar--sm' : ''}`} style={{ background: avatarGradient(id) }} aria-hidden="true">
      {initial(name)}
    </span>
  )
}

/** Name input with a dice button for a random fun name. */
export function NameField({ id, label, value, onChange, autoFocus = false }: {
  id: string
  label: string
  value: string
  onChange: (name: string) => void
  autoFocus?: boolean
}) {
  return (
    <>
      <label htmlFor={id} className="play-join__label">{label}</label>
      <div className="play-name-row">
        <input
          id={id}
          value={value}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          autoFocus={autoFocus}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" className="play-secondary" aria-label="Zufälligen Namen würfeln" onClick={() => onChange(randomGuestName(value))}>
          <Dices aria-hidden="true" />
        </button>
      </div>
    </>
  )
}
