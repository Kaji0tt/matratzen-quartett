/**
 * Modes for multiplayer rooms. Pure data with relative imports only,
 * so the browser and the `game` edge function (Deno) share one source.
 */
export type ModeId = 'classic' | 'quick' | 'sprint' | 'hand'

export interface RoomSettings {
  mode: ModeId
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = { mode: 'classic' }

/** What guests and everyone without a complete deck for the mode play with. */
export const DECK_INFO = { label: 'Zufallsdeck', hint: 'Eigene Decks nur mit Konto' }

export const MODES: Record<ModeId, { label: string; hint: string; deckSize: number; maxRounds: number; targetTricks: number | null; handMode?: boolean; rules?: string }> = {
  classic: { label: 'Klassisch', hint: '24 Karten · bis 40 Runden', deckSize: 24, maxRounds: 40, targetTricks: null },
  quick: { label: 'Schnell', hint: '16 Karten · bis 20 Runden', deckSize: 16, maxRounds: 20, targetTricks: null },
  sprint: { label: 'Sprint', hint: 'Wer zuerst 8 Stiche hat', deckSize: 24, maxRounds: 40, targetTricks: 8 },
  hand: { label: 'Handkarten', hint: '3 Karten zur Auswahl', deckSize: 24, maxRounds: 40, targetTricks: null, handMode: true,
    rules: 'Wer dran ist, sagt einen Wert an. Dann legen alle verdeckt eine ihrer drei Handkarten. Der höchste Wert gewinnt die Karten, und wer am Ende die meisten hat, siegt.' },
}

/** Order in the lobby and in the deck builder. */
export const MODE_ORDER: ModeId[] = ['classic', 'quick', 'sprint', 'hand']

/**
 * Cards in a player's own deck: what one of two players gets dealt. With more players only
 * some of them play (`pickLineup`). A deck counts only when it is complete; `save_deck` in
 * the database enforces the same sizes.
 */
export function playerDeckSize(mode: ModeId): number {
  return MODES[mode].deckSize / 2
}

/** A game needs at least this many approved catalogue cards. */
export const MIN_DECK_CARDS = 8
