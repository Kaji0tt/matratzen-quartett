/**
 * Modes for multiplayer rooms. Pure data with relative imports only,
 * so the browser and the `game` edge function (Deno) share one source.
 */
export type ModeId = 'classic' | 'quick' | 'sprint'

export interface RoomSettings {
  mode: ModeId
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = { mode: 'classic' }

/** Every room plays with the approved cards from the `cards` table, dealt at random. */
export const DECK_INFO = { label: 'Echte Straßenfunde', hint: 'Alle freigegebenen Karten' }

export const MODES: Record<ModeId, { label: string; hint: string; deckSize: number; maxRounds: number; targetTricks: number | null }> = {
  classic: { label: 'Klassisch', hint: '24 Karten · bis 40 Runden', deckSize: 24, maxRounds: 40, targetTricks: null },
  quick: { label: 'Schnell', hint: '16 Karten · bis 20 Runden', deckSize: 16, maxRounds: 20, targetTricks: null },
  sprint: { label: 'Sprint', hint: 'Wer zuerst 8 Stiche hat', deckSize: 24, maxRounds: 40, targetTricks: 8 },
}

/** A game needs at least this many approved catalogue cards. */
export const MIN_DECK_CARDS = 8
