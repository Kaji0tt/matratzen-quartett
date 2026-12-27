import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Coins, Loader2, Recycle } from 'lucide-react'
import { CardDetailModal } from '@/components/cards/CardDetailModal'
import { DeckTile } from '@/components/deck/DeckTile'
import { StreetPageHeader } from '@/components/layout/StreetPageHeader'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useDecks } from '@/hooks/use-decks'
import { toast } from '@/hooks/use-toast'
import { RARITY_ORDER } from '@/lib/booster-odds'
import { catalogueKey, fetchCatalogue } from '@/lib/catalogue'
import { cardStrength } from '@/lib/deck'
import { MODE_ORDER } from '@/lib/game-config'
import { lostMotifs, RECYCLE_COUNT, RECYCLE_REWARDS, recyclableCopies, type RecyclableCopy } from '@/lib/recycling'
import { errorMessage } from '@/lib/submissions'
import { supabase } from '@/lib/supabase'
import { getRarityLabel } from '@/lib/utils'
import { useAuthStore } from '@/store/auth-store'
import type { Card, Rarity } from '@/types'

async function recycle(copyIds: string[], requestId: string): Promise<{ reward: number; coins: number }> {
  const { data, error } = await supabase.rpc('recycle_cards', { p_copy_ids: copyIds, p_request_id: requestId })
  if (error) throw error
  if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.reward !== 'number' || typeof data.coins !== 'number') {
    throw new Error('Die Antwort des Recyclings ist ungültig.')
  }
  return { reward: data.reward, coins: data.coins }
}

