import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { SpecialEmblem } from '@/components/room/SpecialEmblem'
import type { PublicSpecials } from '@/lib/game-protocol'
import { STAT_KEYS, type StatKey } from '@/lib/quartett-engine'
import { SPECIAL_NAMES, specialCondition, specialEffect, specialGoal, specialTag, type SpecialRules } from '@/lib/special-texts'
import { junkBonus, junkLeft, SPECIAL_IDS, type SpecialId } from '@/lib/specials'
import { STAT_LABELS } from '@/types/card-stats'

/**
 * The own Special Actions: progress while locked, glowing once unlocked. A tap explains the action
 * and offers to play it; in the short reaction window a tap plays it straight away.
 */
export function SpecialBar({ specials, me, rules, mayPlay, reacting, busy, announced, statValue, onPlay }: {
  specials: PublicSpecials
  me: string
  rules: SpecialRules
  /** It is the right moment for this player to play one. */
  mayPlay: boolean
  reacting: boolean
  busy: boolean
  /** The announced value; Sperrmüll can only raise this one. */
  announced: StatKey | null
  /** Own value to preview Sperrmüll, null while there is no single card. */
  statValue: (stat: StatKey) => number | null
  onPlay: (special: SpecialId, stat?: StatKey) => void
}) {
  const [open, setOpen] = useState<SpecialId | null>(null)
  const ready = specials.ready[me] ?? []
  const bonus = junkBonus(rules.junkUsed, rules.junk)
  const left = junkLeft(rules.junkUsed, rules.junk)
  const playable = (special: SpecialId) => mayPlay && !busy && ready.includes(special)
  const play = (special: SpecialId, stat?: StatKey) => {
    onPlay(special, stat)
    setOpen(null)
  }

  return (
    <div className={`special-bar${reacting ? ' special-bar--react' : ''}`} role="group" aria-label="Deine Special Actions">
      {SPECIAL_IDS.map((special) => {
        const unlocked = ready.includes(special)
        const played = specials.active.find((entry) => entry.playerId === me && entry.special === special)
        const goal = specialGoal(special, rules)
        const steps = Math.min(goal, specials.progress[me]?.[special] ?? 0)
        const empty = special === 'junk' && bonus === 0
        const state = played ? 'eingesetzt' : unlocked ? 'bereit' : empty ? 'verbraucht' : `${steps} von ${goal}`
        return (
          <button
            key={special}
            type="button"
            className={`special-slot special--${special}${unlocked ? ' is-ready' : ''}${playable(special) ? ' is-playable' : ''}${played ? ' is-played' : ''}`}
            aria-label={`${SPECIAL_NAMES[special]}: ${state}${special === 'junk' && left > 0 ? `, noch ${left} in diesem Spiel` : ''}${reacting && playable(special) ? ', jetzt einsetzen' : ''}`}
            onClick={() => reacting && playable(special) ? play(special) : setOpen(special)}
          >
            <SpecialEmblem special={special} />
            {special === 'junk' && left > 0 && <span className="special-slot__left">{left}</span>}
            <span className="special-slot__tag">{played?.amount ? `Müll +${played.amount}` : specialTag(special, rules)}</span>
            {unlocked || played || empty
              ? <span className="special-slot__state">{played ? 'aktiv' : unlocked ? 'bereit' : '–'}</span>
              : <span className="special-slot__steps">{Array.from({ length: goal }, (_, index) => <i key={index} className={index < steps ? 'is-done' : undefined} />)}</span>}
          </button>
        )
      })}

      <Dialog open={open !== null} onOpenChange={(next) => { if (!next) setOpen(null) }}>
        {open && (
          <DialogContent className={`play-name-dialog special-sheet special--${open}`}>
            <div className="special-sheet__head">
              <SpecialEmblem special={open} />
              <DialogTitle className="play-name-dialog__title">{SPECIAL_NAMES[open]}</DialogTitle>
            </div>
            <DialogDescription className="special-sheet__effect">{specialEffect(open, rules)}</DialogDescription>
            <p className="special-sheet__condition"><strong>Freischalten:</strong> {specialCondition(open, rules)}</p>
            {open === 'junk' && left > 0 && <p className="special-sheet__condition"><strong>Übrig:</strong> noch {left} von {rules.junk.length} in diesem Spiel</p>}
            {!playable(open) ? (
              <p className="special-sheet__hint">
                {ready.includes(open)
                  ? `Bereit! Einsetzen kannst du es, bevor du einen Wert wählst oder als Antwort auf einen Gegner. Nur eine Aktion pro Stich.`
                  : open === 'junk' && bonus === 0 ? 'In diesem Spiel bekommst du keinen mehr.'
                    : `Dein Stand: ${Math.min(specialGoal(open, rules), specials.progress[me]?.[open] ?? 0)} von ${specialGoal(open, rules)}.`}
              </p>
            ) : open === 'junk' && !announced ? (
              <div className="special-sheet__stats" role="group" aria-label="Welcher Wert soll steigen?">
                {STAT_KEYS.map((stat) => {
                  const value = statValue(stat)
                  return (
                    <button key={stat} type="button" className="play-stat" onClick={() => play('junk', stat)}>
                      <span>{STAT_LABELS[stat]}</span><b>{value === null ? `+${bonus}` : <>{value}<small> → {value + bonus}</small></>}</b>
                    </button>
                  )
                })}
              </div>
            ) : (
              <button type="button" className="play-cta" onClick={() => play(open)}>
                {open === 'junk' && announced ? `+${bonus} auf ${STAT_LABELS[announced]}` : 'Jetzt einsetzen'}
              </button>
            )}
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
