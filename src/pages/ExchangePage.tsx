import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2, Repeat } from 'lucide-react'
import { CardDetailModal } from '@/components/cards/CardDetailModal'
import { DeckTile } from '@/components/deck/DeckTile'
import { StreetPageHeader } from '@/components/layout/StreetPageHeader'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useDeck } from '@/hooks/use-deck'
import { toast } from '@/hooks/use-toast'
import { catalogueKey, fetchCatalogue } from '@/lib/catalogue'
import { EXCHANGE_COUNT, exchangeableCopies, lostMotifs, type ExchangeCopy } from '@/lib/exchange'
import { errorMessage } from '@/lib/submissions'
import { supabase } from '@/lib/supabase'
import { getRarityLabel } from '@/lib/utils'
import { useAuthStore } from '@/store/auth-store'
import { useUnlockStore } from '@/store/unlock-store'
import type { Card } from '@/types'

interface ExchangeRequest {
  userId: string
  copyIds: string[]
  /** Stays the same when the request is repeated, so it never costs or brings cards twice. */
  requestId: string
}

async function exchange({ copyIds, requestId }: ExchangeRequest): Promise<Card> {
  const { data, error } = await supabase.rpc('exchange_cards', { p_copy_ids: copyIds, p_request_id: requestId })
  if (error) throw error
  const card = (data as { card?: Card } | null)?.card
  if (!card) throw new Error('Die Antwort des Tauschs ist ungültig.')
  return card
}

