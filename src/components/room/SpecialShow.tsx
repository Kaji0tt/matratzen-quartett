import { AugmentEmblem } from '@/components/room/AugmentEmblem'
import { SpecialEmblem } from '@/components/room/SpecialEmblem'
import { AUGMENT_NAMES } from '@/lib/augment-texts'
import { SPECIAL_NAMES, playedEffect, specialEffect, type SpecialRules } from '@/lib/special-texts'
import type { PlayedSpecial, UnlockedSpecial } from '@/lib/specials'

/** Full-width show in the arena: who plays which Special Action and what it changes in this trick. */
export function PlayedShow({ played, all, owner, onTurn }: {
  played: PlayedSpecial
  all: readonly PlayedSpecial[]
  /** null: the viewer. */
  owner: string | null
  /** Whoever played it also chooses the value. */
  onTurn: boolean
}) {
  return (
    <div className={`special-show special-show--played special--${played.special}`} role="status">
      <span className="special-show__rays" aria-hidden="true" />
      <span className="special-show__who">{owner ? `${owner} setzt ein` : 'Du setzt ein'}</span>
      <span className="special-show__emblem"><SpecialEmblem special={played.special} /></span>
      <strong className="special-show__name">{SPECIAL_NAMES[played.special]}</strong>
      <span className="special-show__effect">{playedEffect(played, all, owner, onTurn)}</span>
    </div>
  )
}

/** The own Röntgenblick, just before the others' cards turn over. */
export function XrayShow() {
  return (
    <div className="special-show special-show--played special--xray" role="status">
      <span className="special-show__rays" aria-hidden="true" />
      <span className="special-show__who">Glück gehabt!</span>
      <span className="special-show__emblem"><AugmentEmblem augment="xray" /></span>
      <strong className="special-show__name">{AUGMENT_NAMES.xray}</strong>
      <span className="special-show__effect">Du siehst die Karten der anderen.</span>
    </div>
  )
}

/** After a trick: the own new Special Actions in large, those of the others as one label per player. */
export function UnlockShow({ unlocked, me, nameOf, rules }: {
  unlocked: readonly UnlockedSpecial[]
  me: string
  nameOf: (id: string) => string
  rules: SpecialRules
}) {
  const mine = unlocked.filter((entry) => entry.playerId === me)
  const others = unlocked.filter((entry) => entry.playerId !== me)
  const rivals = others.length > 0 && (
    <div className="special-show__rivals">
      {[...new Set(others.map((entry) => entry.playerId))].map((id) => {
        const specials = others.filter((entry) => entry.playerId === id).map((entry) => entry.special)
        return (
          <span key={id} className={`special-show__rival special--${specials[0]}`}>
            {specials.map((special) => <SpecialEmblem key={special} special={special} />)}
            {/* With several at once the emblems have to do; the names stay for screen readers. */}
            <span><b>{nameOf(id)}</b><span className={others.length > 1 ? 'sr-only' : undefined}> hat {specials.map((special) => SPECIAL_NAMES[special]).join(' und ')}</span></span>
          </span>
        )
      })}
    </div>
  )
  if (mine.length === 0) return <div className="special-news" role="status">{rivals}</div>
  return (
    <div className={`special-show special-show--unlock special--${mine[0].special}`} role="status">
      <span className="special-show__rays" aria-hidden="true" />
      <span className="special-show__who">Freigeschaltet!</span>
      <div className="special-show__list">
        {mine.map(({ special }) => (
          <div key={special} className={`special-show__item special--${special}`}>
            <span className="special-show__emblem"><SpecialEmblem special={special} /></span>
            <strong className="special-show__name">{SPECIAL_NAMES[special]}</strong>
            <span className="special-show__effect">{specialEffect(special, rules)}</span>
          </div>
        ))}
      </div>
      {rivals}
    </div>
  )
}
