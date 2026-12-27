/** Trading in the browser. The functions in the database enforce every rule. */
import { readCardStatModifiers, type CollectibleCondition } from '@/lib/card-condition'
import { supabase } from '@/lib/supabase'
import type { Card } from '@/types'

export const MAX_OFFERED_CARDS = 5
export const MAX_COINS = 100_000

/** One copy with the values it plays with. */
export interface TradeCopy {
  id: string
  card: Card
}

export interface Listing extends TradeCopy {
  seller: string
  /** Null: only open to offers. */
  price: number | null
}

export interface TradeOffer {
  id: string
  incoming: boolean
  partner: string
  wanted: TradeCopy
  offered: TradeCopy[]
  coins: number
  expiresAt: string
}

export const marketKey = (userId: string | undefined) => ['trade-market', userId]
export const offersKey = (userId: string | undefined) => ['trade-offers', userId]

const COPY = 'id,card_id,collectible_condition,stat_modifiers'

interface CopyRow { id: string; card_id: string; collectible_condition: CollectibleCondition | null; stat_modifiers: unknown }

/** Undefined when the motif is no longer in the catalogue. */
function toCopy(row: CopyRow, cards: Map<string, Card>): TradeCopy | undefined {
  const card = cards.get(row.card_id)
  return card && {
    id: row.id,
    card: { ...card, collectible_condition: row.collectible_condition ?? undefined, stat_modifiers: readCardStatModifiers(row.stat_modifiers) ?? undefined, copy_kind: undefined },
  }
}

const byId = (cards: Card[]) => new Map(cards.map((card) => [card.id, card]))

/** Everything other players have on the market, newest first. */
export async function fetchMarket(userId: string, catalogue: Card[]): Promise<Listing[]> {
  const { data, error } = await supabase.from('user_cards')
    .select(`${COPY},trade_price,profiles!user_cards_user_id_fkey!inner(username,is_banned)`)
    .eq('is_for_trade', true).neq('user_id', userId).eq('profiles.is_banned', false)
    .order('acquired_at', { ascending: false }).order('id')
  if (error) throw error
  const cards = byId(catalogue)
  return data.flatMap((row) => {
    const copy = toCopy(row, cards)
    return copy ? [{ ...copy, seller: row.profiles.username, price: row.trade_price }] : []
  })
}

/** Open offers from and to this player. */
export async function fetchOffers(userId: string, catalogue: Card[]): Promise<TradeOffer[]> {
  const { data, error } = await supabase.from('trade_offers')
    .select(`id,sender_id,offered_coins,expires_at,
      sender:profiles!trade_offers_sender_id_fkey(username),receiver:profiles!trade_offers_receiver_id_fkey(username),
      trade_offer_cards(side,user_cards(${COPY}))`)
    .eq('status', 'pending').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false })
  if (error) throw error
  const cards = byId(catalogue)
  return data.flatMap((row) => {
    const incoming = row.sender_id !== userId
    const side = (name: string) => row.trade_offer_cards.filter((entry) => entry.side === name)
      .map((entry) => entry.user_cards && toCopy(entry.user_cards, cards))
    const [wanted] = side('requested')
    const offered = side('offered')
    // An offer that can't be shown completely must not be accepted by mistake.
    if (!wanted || offered.some((copy) => !copy)) return []
    return [{
      id: row.id, incoming, partner: (incoming ? row.sender : row.receiver)?.username ?? 'Unbekannt',
      wanted, offered: offered.filter((copy) => !!copy), coins: row.offered_coins, expiresAt: row.expires_at,
    }]
  })
}

async function run(call: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await call
  if (error) throw error
}

export const listCard = (copyId: string, price: number | null) =>
  run(supabase.rpc('list_card', { p_copy_id: copyId, ...(price !== null && { p_price: price }) }))
export const unlistCard = (copyId: string) => run(supabase.rpc('unlist_card', { p_copy_id: copyId }))
export const buyCard = (copyId: string, price: number) => run(supabase.rpc('buy_card', { p_copy_id: copyId, p_price: price }))
export const makeOffer = (copyId: string, offered: string[], coins: number) =>
  run(supabase.rpc('make_trade_offer', { p_copy_id: copyId, p_offered: offered, p_coins: coins }))
export const answerOffer = (offerId: string, status: 'accepted' | 'declined' | 'cancelled') =>
  run(supabase.rpc('answer_trade_offer', { p_offer_id: offerId, p_status: status }))

/** Whole coins from a text field; null when it is no valid amount. */
export function readCoins(text: string): number | null {
  const value = text.trim() === '' ? 0 : Number(text)
  return Number.isInteger(value) && value >= 0 && value <= MAX_COINS ? value : null
}
