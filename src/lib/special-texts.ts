import type { StatKey } from '@/lib/quartett-engine'
import type { PlayerRules } from '@/lib/augments'
import { ALL_IN_TRICKS, junkBonus, SPECIAL_GOALS, type PlayedSpecial, type SpecialId } from '@/lib/specials'
import { STAT_LABELS } from '@/types/card-stats'

/** Wording of the Special Actions. The rules are in `quartett-engine.ts`. */
export interface SpecialRules extends PlayerRules {
  /** Sperrmüll the viewer has played. */
  junkUsed: number
}

export const SPECIAL_NAMES: Record<SpecialId, string> = {
  shield: 'Schutzschild', flip: 'Matratze wenden', junk: 'Sperrmüll', allin: 'All In', shot: 'Schöner Schuss',
}

/** Fits under an emblem. */
export function specialTag(special: SpecialId, { junk, junkUsed }: SpecialRules): string {
  switch (special) {
    case 'shield': return 'Schild'
    case 'flip': return 'Wenden'
    case 'junk': return junkBonus(junkUsed, junk) > 0 ? `Müll +${junkBonus(junkUsed, junk)}` : 'Müll leer'
    case 'allin': return 'All In'
    case 'shot': return 'Schuss'
  }
}

export function specialEffect(special: SpecialId, { junk, junkUsed }: SpecialRules): string {
  switch (special) {
    case 'shield': return 'Verlierst du, behältst du deine Karte, und der Sieg über dich bringt keinen Stich. Warst du dran, bleibst du am Zug.'
    case 'flip': return 'In diesem Stich gewinnt der niedrigste Wert.'
    case 'junk': return junkBonus(junkUsed, junk) > 0
      ? `Ein Wert deiner Karte bekommt +${junkBonus(junkUsed, junk)}.`
      : `Deine ${junk.length} Sperrmüll sind verbraucht.`
    case 'allin': return `Der Stich zählt als ${ALL_IN_TRICKS} Stiche und geht um zwei Karten: die aktuelle und die nächste.`
    case 'shot': return 'Alle Werte deiner Karte zählen doppelt.'
  }
}

/** How often this player has to meet the condition. */
export function specialGoal(special: SpecialId, { shotGoal }: PlayerRules): number {
  return special === 'shot' ? shotGoal : SPECIAL_GOALS[special]
}

export function specialCondition(special: SpecialId, rules: PlayerRules): string {
  const goal = specialGoal(special, rules)
  switch (special) {
    case 'shield': return `Sag ${goal}-mal hintereinander denselben Wert an.`
    case 'flip': return `Verlier ${goal} Stiche mit mindestens ${rules.wideGap} Punkten Abstand zum Gewinner. Sie müssen nicht hintereinander kommen.`
    case 'junk': return `Verlier ${goal} Stiche hintereinander. Du hast ${rules.junk.length} pro Spiel: ${rules.junk.map((bonus) => `+${bonus}`).join(', ')}.`
    case 'allin': return `Gewinn ${goal} Stiche hintereinander.`
    case 'shot': return `Verlier ${goal} Stiche hintereinander.`
  }
}

/** What changes in the running trick, for everyone at the table. */
export function playedEffect(played: PlayedSpecial, all: readonly PlayedSpecial[], owner: string | null, onTurn: boolean): string {
  switch (played.special) {
    case 'shield': return `${owner ?? 'Du'} ${owner ? 'behält' : 'behältst'} die Karte${onTurn ? ` und ${owner ? 'bleibt' : 'bleibst'} am Zug` : ''}`
    case 'flip': {
      const flips = all.slice(0, all.indexOf(played) + 1).filter((entry) => entry.special === 'flip').length
      return flips % 2 === 1 ? 'Jetzt gewinnt der niedrigste Wert!' : 'Zurückgewendet: Der höchste Wert gewinnt!'
    }
    case 'junk': return `+${played.amount ?? 0} auf ${STAT_LABELS[played.stat as StatKey]}`
    case 'allin': return `Dieser Stich zählt als ${ALL_IN_TRICKS} und geht um 2 Karten!`
    case 'shot': return owner ? `Die Karte von ${owner} zählt doppelt!` : 'Deine Karte zählt doppelt!'
  }
}