/** Trades five copies of one rarity for coins. */
export function RecyclingPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.user?.id)
  const catalogue = useQuery({ queryKey: catalogueKey(userId), enabled: !!userId, queryFn: () => fetchCatalogue(userId!), staleTime: 0 })
  const balance = useQuery({
    queryKey: ['booster-balance', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('coins').eq('id', userId!).single()
      if (error) throw error
      return data.coins
    },
    staleTime: 15_000,
  })
  const decks = useDecks()
  const [rarity, setRarity] = useState<Rarity>('common')
  const [chosenIds, setChosenIds] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)
  const [detail, setDetail] = useState<Card | null>(null)
  // Stays the same when a failed request is repeated, so it can never pay or destroy twice.
  const request = useRef<{ key: string; id: string } | null>(null)

  // Copies on the market may leave the collection any time, so they neither count nor get recycled.
  const kept = useMemo(() => (catalogue.data?.copies ?? []).filter((copy) => !copy.is_for_trade), [catalogue.data])
  const all = useMemo(() => recyclableCopies(catalogue.data?.cards ?? [], kept), [catalogue.data, kept])
  const ofRarity = (value: Rarity) => all.filter(({ card }) => card.rarity === value)
  const shown = ofRarity(rarity)
  const chosen = shown.filter(({ id }) => chosenIds.includes(id))
  const full = chosen.length === RECYCLE_COUNT
  const reward = RECYCLE_REWARDS[rarity]
  const spares = shown.filter(({ spare }) => spare)

  const lostIds = lostMotifs(kept, chosen.map(({ id }) => id))
  const inDeck = (cardId: string) => MODE_ORDER.some((mode) => decks.deck(mode).includes(cardId))
  const lost = chosen.filter(({ card }, index) => lostIds.includes(card.id) && chosen.findIndex((other) => other.card.id === card.id) === index)
  const lostFromDeck = lost.filter(({ card }) => inDeck(card.id))

  const select = (value: Rarity) => { setRarity(value); setChosenIds([]) }
  const tap = ({ id }: RecyclableCopy) => {
    if (chosenIds.includes(id)) setChosenIds(chosenIds.filter((entry) => entry !== id))
    else if (full) toast({ title: `Mehr als ${RECYCLE_COUNT} Karten gehen nicht`, description: 'Nimm zuerst eine andere Karte heraus.' })
    else setChosenIds([...chosen.map((entry) => entry.id), id])
  }

  const submit = useMutation({
    mutationFn: (ids: string[]) => {
      const key = [...ids].sort().join()
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() }
      return recycle(ids, request.current.id)
    },
    onSuccess: ({ reward: received, coins }) => {
      setChosenIds([])
      queryClient.setQueryData(['booster-balance', userId], coins)
      const { profile, setProfile } = useAuthStore.getState()
      if (profile && profile.id === userId) {
        setProfile({ ...profile, coins, cards_collected: Math.max(0, profile.cards_collected - RECYCLE_COUNT) })
      }
      toast({ title: `+${received} Münzen`, description: `${RECYCLE_COUNT} Karten wurden recycelt.` })
    },
    onError: (error: unknown) => toast({ title: 'Recycling fehlgeschlagen', description: errorMessage(error), variant: 'destructive' }),
    // Also after an error: the copies may be gone although the answer never arrived.
    onSettled: () => {
      setConfirming(false)
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: catalogueKey(userId) }),
        queryClient.invalidateQueries({ queryKey: ['booster-balance', userId] }),
      ])
    },
  })

  const back = <button type="button" className="page-back deck-bar__back" aria-label="Zurück zur Sammlung" title="Zurück zur Sammlung" onClick={() => navigate('/collection')}><ArrowLeft aria-hidden="true" /></button>

  if (!userId) {
    return (
      <div className="street-screen deck-screen">
        <StreetPageHeader first="Sperr" accent="Gut" subtitle="Karten recyceln" />
        <div className="collection-empty">
          <Recycle className="h-12 w-12" aria-hidden="true" />
          <h3>Recyceln geht nur mit Konto</h3>
          <p>Mit einem Konto sammelst du Karten und tauschst {RECYCLE_COUNT} der gleichen Seltenheit gegen Münzen.</p>
          <div className="deck-links"><Link to="/auth/register" className="deck-button deck-button--main">Registrieren</Link><Link to="/auth" className="deck-button">Anmelden</Link></div>
        </div>
        <div className="deck-bar">{back}</div>
      </div>
    )
  }

  return (
    <div className="street-screen deck-screen">
      <StreetPageHeader first="Sperr" accent="Gut" subtitle="Karten recyceln" />
      <p className="coins-balance recycle-wallet">
        <Coins aria-hidden="true" /><span>Dein Guthaben</span>
        <strong>{balance.data?.toLocaleString('de-DE') ?? '…'}</strong>
      </p>
      <div className="deck-modes" role="group" aria-label="Seltenheit">
        {RARITY_ORDER.map((value) => (
          <button key={value} type="button" aria-pressed={value === rarity} disabled={submit.isPending} onClick={() => select(value)}>
            <strong>{getRarityLabel(value)}</strong>
            <span className="recycle-reward" aria-label={`${RECYCLE_REWARDS[value]} Münzen`}>+{RECYCLE_REWARDS[value]}</span>
          </button>
        ))}
      </div>

      {catalogue.isError ? (
        <div className="collection-empty" role="alert"><p>{errorMessage(catalogue.error)}</p><button type="button" className="deck-button" onClick={() => void catalogue.refetch()}>Erneut laden</button></div>
      ) : !catalogue.isSuccess ? (
        <p className="deck-hint" role="status">Deine Karten werden geladen …</p>
      ) : (
        <>
          <div className="recycle-tools">
            <p className="deck-hint" role="status">
              {shown.length < RECYCLE_COUNT
                ? `Du hast ${shown.length} von ${RECYCLE_COUNT} nötigen Karten dieser Seltenheit.`
                : `${RECYCLE_COUNT} Karten bringen ${reward} Münzen. Du hast ${spares.length} doppelte.`}
            </p>
            <button type="button" className="street-secondary" disabled={spares.length === 0 || submit.isPending}
              onClick={() => setChosenIds(spares.slice(0, RECYCLE_COUNT).map(({ id }) => id))}>Doppelte wählen</button>
          </div>
          <ul className="deck-grid" aria-label={`Deine Karten: ${getRarityLabel(rarity)}`}>
            {shown.map((entry) => (
              <DeckTile key={entry.id} card={entry.card} chosen={chosenIds.includes(entry.id)} blocked={full}
                tag={entry.spare ? { text: 'Doppelt', className: 'deck-card__tag--spare' }
                  : inDeck(entry.card.id) ? { text: 'Im Deck' } : undefined}
                onTap={() => { if (!submit.isPending) tap(entry) }} onInfo={() => setDetail(entry.card)} />
            ))}
          </ul>
          <p className="deck-hint">„Doppelt“ heißt: Ein mindestens gleich gutes Exemplar bleibt dir. Editor- und Creator-Karten lassen sich nicht recyceln und fehlen hier, ebenso Karten, die du gerade im Handel anbietest.</p>
        </>
      )}

      <div className="deck-bar">
        {back}
        <button type="button" className="deck-button deck-button--main" disabled={!full || submit.isPending} onClick={() => setConfirming(true)}>
          {submit.isPending ? <Loader2 className="play-spinner" aria-hidden="true" /> : <Recycle aria-hidden="true" />}
          {full ? `Recyceln für ${reward} Münzen` : `${chosen.length} / ${RECYCLE_COUNT} Karten`}
        </button>
      </div>

      <Dialog open={confirming} onOpenChange={(open) => { if (!submit.isPending) setConfirming(open) }}>
        <DialogContent className="recycle-confirm">
          <DialogTitle>{RECYCLE_COUNT} Karten zerstören?</DialogTitle>
          <DialogDescription>Du bekommst {reward} Münzen. Die Karten sind danach endgültig weg.</DialogDescription>
          <ul>{chosen.map(({ id, card }) => <li key={id}><b>{card.name}</b><span>Stärke {Math.round(cardStrength(card))}</span></li>)}</ul>
          {lost.length > 0 && (
            <p className="recycle-confirm__warning" role="alert">
              Dein letztes Exemplar: {lost.map(({ card }) => card.name).join(', ')}.
              {lostFromDeck.length > 0 && ` Aus deinen Decks fällt damit: ${lostFromDeck.map(({ card }) => card.name).join(', ')}. Ein unvollständiges Deck wird im Spiel durch ein Zufallsdeck ersetzt.`}
            </p>
          )}
          <div className="deck-links">
            <button type="button" className="deck-button" disabled={submit.isPending} onClick={() => setConfirming(false)}>Abbrechen</button>
            <button type="button" className="deck-button deck-button--main" disabled={!full || submit.isPending} onClick={() => submit.mutate(chosen.map(({ id }) => id))}>
              {submit.isPending ? <Loader2 className="play-spinner" aria-hidden="true" /> : <Recycle aria-hidden="true" />}Zerstören
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {detail && <CardDetailModal slides={[{ id: detail.id, card: detail, owned: true }]} onClose={() => setDetail(null)} />}
    </div>
  )
}
