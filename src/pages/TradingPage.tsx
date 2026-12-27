import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowLeftRight, Coins, Loader2 } from 'lucide-react'
import { CardDetailModal } from '@/components/cards/CardDetailModal'
import { DeckTile } from '@/components/deck/DeckTile'
import { StreetPageHeader } from '@/components/layout/StreetPageHeader'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useDecks } from '@/hooks/use-decks'
import { notificationsKey } from '@/hooks/use-notifications'
import { toast } from '@/hooks/use-toast'
import { catalogueKey, fetchCatalogue } from '@/lib/catalogue'
import { describeCondition } from '@/lib/card-condition'
import { cardStrength } from '@/lib/deck'
import { MODE_ORDER } from '@/lib/game-config'
import { lostMotifs, recyclableCopies } from '@/lib/recycling'
import { errorMessage } from '@/lib/submissions'
import { supabase } from '@/lib/supabase'
import {
  answerOffer, buyCard, fetchMarket, fetchOffers, listCard, makeOffer, marketKey, MAX_OFFERED_CARDS, offersKey, readCoins, unlistCard,
  type Listing, type TradeCopy, type TradeOffer,
} from '@/lib/trading'
import { getRarityLabel } from '@/lib/utils'
import { useAuthStore } from '@/store/auth-store'
import type { Card } from '@/types'

type Tab = 'market' | 'mine' | 'offers'
type OpenDialog =
  | { kind: 'sell'; copy: TradeCopy }
  | { kind: 'buy'; listing: Listing; price: number }
  | { kind: 'offer'; listing: Listing }
  | { kind: 'accept'; offer: TradeOffer }

interface Action { run: () => Promise<void>; done: string }

/** The market refreshes itself, because other players change it. */
const REFRESH_MS = 30_000

const amount = (coins: number) => coins.toLocaleString('de-DE')

function CoinAmount({ coins }: { coins: number }) {
  return <span className="trade-coins"><Coins aria-hidden="true" />{amount(coins)}<span className="sr-only"> Münzen</span></span>
}

function TradeCardRow({ copy: { card }, onInfo }: { copy: TradeCopy; onInfo: (card: Card) => void }) {
  return (
    <button type="button" className={`trade-card is-${card.rarity}`} aria-label={`${card.name}: Details ansehen`} onClick={() => onInfo(card)}>
      <img src={card.image_url || '/art/street-mattress.svg'} alt="" loading="lazy" />
      <span className="trade-card__text">
        <b>{card.name}</b>
        <span><i>{getRarityLabel(card.rarity)}</i> · Stärke {Math.round(cardStrength(card))} · {describeCondition(card)?.label}</span>
      </span>
    </button>
  )
}

