/**
 * Decks and modes for multiplayer rooms. Pure data with relative imports only,
 * so the browser and the `game` edge function (Deno) share one source.
 */
import { DEMO_CARDS } from './demo-cards.ts'
import type { Card, CardStats, Rarity } from '../types/index.ts'

export type DeckId = 'street' | 'community'
export type ModeId = 'classic' | 'quick' | 'sprint'

export interface RoomSettings {
  deck: DeckId
  mode: ModeId
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = { deck: 'street', mode: 'classic' }

export const DECKS: Record<DeckId, { label: string; hint: string }> = {
  street: { label: 'Straßen-Starter', hint: 'Fester Satz, immer verfügbar' },
  community: { label: 'Community-Funde', hint: 'Freigegebene Einreichungen' },
}

export const MODES: Record<ModeId, { label: string; hint: string; deckSize: number; maxRounds: number; targetTricks: number | null }> = {
  classic: { label: 'Klassisch', hint: '24 Karten · bis 40 Runden', deckSize: 24, maxRounds: 40, targetTricks: null },
  quick: { label: 'Schnell', hint: '16 Karten · bis 20 Runden', deckSize: 16, maxRounds: 20, targetTricks: null },
  sprint: { label: 'Sprint', hint: 'Wer zuerst 8 Stiche hat', deckSize: 24, maxRounds: 40, targetTricks: 8 },
}

export const MIN_COMMUNITY_CARDS = 8

function starter(id: string, name: string, rarity: Rarity, city: string, location: string, stats: CardStats, description: string): Card {
  return {
    id: `street-${id}`, name, description, rarity, image_url: '', location, city, country: 'DE', stats,
    photographer_id: 'street-starter', photographer_username: 'strassen-starter', created_at: '2026-01-01T00:00:00Z',
    is_approved: true, report_count: 0, attributes: [],
  }
}

/** A fixed deck that works without a connection to the card catalogue. */
export const STREET_STARTER_DECK: Card[] = [
  ...DEMO_CARDS,
  starter('01', 'Die solide Bordsteinliege', 'common', 'Berlin', 'Sonnenallee', { witterung: 25, flecken: 35, ambiente: 45, komfort: 90, charakter: 30 }, 'Unaufgeregt, ehrlich, erstaunlich bequem.'),
  starter('02', 'Altbau-Auslegeware', 'common', 'Leipzig', 'Karli', { witterung: 50, flecken: 55, ambiente: 30, komfort: 55, charakter: 95 }, 'Stuck an der Decke, Muster auf dem Bezug.'),
  starter('03', 'Der Kiez-Kokon', 'rare', 'Hamburg', 'Schanze', { witterung: 95, flecken: 65, ambiente: 45, komfort: 20, charakter: 65 }, 'Drei Winter, null Reue.'),
  starter('04', 'Parkbank-Palast', 'common', 'Köln', 'Ehrenfeld', { witterung: 35, flecken: 45, ambiente: 95, komfort: 40, charakter: 65 }, 'Lage, Lage, Lage.'),
  starter('05', 'Federkern auf Abwegen', 'common', 'Dortmund', 'Nordstadt', { witterung: 45, flecken: 95, ambiente: 35, komfort: 65, charakter: 40 }, 'Eine Feder zeigt bereits den Weg nach draußen.'),
  starter('06', 'Bürgersteig-Bonanza', 'common', 'Bremen', 'Viertel', { witterung: 60, flecken: 40, ambiente: 55, komfort: 50, charakter: 45 }, 'Der Durchschnitt, den alle unterschätzen.'),
  starter('07', 'Königin der Kante', 'rare', 'Dresden', 'Neustadt', { witterung: 30, flecken: 20, ambiente: 85, komfort: 75, charakter: 70 }, 'Thront hochkant am Fahrradständer.'),
  starter('08', 'Der Bordstein-Baron', 'rare', 'Hannover', 'Linden', { witterung: 70, flecken: 60, ambiente: 60, komfort: 35, charakter: 85 }, 'Trägt seine Flecken wie Orden.'),
  starter('09', 'Graf von Gammel', 'epic', 'Berlin', 'Wedding', { witterung: 92, flecken: 88, ambiente: 40, komfort: 15, charakter: 80 }, 'Adel verpflichtet. Zu nichts.'),
  starter('10', 'Die Samtige Seuche', 'epic', 'Frankfurt', 'Bahnhofsviertel', { witterung: 55, flecken: 97, ambiente: 70, komfort: 45, charakter: 60 }, 'Samtbezug, Vergangenheit unbekannt.'),
  starter('11', 'Schlafstätte des Schicksals', 'epic', 'Nürnberg', 'Gostenhof', { witterung: 40, flecken: 30, ambiente: 98, komfort: 70, charakter: 75 }, 'Lehnt an genau der richtigen Wand.'),
  starter('12', 'Der Heilige Lattenrost', 'legendary', 'Münster', 'Kreuzviertel', { witterung: 20, flecken: 10, ambiente: 90, komfort: 99, charakter: 90 }, 'Gesichtet von wenigen. Geschlafen auf ihm: niemand.'),
  starter('13', 'Miefkönig der Nacht', 'legendary', 'Hamburg', 'St. Pauli', { witterung: 99, flecken: 95, ambiente: 80, komfort: 10, charakter: 95 }, 'Erscheint nur nach Mitternacht.'),
  starter('14', 'Mief im Morgenrot', 'common', 'Stuttgart', 'Heslach', { witterung: 75, flecken: 70, ambiente: 50, komfort: 30, charakter: 35 }, 'Morgens um sechs noch feucht vom Tau.'),
  starter('15', 'Futon des Feierabends', 'common', 'Mainz', 'Neustadt', { witterung: 30, flecken: 25, ambiente: 40, komfort: 80, charakter: 55 }, 'Flach, fest, fast schon Möbel.'),
  starter('16', 'Wasserbett-Wrack', 'rare', 'Kiel', 'Gaarden', { witterung: 85, flecken: 50, ambiente: 75, komfort: 25, charakter: 90 }, 'Leer. Zum Glück.'),
  starter('17', 'Schaumstoff-Sensation', 'common', 'Essen', 'Rüttenscheid', { witterung: 20, flecken: 60, ambiente: 25, komfort: 85, charakter: 20 }, 'Neuwertig. Verdächtig neuwertig.'),
  starter('18', 'Hochbett-Hoffnung', 'rare', 'Freiburg', 'Stühlinger', { witterung: 45, flecken: 35, ambiente: 88, komfort: 60, charakter: 78 }, 'Wartet vor dem Wohnheim auf das nächste Semester.'),
]
