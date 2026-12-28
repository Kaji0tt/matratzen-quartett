import { AugmentEmblem } from '@/components/room/AugmentEmblem'
import { AUGMENT_NAMES, groupAugments } from '@/lib/augment-texts'
import type { PickedAugment } from '@/lib/augments'

/** Small emblems of everything a player has picked. */
export function AugmentIcons({ augments }: { augments: readonly PickedAugment[] | undefined }) {
  const groups = groupAugments(augments)
  if (groups.length === 0) return null
  return (
    <span className="augment-icons" role="img" aria-label={`Augments: ${groups.map(({ id, stacks }) => `${AUGMENT_NAMES[id]}${stacks > 1 ? ` ×${stacks}` : ''}`).join(', ')}`}>
      {groups.map(({ id, stacks }) => <span key={id}><AugmentEmblem augment={id} />{stacks > 1 && <b>{stacks}</b>}</span>)}
    </span>
  )
}

/** Everything a player has picked, explained. */
export function AugmentList({ augments }: { augments: readonly PickedAugment[] | undefined }) {
  const groups = groupAugments(augments)
  if (groups.length === 0) return <p className="augment-list__empty">Noch keine Augments</p>
  return (
    <ul className="augment-list">
      {groups.map(({ id, stacks, effect }) => (
        <li key={id}>
          <AugmentEmblem augment={id} />
          <span><strong>{AUGMENT_NAMES[id]}{stacks > 1 && ` ×${stacks}`}</strong>{effect}</span>
        </li>
      ))}
    </ul>
  )
}
