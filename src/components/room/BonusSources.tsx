import { AugmentEmblem } from '@/components/room/AugmentEmblem'
import { SpecialEmblem } from '@/components/room/SpecialEmblem'
import type { BonusSource } from '@/lib/bonus-sources'

/** Small labels: which augment or Special Action adds or takes how much. */
export function BonusSources({ sources }: { sources: readonly BonusSource[] }) {
  if (sources.length === 0) return null
  return (
    <span className="bonus-sources" role="img" aria-label={sources.map(({ name, text }) => `${name} ${text}`).join(', ')}>
      {sources.map((source) => (
        <span key={source.name} className={source.text.startsWith('−') ? 'is-down' : undefined} title={`${source.name} ${source.text}`}>
          {'augment' in source ? <AugmentEmblem augment={source.augment} /> : <SpecialEmblem special={source.special} />}{source.text}
        </span>
      ))}
    </span>
  )
}
