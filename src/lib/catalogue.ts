import { getCopyKind, getModifierTotal, readCardStatModifiers, selectCollectionCopy, type CollectionCopy } from '@/lib/card-condition'
import { byStrength } from '@/lib/deck'
import { readGuestCards } from '@/lib/pending-rewards'
import { supabase } from '@/lib/supabase'
import { GUEST } from '@/store/unlock-store'
import type { Card } from '@/types'

/** All approved cards plus the copies one account owns, or a guest keeps in this browser. Query key: `catalogueKey(userId)`. */
export async function fetchCatalogue(userId: string | undefined) {
  const [cardResult, ownershipResult] = await Promise.all([
    supabase.from('cards').select('*, profiles!cards_photographer_id_fkey(username)').eq('is_approved', true).order('created_at', { ascending: false }),
    userId
      ? supabase.from('user_cards').select('id,card_id,user_id,acquisition_type,manual_entry_id,collectible_condition,stat_modifiers').eq('user_id', userId).order('acquired_at', { ascending: false }).order('id')
      : {
          data: readGuestCards().map((card) => ({
            id: card.copyId, card_id: card.id, user_id: GUEST, acquisition_type: 'achievement', manual_entry_id: null,
            collectible_condition: card.collectible_condition ?? null, stat_modifiers: card.stat_modifiers ?? null,
          })),
          error: null,
        },
  ])
  if (cardResult.error) throw cardResult.error
  if (ownershipResult.error) throw ownershipResult.error
  const copies = ownershipResult.data.map((copy) => {
    const stat_modifiers = readCardStatModifiers(copy.stat_modifiers)
    if (!stat_modifiers) throw new Error('Für ein Sammlungsexemplar fehlen die Kartenwert-Änderungen.')
    return { ...copy, stat_modifiers }
  })
  const cards: Card[] = cardResult.data.map((row) => {
    const copy = selectCollectionCopy(copies, row.id, row.photographer_id)
    return {
      id: row.id, name: row.name, description: row.description, rarity: row.rarity,
      image_url: row.image_url, location: row.location, city: row.city, country: row.country,
      stats: {
        witterung: row.stat_witterung, flecken: row.stat_flecken, ambiente: row.stat_ambiente,
        komfort: row.stat_komfort, charakter: row.stat_charakter,
      },
      collectible_condition: copy?.collectible_condition,
      stat_modifiers: copy?.stat_modifiers,
      copy_kind: copy ? getCopyKind(copy, row.photographer_id) : undefined,
      photographer_id: row.photographer_id,
      photographer_username: row.photographer_username ?? row.profiles?.username ?? 'Unbekannt',
      created_at: row.created_at, is_approved: row.is_approved, report_count: row.report_count,
      notes: row.notes ?? undefined,
      attributes: row.stats_need_review ? [{ key: 'Werteprüfung', value: 'Migrierte Werte bitte prüfen. Frühere Fleckenwerte wurden wiederverwendet; ohne frühere Bewertung gilt vorläufig 50.' }] : [],
    }
  })
  return { cards, ownedIds: copies.map((row) => row.card_id), copies }
}

export const catalogueKey = (userId: string | undefined) => ['catalogue', userId]

export type Catalogue = Awaited<ReturnType<typeof fetchCatalogue>>

/** One entry per owned motif in its best copy, which is also the one the game server plays. Strongest first. */
export function playableCards({ cards, copies }: Pick<Catalogue, 'cards'> & { copies: (CollectionCopy & { stat_modifiers: NonNullable<CollectionCopy['stat_modifiers']> })[] }): Card[] {
  return cards.flatMap((card) => {
    const best = copies.filter((copy) => copy.card_id === card.id)
      .sort((a, b) => getModifierTotal(b.stat_modifiers) - getModifierTotal(a.stat_modifiers))[0]
    return best ? [{
      ...card, collectible_condition: best.collectible_condition, stat_modifiers: best.stat_modifiers, copy_kind: getCopyKind(best, card.photographer_id),
    }] : []
  }).sort(byStrength)
}