/** Trades five own copies for one new, random card. */
export function ExchangePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.user?.id)
  const catalogue = useQuery({ queryKey: catalogueKey(userId), queryFn: () => fetchCatalogue(userId), staleTime: 0 })
  const deck = useDeck()
  const addUnlock = useUnlockStore((state) => state.add)
  const showUnlock = useUnlockStore((state) => state.show)
  const [chosenIds, setChosenIds] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)
  const [detail, setDetail] = useState<Card | null>(null)

  const all = useMemo(() => catalogue.data ? exchangeableCopies(catalogue.data.cards, catalogue.data.copies) : [], [catalogue.data])
  const chosen = all.filter(({ id }) => chosenIds.includes(id))
  const full = chosen.length === EXCHANGE_COUNT
  const spares = all.filter(({ spare }) => spare)
  const lostIds = lostMotifs(catalogue.data?.copies ?? [], chosen.map(({ id }) => id))
  const lost = (catalogue.data?.cards ?? []).filter((card) => lostIds.includes(card.id))
  const lostFromDeck = lost.filter((card) => deck.ids.includes(card.id))

  const submit = useMutation({
    mutationFn: exchange,
    // Only when no answer arrived; a refusal of the database carries a code.
    retry: (count, error) => count < 2 && !(error as { code?: string }).code,
    onSuccess: (card, { userId, requestId }) => {
      setChosenIds([])
      const { profile, setProfile } = useAuthStore.getState()
      if (profile && profile.id === userId) {
        setProfile({ ...profile, cards_collected: Math.max(0, profile.cards_collected - EXCHANGE_COUNT) + 1 })
      }
      addUnlock(requestId, userId, [card])
      showUnlock(userId, requestId)
    },
    onError: (error: unknown) => toast({ title: 'Tausch fehlgeschlagen', description: errorMessage(error), variant: 'destructive' }),
    // Also after an error: the exchange may have happened although the answer never arrived.
    onSettled: (_card, _error, { userId }) => {
      setConfirming(false)
      return queryClient.invalidateQueries({ queryKey: catalogueKey(userId) })
    },
  })

  const tap = ({ id }: ExchangeCopy) => {
    if (submit.isPending) return
    if (chosenIds.includes(id)) setChosenIds(chosenIds.filter((entry) => entry !== id))
    else if (full) toast({ title: `Mehr als ${EXCHANGE_COUNT} Karten gehen nicht`, description: 'Nimm zuerst eine andere Karte heraus.' })
    else setChosenIds([...chosen.map((entry) => entry.id), id])
  }

  const header = <StreetPageHeader first="Karten" accent="Tausch" subtitle="5 alte gegen 1 neue" />
  const back = <button type="button" className="page-back deck-bar__back" aria-label="Zurück zur Sammlung" title="Zurück zur Sammlung" onClick={() => navigate('/collection')}><ArrowLeft aria-hidden="true" /></button>

  if (!userId) {
    return (
      <div className="street-screen deck-screen">
        {header}
        <div className="collection-empty">
          <Repeat className="h-12 w-12" aria-hidden="true" />
          <h3>Tauschen geht nur mit Konto</h3>
          <p>Mit einem Konto tauschst du {EXCHANGE_COUNT} deiner Karten gegen eine neue, zufällige.</p>
          <div className="deck-links"><Link to="/auth/register" className="deck-button deck-button--main">Konto erstellen</Link><Link to="/auth" className="deck-button">Anmelden</Link></div>
        </div>
        <div className="deck-bar">{back}</div>
      </div>
    )
  }

  return (
    <div className="street-screen deck-screen">
      {header}
      {catalogue.isError ? (
        <div className="collection-empty" role="alert"><p>{errorMessage(catalogue.error)}</p><button type="button" className="deck-button" onClick={() => void catalogue.refetch()}>Erneut laden</button></div>
      ) : !catalogue.isSuccess ? (
        <p className="deck-hint" role="status">Deine Karten werden geladen …</p>
      ) : (
        <>
          <p className="deck-hint">Wähle {EXCHANGE_COUNT} beliebige Karten. Dafür ziehst du eine neue, mit denselben Chancen wie nach einer Partie.</p>
          <div className="exchange-tools">
            <p className="deck-hint" role="status">
              {all.length < EXCHANGE_COUNT
                ? `Du hast ${all.length} von ${EXCHANGE_COUNT} nötigen Karten.`
                : `${spares.length === 1 ? '1 Karte' : `${spares.length} Karten`} doppelt`}
            </p>
            <button type="button" className="street-secondary" disabled={spares.length === 0 || submit.isPending}
              onClick={() => setChosenIds(spares.slice(0, EXCHANGE_COUNT).map(({ id }) => id))}>Doppelte wählen</button>
          </div>
          <ul className="deck-grid" aria-label="Deine Karten">
            {all.map((entry) => (
              <DeckTile key={entry.id} card={entry.card} chosen={chosenIds.includes(entry.id)} blocked={full}
                tag={entry.spare ? { text: 'Doppelt', className: 'deck-card__tag--spare' }
                  : deck.ids.includes(entry.card.id) ? { text: 'Im Deck' } : undefined}
                onTap={() => tap(entry)} onInfo={() => setDetail(entry.card)} />
            ))}
          </ul>
          <p className="deck-hint exchange-note">„Doppelt“ heißt: Ein mindestens gleich gutes Exemplar bleibt dir. Editor- und Creator-Karten lassen sich nicht tauschen und fehlen hier.</p>
        </>
      )}

      <div className="deck-bar">
        {back}
        <button type="button" className="deck-button deck-button--main" disabled={!full || submit.isPending} onClick={() => setConfirming(true)}>
          {submit.isPending ? <Loader2 className="play-spinner" aria-hidden="true" /> : <Repeat aria-hidden="true" />}
          {full ? 'Gegen neue Karte tauschen' : `${chosen.length} / ${EXCHANGE_COUNT} Karten`}
        </button>
      </div>

      <Dialog open={confirming} onOpenChange={(open) => { if (!submit.isPending) setConfirming(open) }}>
        <DialogContent className="exchange-confirm">
          <DialogTitle>{EXCHANGE_COUNT} Karten abgeben?</DialogTitle>
          <DialogDescription>Du bekommst eine neue, zufällige Karte. Die {EXCHANGE_COUNT} sind danach endgültig weg.</DialogDescription>
          <ul>{chosen.map(({ id, card }) => <li key={id}><b>{card.name}</b><span>{getRarityLabel(card.rarity)}</span></li>)}</ul>
          {lost.length > 0 && (
            <p className="exchange-confirm__warning" role="alert">
              Dein letztes Exemplar: {lost.map((card) => card.name).join(', ')}.
              {lostFromDeck.length > 0 && ` Aus deinem Deck fällt damit: ${lostFromDeck.map((card) => card.name).join(', ')}.`}
            </p>
          )}
          <div className="deck-links">
            <button type="button" className="deck-button" disabled={submit.isPending} onClick={() => setConfirming(false)}>Abbrechen</button>
            <button type="button" className="deck-button deck-button--main" disabled={!full || submit.isPending}
              onClick={() => submit.mutate({ userId, copyIds: chosen.map(({ id }) => id), requestId: crypto.randomUUID() })}>
              {submit.isPending ? <Loader2 className="play-spinner" aria-hidden="true" /> : <Repeat aria-hidden="true" />}Tauschen
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {detail && <CardDetailModal slides={[{ id: detail.id, card: detail, owned: true }]} onClose={() => setDetail(null)} />}
    </div>
  )
}