/** Market for real cards: buy for coins, or offer own cards and coins for a listed one. */
export function TradingPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const userId = useAuthStore((state) => state.user?.id)
  const catalogue = useQuery({ queryKey: catalogueKey(userId), enabled: !!userId, queryFn: () => fetchCatalogue(userId!), staleTime: 0, refetchInterval: REFRESH_MS })
  const cards = catalogue.data?.cards
  const market = useQuery({ queryKey: marketKey(userId), enabled: !!userId && !!cards, queryFn: () => fetchMarket(userId!, cards!), staleTime: 0, refetchInterval: REFRESH_MS })
  const offers = useQuery({ queryKey: offersKey(userId), enabled: !!userId && !!cards, queryFn: () => fetchOffers(userId!, cards!), staleTime: 0, refetchInterval: REFRESH_MS })
  const balance = useQuery({
    queryKey: ['booster-balance', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('coins,cards_collected').eq('id', userId!).single()
      if (error) throw error
      // Sales change the account while the player is away, so the other pages get the new numbers too.
      const { profile, setProfile } = useAuthStore.getState()
      if (profile && profile.id === userId) setProfile({ ...profile, ...data })
      return data.coins
    },
    staleTime: 0,
    refetchInterval: REFRESH_MS,
  })
  const decks = useDecks()
  const [tab, setTab] = useState<Tab>('market')
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const [detail, setDetail] = useState<Card | null>(null)

  // The same copies that may be recycled may be traded: no editor and no creator copies.
  const mine = useMemo(() => catalogue.data ? recyclableCopies(catalogue.data.cards, catalogue.data.copies) : [], [catalogue.data])
  const listed = new Map((catalogue.data?.copies ?? []).filter((copy) => copy.is_for_trade).map((copy) => [copy.id, copy.trade_price]))
  const incoming = (offers.data ?? []).filter((offer) => offer.incoming)
  const outgoing = (offers.data ?? []).filter((offer) => !offer.incoming)
  const offeredIds = new Set(outgoing.flatMap((offer) => offer.offered.map(({ id }) => id)))
  const term = search.trim().toLowerCase()
  const shown = (market.data ?? []).filter(({ card, seller }) => [card.name, card.city, seller].some((text) => text.toLowerCase().includes(term)))

  const action = useMutation({
    mutationFn: ({ run }: Action) => run(),
    onSuccess: (_, { done }) => { setDialog(null); toast({ title: done }) },
    onError: (error: unknown) => { setDialog(null); toast({ title: 'Das hat nicht geklappt', description: errorMessage(error), variant: 'destructive' }) },
    // Also after an error: someone else may have been faster, or the answer got lost.
    onSettled: () => Promise.all([catalogueKey(userId), marketKey(userId), offersKey(userId), ['booster-balance', userId], notificationsKey(userId)]
      .map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  })
  const act = (run: Action['run'], done: string) => { if (!action.isPending) action.mutate({ run, done }) }

  /** Warns before the last copy of a motif goes, above all when a deck needs it. */
  const lossWarning = (copyIds: string[]) => {
    const lost = lostMotifs(catalogue.data?.copies ?? [], copyIds)
    if (lost.length === 0) return null
    const names = (ids: string[]) => ids.map((id) => cards?.find((card) => card.id === id)?.name).join(', ')
    const inDeck = lost.filter((id) => MODE_ORDER.some((mode) => decks.deck(mode).includes(id)))
    return (
      <p className="recycle-confirm__warning" role="alert">
        Dein letztes Exemplar: {names(lost)}.
        {inDeck.length > 0 && ` Nach dem Handel fehlt in deinen Decks: ${names(inDeck)}. Ein unvollständiges Deck wird im Spiel durch ein Zufallsdeck ersetzt.`}
      </p>
    )
  }

  const back = <button type="button" className="page-back deck-bar__back" aria-label="Zurück zu Home" title="Zurück zu Home" onClick={() => navigate('/')}><ArrowLeft aria-hidden="true" /></button>
  const header = <StreetPageHeader first="Floh" accent="Markt" subtitle="Karten handeln" />

  if (!userId) {
    return (
      <div className="street-screen deck-screen">
        {header}
        <div className="collection-empty">
          <ArrowLeftRight className="h-12 w-12" aria-hidden="true" />
          <h3>Handeln geht nur mit Konto</h3>
          <p>Mit einem Konto kaufst, verkaufst und tauschst du Karten mit anderen.</p>
          <div className="deck-links"><Link to="/auth/register" className="deck-button deck-button--main">Registrieren</Link><Link to="/auth" className="deck-button">Anmelden</Link></div>
        </div>
        <div className="deck-bar">{back}</div>
      </div>
    )
  }

  const failed = [catalogue, market, offers].find((query) => query.isError)
  const ready = catalogue.isSuccess && market.isSuccess && offers.isSuccess
  const tabs: { value: Tab; label: string; info: string }[] = [
    { value: 'market', label: 'Markt', info: ready ? `${market.data.length} ${market.data.length === 1 ? 'Karte' : 'Karten'}` : '…' },
    { value: 'mine', label: 'Verkaufen', info: ready ? `${listed.size} im Markt` : '…' },
    { value: 'offers', label: 'Angebote', info: ready ? `${incoming.length} für dich` : '…' },
  ]

  return (
    <div className="street-screen deck-screen">
      {header}
      <p className="coins-balance recycle-wallet">
        <Coins aria-hidden="true" /><span>Dein Guthaben</span>
        <strong>{balance.data === undefined ? '…' : amount(balance.data)}</strong>
      </p>
      <div className="deck-modes trade-tabs" role="group" aria-label="Bereich">
        {tabs.map(({ value, label, info }) => (
          <button key={value} type="button" aria-pressed={value === tab} onClick={() => setTab(value)}><strong>{label}</strong><span>{value === 'offers' && incoming.length > 0 && <i aria-hidden="true" />}{info}</span></button>
        ))}
      </div>

      {failed && !ready ? (
        <div className="collection-empty" role="alert"><p>{errorMessage(failed.error)}</p><button type="button" className="deck-button" onClick={() => void failed.refetch()}>Erneut laden</button></div>
      ) : !ready ? (
        <p className="deck-hint" role="status">Der Markt wird geladen …</p>
      ) : tab === 'market' ? (
        market.data.length === 0 ? (
          <div className="collection-empty">
            <h3>Gerade bietet niemand etwas an</h3>
            <p>Mach den Anfang und stell eine deiner Karten in den Markt.</p>
            <button type="button" className="street-secondary" onClick={() => setTab('mine')}>Karte anbieten</button>
          </div>
        ) : (
          <>
            <input type="search" className="trade-search" aria-label="Markt durchsuchen" placeholder="Karte, Stadt oder Person suchen" value={search} onChange={(event) => setSearch(event.target.value)} />
            {shown.length === 0 && <p className="deck-hint" role="status">Dazu ist gerade nichts im Markt.</p>}
            <ul className="trade-list" aria-label="Karten im Markt">
              {shown.map((listing) => {
                const { id, price, seller } = listing
                const asked = outgoing.some((offer) => offer.wanted.id === id)
                return (
                  <li key={id} className="trade-entry">
                    <TradeCardRow copy={listing} onInfo={setDetail} />
                    <p>Von <b>{seller}</b>{price === null && ', nur gegen Angebot'}</p>
                    <div className="deck-links">
                      <button type="button" className="deck-button" disabled={asked || action.isPending} onClick={() => setDialog({ kind: 'offer', listing })}>{asked ? 'Angebot läuft' : 'Tausch anbieten'}</button>
                      {price !== null && <button type="button" className="deck-button deck-button--main" disabled={action.isPending} onClick={() => setDialog({ kind: 'buy', listing, price })}>Kaufen <CoinAmount coins={price} /></button>}
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )
      ) : tab === 'mine' ? (
        <>
          <p className="deck-hint">Tippe auf eine Karte, um sie in den Markt zu stellen oder ihren Preis zu ändern.</p>
          {mine.length === 0 && <div className="collection-empty"><p>Du hast noch keine Karten, die sich handeln lassen.</p><Link to="/boosters" className="street-secondary">Booster öffnen</Link></div>}
          <ul className="deck-grid trade-mine" aria-label="Deine Karten">
            {[...mine].sort((a, b) => Number(listed.has(b.id)) - Number(listed.has(a.id))).map((copy) => {
              const price = listed.get(copy.id)
              const offered = offeredIds.has(copy.id)
              return (
                <DeckTile key={copy.id} card={copy.card} chosen={listed.has(copy.id)} blocked={offered}
                  tag={price ? { text: `${amount(price)} Münzen` } : price === null ? { text: 'Nur Tausch' }
                    : offered ? { text: 'Angeboten' } : copy.spare ? { text: 'Doppelt', className: 'deck-card__tag--spare' } : undefined}
                  onTap={() => offered ? toast({ title: 'Diese Karte steckt in einem Tauschangebot', description: 'Zieh das Angebot zuerst unter „Angebote“ zurück.' }) : setDialog({ kind: 'sell', copy })}
                  onInfo={() => setDetail(copy.card)} />
              )
            })}
          </ul>
          <p className="deck-hint">Editor- und Creator-Karten lassen sich nicht handeln und fehlen hier.</p>
        </>
      ) : (
        <>
          <h2 className="trade-heading">Für dich</h2>
          {incoming.length === 0 && <p className="deck-hint">Gerade hat dir niemand etwas angeboten.</p>}
          <ul className="trade-list">
            {incoming.map((offer) => (
              <OfferEntry key={offer.id} offer={offer} onInfo={setDetail}>
                <button type="button" className="deck-button" disabled={action.isPending} onClick={() => act(() => answerOffer(offer.id, 'declined'), 'Angebot abgelehnt')}>Ablehnen</button>
                <button type="button" className="deck-button deck-button--main" disabled={action.isPending} onClick={() => setDialog({ kind: 'accept', offer })}>Annehmen</button>
              </OfferEntry>
            ))}
          </ul>
          <h2 className="trade-heading">Von dir</h2>
          {outgoing.length === 0 && <p className="deck-hint">Du hast kein offenes Angebot. Im Markt kannst du für jede Karte eins machen.</p>}
          <ul className="trade-list">
            {outgoing.map((offer) => (
              <OfferEntry key={offer.id} offer={offer} onInfo={setDetail}>
                <button type="button" className="deck-button" disabled={action.isPending} onClick={() => act(() => answerOffer(offer.id, 'cancelled'), 'Angebot zurückgezogen')}>Zurückziehen</button>
              </OfferEntry>
            ))}
          </ul>
        </>
      )}

      <div className="deck-bar">{back}</div>

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open && !action.isPending) setDialog(null) }}>
        <DialogContent className="recycle-confirm trade-dialog">
          {dialog?.kind === 'sell' && (
            <SellForm copy={dialog.copy} price={listed.get(dialog.copy.id)} busy={action.isPending} warning={lossWarning([dialog.copy.id])}
              onList={(price) => act(() => listCard(dialog.copy.id, price), 'Deine Karte steht im Markt')}
              onUnlist={() => act(() => unlistCard(dialog.copy.id), 'Karte aus dem Markt genommen')} />
          )}
          {dialog?.kind === 'buy' && (
            <>
              <DialogTitle>{dialog.listing.card.name} kaufen?</DialogTitle>
              <DialogDescription>
                {balance.data !== undefined && balance.data < dialog.price
                  ? `Die Karte kostet ${amount(dialog.price)} Münzen, du hast ${amount(balance.data)}. Du kannst stattdessen einen Tausch anbieten.`
                  : `Du zahlst ${amount(dialog.price)} Münzen an ${dialog.listing.seller}.${balance.data === undefined ? '' : ` Danach hast du noch ${amount(balance.data - dialog.price)}.`}`}
              </DialogDescription>
              <div className="deck-links">
                <button type="button" className="deck-button" disabled={action.isPending} onClick={() => setDialog(null)}>Abbrechen</button>
                <button type="button" className="deck-button deck-button--main" disabled={action.isPending || (balance.data ?? 0) < dialog.price}
                  onClick={() => act(() => buyCard(dialog.listing.id, dialog.price), `„${dialog.listing.card.name}“ gehört jetzt dir`)}>
                  {action.isPending && <Loader2 className="play-spinner" aria-hidden="true" />}Kaufen
                </button>
              </div>
            </>
          )}
          {dialog?.kind === 'offer' && (
            <OfferForm listing={dialog.listing} copies={mine.filter(({ id }) => !listed.has(id) && !offeredIds.has(id))} coins={balance.data ?? 0}
              busy={action.isPending} warning={lossWarning}
              onSend={(ids, coins) => act(() => makeOffer(dialog.listing.id, ids, coins), `Angebot an ${dialog.listing.seller} geschickt`)} />
          )}
          {dialog?.kind === 'accept' && (
            <>
              <DialogTitle>Tausch annehmen?</DialogTitle>
              <DialogDescription>
                Du gibst „{dialog.offer.wanted.card.name}“ an {dialog.offer.partner} und bekommst {[
                  ...dialog.offer.offered.map(({ card }) => `„${card.name}“`), ...(dialog.offer.coins ? [`${amount(dialog.offer.coins)} Münzen`] : []),
                ].join(', ')}.
              </DialogDescription>
              {lossWarning([dialog.offer.wanted.id])}
              <div className="deck-links">
                <button type="button" className="deck-button" disabled={action.isPending} onClick={() => setDialog(null)}>Abbrechen</button>
                <button type="button" className="deck-button deck-button--main" disabled={action.isPending} onClick={() => act(() => answerOffer(dialog.offer.id, 'accepted'), 'Getauscht!')}>
                  {action.isPending && <Loader2 className="play-spinner" aria-hidden="true" />}Tauschen
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {detail && <CardDetailModal slides={[{ id: detail.id, card: detail, owned: true }]} onClose={() => setDetail(null)} />}
    </div>
  )
}

function OfferEntry({ offer, onInfo, children }: { offer: TradeOffer; onInfo: (card: Card) => void; children: React.ReactNode }) {
  const until = new Date(offer.expiresAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })
  return (
    <li className="trade-entry">
      <p>{offer.incoming ? <><b>{offer.partner}</b> bietet dir</> : <>Du bietest <b>{offer.partner}</b></>}</p>
      {offer.offered.map((copy) => <TradeCardRow key={copy.id} copy={copy} onInfo={onInfo} />)}
      {offer.coins > 0 && <CoinAmount coins={offer.coins} />}
      <p>{offer.incoming ? 'für deine Karte' : 'für die Karte'}</p>
      <TradeCardRow copy={offer.wanted} onInfo={onInfo} />
      <p>Gilt bis {until}.</p>
      <div className="deck-links">{children}</div>
    </li>
  )
}

function SellForm({ copy, price, busy, warning, onList, onUnlist }: {
  copy: TradeCopy
  /** Undefined: not on the market. Null: only open to offers. */
  price: number | null | undefined
  busy: boolean
  warning: React.ReactNode
  onList: (price: number | null) => void
  onUnlist: () => void
}) {
  const [text, setText] = useState(price ? String(price) : '')
  const coins = readCoins(text)
  return (
    <>
      <DialogTitle>{copy.card.name}</DialogTitle>
      <DialogDescription>Wer den Preis zahlt, bekommt die Karte sofort. Ohne Preis kann man dir nur ein Angebot machen, das du annimmst oder ablehnst.</DialogDescription>
      <label className="trade-label">Preis in Münzen
        <input className="trade-search" inputMode="numeric" placeholder="Nur gegen Angebot" value={text} onChange={(event) => setText(event.target.value)} aria-invalid={coins === null} />
      </label>
      {coins === null && <p className="recycle-confirm__warning" role="alert">Bitte gib eine ganze Zahl bis 100.000 ein.</p>}
      {warning}
      <div className="deck-links">
        {price !== undefined && <button type="button" className="deck-button" disabled={busy} onClick={onUnlist}>Zurücknehmen</button>}
        <button type="button" className="deck-button deck-button--main" disabled={busy || coins === null} onClick={() => onList(coins || null)}>
          {busy && <Loader2 className="play-spinner" aria-hidden="true" />}{price === undefined ? 'In den Markt stellen' : 'Speichern'}
        </button>
      </div>
    </>
  )
}

function OfferForm({ listing, copies, coins, busy, warning, onSend }: {
  listing: Listing
  copies: (TradeCopy & { spare: boolean })[]
  coins: number
  busy: boolean
  warning: (copyIds: string[]) => React.ReactNode
  onSend: (copyIds: string[], coins: number) => void
}) {
  const [picked, setPicked] = useState<string[]>([])
  const [text, setText] = useState('')
  const chosen = picked.filter((id) => copies.some((copy) => copy.id === id))
  const full = chosen.length === MAX_OFFERED_CARDS
  const amountOffered = readCoins(text)
  const invalid = amountOffered === null || amountOffered > coins
  const toggle = (id: string) => {
    if (chosen.includes(id)) setPicked(chosen.filter((entry) => entry !== id))
    else if (!full) setPicked([...chosen, id])
  }
  return (
    <>
      <DialogTitle>Angebot für {listing.card.name}</DialogTitle>
      <DialogDescription>Biete {listing.seller} bis zu {MAX_OFFERED_CARDS} Karten, Münzen oder beides. Das Angebot gilt sieben Tage.</DialogDescription>
      {copies.length > 0 && (
        <ul className="deck-grid" aria-label="Deine Karten">
          {copies.map(({ id, card, spare }) => (
            <DeckTile key={id} card={card} chosen={chosen.includes(id)} blocked={full} onTap={() => toggle(id)}
              tag={spare ? { text: 'Doppelt', className: 'deck-card__tag--spare' } : undefined} />
          ))}
        </ul>
      )}
      <label className="trade-label">Münzen dazu (du hast {amount(coins)})
        <input className="trade-search" inputMode="numeric" placeholder="0" value={text} onChange={(event) => setText(event.target.value)} aria-invalid={invalid} />
      </label>
      {invalid && <p className="recycle-confirm__warning" role="alert">Bitte gib eine ganze Zahl bis {amount(coins)} ein.</p>}
      {warning(chosen)}
      <button type="button" className="deck-button deck-button--main" disabled={busy || invalid || (chosen.length === 0 && !amountOffered)} onClick={() => onSend(chosen, amountOffered ?? 0)}>
        {busy && <Loader2 className="play-spinner" aria-hidden="true" />}Angebot schicken{chosen.length > 0 && ` (${chosen.length} ${chosen.length === 1 ? 'Karte' : 'Karten'})`}
      </button>
    </>
  )
}
