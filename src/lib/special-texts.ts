import type { StatKey } from '@/lib/quartett-engine'
import { HIGH_VALUE, JUNK_BONUS, junkBonus, specialGoal, WIDE_GAP, type PlayedSpecial, type SpecialId } from '@/lib/specials'
import { STAT_LABELS } from '@/types/card-stats'

/** Wording of the Special Actions. The rules are in `quartett-engine.ts`. */
export interface SpecialRules {
  sprint: boolean
  handMode: boolean
  /** Sperrmüll the viewer has played. */
  junkUsed: number
}

export const SPECIAL_NAMES: Record<SpecialId, string> = {
  shield: 'Schutzschild', flip: 'Matratze wenden', junk: 'Sperrmüll', allin: 'All In', shot: 'Schöner Schuss',
}

/** Fits under an emblem. */
export function specialTag(special: SpecialId, { junkUsed }: SpecialRules): string {
  switch (special) {
    case 'shield': return 'Schild'
    case 'flip': return 'Wenden'
    case 'junk': return junkBonus(junkUsed) > 0 ? `Müll +${junkBonus(junkUsed)}` : 'Müll leer'
    case 'allin': return 'All In'
    case 'shot': return 'Schuss'
  }
}

export function specialEffect(special: SpecialId, { sprint, handMode, junkUsed }: SpecialRules): string {
  switch (special) {
    case 'shield':
      if (handMode) return 'Verlierst du den Stich, zählt deine Karte trotzdem für dich.'
      return `Verlierst du den Stich, behältst du deine Karte.${sprint ? ' Und der Gewinner bekommt einen Stich weniger.' : ''}`
    case 'flip': return 'In diesem Stich gewinnt der niedrigste Wert.'
    case 'junk': return junkBonus(junkUsed) > 0
      ? `Ein Wert deiner Karte bekommt +${junkBonus(junkUsed)}.`
      : `Deine ${JUNK_BONUS.length} Sperrmüll sind verbraucht.`
    case 'allin': return `Der Stich geht um zwei Karten: die aktuelle und die nächste.${sprint ? ' Er zählt doppelt.' : ''}`
    case 'shot': return 'Alle Werte deiner Karte zählen doppelt.'
  }
}

export function specialCondition(special: SpecialId, { handMode }: SpecialRules): string {
  const goal = specialGoal(special, handMode)
  switch (special) {
    case 'shield': return `Ein Gegner sagt ${goal}-mal in Folge einen Wert über ${HIGH_VALUE} an.`
    case 'flip': return `Verlier ${goal} Stiche mit mindestens ${WIDE_GAP} Punkten Abstand zum Gewinner. Sie müssen nicht hintereinander kommen.`
    case 'junk': return `Verlier ${goal} Stiche hintereinander. Du hast ${JUNK_BONUS.length} pro Partie: ${JUNK_BONUS.map((bonus) => `+${bonus}`).join(', ')}.`
    case 'allin': return `Gewinn ${goal} Stiche hintereinander.`
    case 'shot': return `Verlier ${goal} Stiche hintereinander.`
  }
}

/** What changes in the running trick, for everyone at the table. */
export function playedEffect(played: PlayedSpecial, all: readonly PlayedSpecial[], owner: string | null, { sprint, handMode }: SpecialRules): string {
  switch (played.special) {
    case 'shield':
      if (handMode) return owner ? `Die Karte von ${owner} zählt auch bei einer Niederlage für ${owner}` : 'Deine Karte zählt auch bei einer Niederlage für dich'
      return `${owner ?? 'Du'} ${owner ? 'verliert' : 'verlierst'} in diesem Stich ${sprint ? 'weder Karte noch Stich' : 'keine Karte'}`
    case 'flip': {
      const flips = all.slice(0, all.indexOf(played) + 1).filter((entry) => entry.special === 'flip').length
      return flips % 2 === 1 ? 'Jetzt gewinnt der niedrigste Wert!' : 'Zurückgewendet: Der höchste Wert gewinnt!'
    }
    case 'junk': return `+${played.amount ?? 0} auf ${STAT_LABELS[played.stat as StatKey]}`
    case 'allin': return sprint ? 'Dieser Stich zählt doppelt und geht um 2 Karten!' : 'Dieser Stich geht um 2 Karten!'
    case 'shot': return owner ? `Die Karte von ${owner} zählt doppelt!` : 'Deine Karte zählt doppelt!'
  }
}
