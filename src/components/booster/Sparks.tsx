import type { CSSProperties } from 'react'
import type { Rarity } from '@/types'

const SPARK_COUNT: Record<Rarity, number> = { common: 8, rare: 14, epic: 22, legendary: 34 }
const GOLDEN_ANGLE = 2.39996

/** Particles thrown from the middle of the parent. `upward` limits them to the upper half. */
export function Sparks({ rarity, upward = false }: { rarity: Rarity; upward?: boolean }) {
  return (
    <span className="booster-sparks">
      {Array.from({ length: SPARK_COUNT[rarity] }, (_, index) => {
        const turn = index * GOLDEN_ANGLE
        const angle = upward ? -Math.PI * (.12 + .76 * (turn % 1)) : turn
        const reach = 80 + index * 37 % 70
        return (
          <i key={index} style={{
            '--spark-x': `${Math.round(Math.cos(angle) * reach)}px`,
            '--spark-y': `${Math.round(Math.sin(angle) * reach * 1.1)}px`,
            '--spark-size': `${4 + index % 4 * 2}px`,
            '--spark-delay': `${index % 5 * 30}ms`,
          } as CSSProperties} />
        )
      })}
    </span>
  )
}
