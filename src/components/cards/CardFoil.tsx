import type { CSSProperties } from 'react'
import type { Rarity } from '@/types'

/** x %, y %, size px, delay s: spread so that the first few already look balanced. */
const GLINTS = [
  [18, 22, 11, 0], [80, 38, 9, 1.3], [46, 52, 8, 2.4], [70, 14, 12, .7],
  [27, 46, 9, 1.9], [88, 58, 10, 2.9], [12, 60, 8, 1], [56, 28, 13, 3.3],
] as const
const GLINT_COUNT: Record<Rarity, number> = { common: 0, rare: 3, epic: 5, legendary: 8 }

/** The foil print of a rare card. It fills its positioned parent; common cards have none. */
export function CardFoil({ rarity }: { rarity: Rarity }) {
  if (rarity === 'common') return null
  return (
    <span className={`card-foil card-foil--${rarity}`} aria-hidden="true">
      <span className="card-foil__light" />
      <span className="card-foil__sheen" />
      {GLINTS.slice(0, GLINT_COUNT[rarity]).map(([x, y, size, delay]) => (
        <span key={delay} className="card-foil__glint" style={{
          left: `${x}%`, top: `${y}%`, width: size, height: size, animationDelay: `${delay}s`,
        } satisfies CSSProperties} />
      ))}
    </span>
  )
}
