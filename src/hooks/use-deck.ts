import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from '@/hooks/use-toast'
import { catalogueKey, fetchCatalogue, playableCards } from '@/lib/catalogue'
import { buildDeck, standardDeck } from '@/lib/deck'
import { DECK_SIZE } from '@/lib/game-config'
import { errorMessage } from '@/lib/submissions'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/auth-store'
import type { Card } from '@/types'

const deckKey = (userId: string | undefined) => ['deck', userId]
const NONE: string[] = []
const NO_CARDS: Card[] = []

async function fetchDeck(userId: string): Promise<string[]> {
  const { data, error } = await supabase.from('deck_cards').select('card_id').eq('user_id', userId).eq('mode', 'classic').order('position')
  if (error) throw error
  return data.map((row) => row.card_id)
}

/** The deck that plays: the standard deck, extended by own cards. Guests play the plain standard deck, their own cards join once they have an account. Every change is saved at once. */
export function useDeck() {
  const userId = useAuthStore((state) => state.user?.id)
  const queryClient = useQueryClient()
  const catalogue = useQuery({ queryKey: catalogueKey(userId), queryFn: () => fetchCatalogue(userId), staleTime: 0 })
  const saved = useQuery({ queryKey: deckKey(userId), enabled: !!userId, queryFn: () => fetchDeck(userId!) })

  const { standard, unlocked, extra } = useMemo(() => {
    const cards = catalogue.data?.cards ?? []
    const standard = standardDeck(cards)
    const fixed = new Set(standard.map((card) => card.id))
    return {
      standard,
      unlocked: catalogue.data ? playableCards(catalogue.data).filter((card) => !fixed.has(card.id)) : [],
      extra: cards.length - standard.length,
    }
  }, [catalogue.data])
  const owned = userId ? unlocked : NO_CARDS
  // Cards that left the collection are no longer part of the deck.
  const ids = useMemo(() => (saved.data ?? NONE).filter((id) => owned.some((card) => card.id === id)), [saved.data, owned])

  const save = useMutation({
    // One after the other, each with the newest choice.
    scope: { id: 'deck' },
    mutationFn: async () => {
      const { error } = await supabase.rpc('save_deck', { p_mode: 'classic', p_card_ids: queryClient.getQueryData<string[]>(deckKey(userId)) ?? [] })
      if (error) throw error
    },
    onError: (error: unknown) => {
      toast({ title: 'Deck nicht gespeichert', description: errorMessage(error), variant: 'destructive' })
      void queryClient.invalidateQueries({ queryKey: deckKey(userId) })
    },
  })

  return {
    signedIn: !!userId,
    ready: catalogue.isSuccess && (!userId || saved.isSuccess),
    error: catalogue.error ?? saved.error,
    retry: () => { void catalogue.refetch(); if (userId) void saved.refetch() },
    standard,
    /** Own motifs in their best copy, strongest first. Standard cards are not listed: everyone has them. */
    owned,
    /** Motifs that can still be unlocked. */
    locked: Math.max(0, extra - unlocked.length),
    /** Motifs a guest has collected in this browser. */
    guestCards: userId ? 0 : unlocked.length,
    /** Own cards in the deck. */
    ids,
    /** What gets dealt when everyone receives `count` cards. */
    lineup: (count = DECK_SIZE) => buildDeck(owned.filter((card) => ids.includes(card.id)), standard, count),
    /** Puts a card in or takes it out. False when the deck is already full of own cards. */
    toggle: (id: string): boolean => {
      const next = ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id]
      if (next.length > DECK_SIZE) return false
      void queryClient.cancelQueries({ queryKey: deckKey(userId) })
      queryClient.setQueryData(deckKey(userId), next)
      save.mutate()
      return true
    },
    saving: save.isPending,
  }
}
