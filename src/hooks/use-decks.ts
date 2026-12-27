import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { create } from 'zustand'
import { catalogueKey, fetchCatalogue, playableCards } from '@/lib/catalogue'
import { MODE_ORDER, playerDeckSize, type ModeId } from '@/lib/game-config'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/auth-store'

type Decks = Record<ModeId, string[]>

/** Unsaved changes survive closing the deck builder, e.g. when a game starts meanwhile. */
const useDrafts = create<{ drafts: Record<string, string[]>; setDraft: (key: string, ids: string[] | null) => void }>()((set) => ({
  drafts: {},
  setDraft: (key, ids) => set((state) => {
    const drafts = { ...state.drafts }
    if (ids) drafts[key] = ids
    else delete drafts[key]
    return { drafts }
  }),
}))

async function fetchDecks(userId: string): Promise<Decks> {
  const { data, error } = await supabase.from('deck_cards').select('mode,card_id').eq('user_id', userId).order('position')
  if (error) throw error
  return Object.fromEntries(MODE_ORDER.map((mode) => [mode, data.filter((row) => row.mode === mode).map((row) => row.card_id)])) as Decks
}

/** The signed-in player's decks, one per mode. A deck is a set of motifs, so no card repeats. */
export function useDecks() {
  const userId = useAuthStore((state) => state.user?.id)
  const queryClient = useQueryClient()
  const catalogue = useQuery({ queryKey: catalogueKey(userId), enabled: !!userId, queryFn: () => fetchCatalogue(userId!), staleTime: 0 })
  const saved = useQuery({ queryKey: ['decks', userId], enabled: !!userId, queryFn: () => fetchDecks(userId!) })
  const drafts = useDrafts((state) => state.drafts)
  const setDraft = useDrafts((state) => state.setDraft)

  const cards = useMemo(() => catalogue.data ? playableCards(catalogue.data) : [], [catalogue.data])
  const owned = useMemo(() => new Set(cards.map((card) => card.id)), [cards])
  const keyOf = (mode: ModeId) => `${userId}:${mode}`
  // Cards that were traded away since are no longer part of the deck.
  const savedDeck = (mode: ModeId) => (saved.data?.[mode] ?? []).filter((id) => owned.has(id))
  const deck = (mode: ModeId) => drafts[keyOf(mode)]?.filter((id) => owned.has(id)) ?? savedDeck(mode)
  const isDirty = (mode: ModeId) => {
    const before = savedDeck(mode)
    const now = deck(mode)
    return now.length !== before.length || now.some((id) => !before.includes(id))
  }

  const save = useMutation({
    mutationFn: async (mode: ModeId) => {
      const ids = deck(mode)
      const { error } = await supabase.rpc('save_deck', { p_mode: mode, p_card_ids: ids })
      if (error) throw error
      return { mode, ids, draft: drafts[keyOf(mode)] }
    },
    onSuccess: ({ mode, ids, draft }) => {
      queryClient.setQueryData<Decks>(['decks', userId], (current) => current && { ...current, [mode]: ids })
      // Keep what was changed while saving.
      if (useDrafts.getState().drafts[keyOf(mode)] === draft) setDraft(keyOf(mode), null)
    },
  })

  return {
    signedIn: !!userId,
    ready: catalogue.isSuccess && saved.isSuccess,
    error: catalogue.error ?? saved.error,
    retry: () => { void catalogue.refetch(); void saved.refetch() },
    cards,
    deck,
    savedDeck,
    isDirty,
    toggle: (mode: ModeId, id: string) => {
      const ids = deck(mode)
      if (ids.includes(id)) setDraft(keyOf(mode), ids.filter((entry) => entry !== id))
      else if (ids.length < playerDeckSize(mode)) setDraft(keyOf(mode), [...ids, id])
    },
    clear: (mode: ModeId) => setDraft(keyOf(mode), []),
    /** Fills the free places with the strongest cards that are not in the deck yet. */
    fill: (mode: ModeId) => {
      const ids = deck(mode)
      const rest = cards.map((card) => card.id).filter((id) => !ids.includes(id))
      setDraft(keyOf(mode), [...ids, ...rest].slice(0, playerDeckSize(mode)))
    },
    save,
  }
}
