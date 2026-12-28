import {
  blanketReach, BUGS_POINTS, FAVORITE_BONUS, FRESH_POINTS, LAST_SHEET_BONUS, LAST_SHEET_CARDS, LUCK_CHANCE, MEMORY_BONUS,
  rulesFor, stacksOf, type AugmentId, type PickedAugment,
} from '@/lib/augments'
import { JUNK_BONUS } from '@/lib/specials'
import { STAT_LABELS } from '@/types/card-stats'

/** Wording of the augments. The rules are in `augments.ts` and `quartett-engine.ts`. */
export const AUGMENT_NAMES: Record<AugmentId, string> = {
  fresh: 'Neu bezogen', favorite: 'Stammplatz', lastsheet: 'Letztes Laken', xray: 'Röntgenblick', lightweight: 'Leichtgewicht',
  junkplus: 'Sperrmüll-Abo', memory: 'Memory-Schaum', blackfriday: 'Black Friday', bugs: 'Bettwanzen', sidesleeper: 'Seitenschläfer', blanket: 'Decke klauen',
}

const percent = (stacks: number) => `${Math.round(LUCK_CHANCE * stacks * 100)} %`

/** What `stacks` of the same augment do together. */
export function augmentEffect(id: AugmentId, stacks = 1): string {
  const many = Array.from({ length: stacks }, () => ({ id }))
  switch (id) {
    case 'fresh': return `Karten, die du gewinnst, bekommen ${FRESH_POINTS * stacks} zufällig verteilte Punkte.`
    case 'favorite': return `Ein Wert deiner Wahl zählt bei dir immer +${FAVORITE_BONUS}.`
    case 'lastsheet': return `Mit höchstens ${LAST_SHEET_CARDS} Karten zählen alle deine Werte +${LAST_SHEET_BONUS * stacks}.`
    case 'xray': return `Bist du dran, siehst du mit ${percent(stacks)} Chance die Karten der anderen.`
    case 'lightweight': return `Matratze wenden zählt schon Niederlagen ab ${rulesFor(many).wideGap} Punkten Abstand.`
    case 'junkplus': return stacks === 1
      ? `Du bekommst pro Spiel einen Sperrmüll mehr, mit +${JUNK_BONUS[0]}.`
      : `Du bekommst pro Spiel ${stacks} Sperrmüll mehr, je mit +${JUNK_BONUS[0]}.`
    case 'memory': return `Rettet dein Schutzschild eine Karte, bekommt ihr gespielter Wert +${MEMORY_BONUS * stacks}.`
    case 'blackfriday': return `Schöner Schuss ist schon nach ${rulesFor(many).shotGoal} Niederlagen in Folge bereit.`
    case 'bugs': return `Karten, die dir jemand abnimmt, verlieren ${BUGS_POINTS * stacks} zufällig verteilte Punkte.`
    case 'sidesleeper': return `Bist du dran, darfst du mit ${percent(stacks)} Chance deine Karte nach unten legen.`
    case 'blanket': return `${stacks === 1 ? 'Fehlt dir höchstens 1 Punkt' : `Fehlen dir höchstens ${blanketReach(many)} Punkte`}, gewinnst du den Stich trotzdem. Gleichstände auch.`
  }
}

/** Short news after a trick. */
export function augmentNews(id: AugmentId, augments: readonly PickedAugment[] | undefined): string {
  const stacks = stacksOf(augments, id)
  const points = id === 'fresh' ? ` +${FRESH_POINTS * stacks}` : id === 'memory' ? ` +${MEMORY_BONUS * stacks}` : id === 'bugs' ? ` −${BUGS_POINTS * stacks}` : ''
  return `${AUGMENT_NAMES[id]}${points}`
}

/** One line for everybody with the same news. */
export function groupNews(news: { augment: AugmentId; who: string; text: string }[]): { augment: AugmentId; who: string; text: string }[] {
  const lines = new Map<string, { augment: AugmentId; who: string; text: string }>()
  for (const entry of news) {
    const line = lines.get(entry.text)
    lines.set(entry.text, line ? { ...line, who: `${line.who}, ${entry.who}` } : entry)
  }
  return [...lines.values()]
}

export interface AugmentGroup {
  id: AugmentId
  stacks: number
  effect: string
}

/** Equal augments as one entry, in the order they were picked. */
export function groupAugments(augments: readonly PickedAugment[] | undefined): AugmentGroup[] {
  const picked = augments ?? []
  return [...new Set(picked.map((augment) => augment.id))].map((id) => {
    const stacks = stacksOf(picked, id)
    if (id !== 'favorite') return { id, stacks, effect: augmentEffect(id, stacks) }
    const stats = picked.flatMap((augment) => augment.id === 'favorite' && augment.stat ? [augment.stat] : [])
    const parts = [...new Set(stats)].map((stat) => `${STAT_LABELS[stat]} +${FAVORITE_BONUS * stats.filter((entry) => entry === stat).length}`)
    return { id, stacks, effect: `Zählt immer mehr: ${parts.join(', ')}.` }
  })
}

/** What choosing it (again) changes. */
export function offerEffect(id: AugmentId, owned: readonly PickedAugment[] | undefined): string {
  return augmentEffect(id, id === 'favorite' ? 1 : stacksOf(owned, id) + 1)
}
