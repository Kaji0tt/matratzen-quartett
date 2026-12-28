import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Camera, Check, Loader2, LockKeyhole, Minus, Swords } from 'lucide-react'
import { CardDetailModal } from '@/components/cards/CardDetailModal'
import { DeckTile } from '@/components/deck/DeckTile'
import { UnlockButton } from '@/components/unlock/UnlockButton'
import { useDeck } from '@/hooks/use-deck'
import { toast } from '@/hooks/use-toast'
import { cardStrength } from '@/lib/deck'
import { DECK_SIZE } from '@/lib/game-config'
import { errorMessage } from '@/lib/submissions'
import type { Card } from '@/types'

/** Locked cards shown as silhouettes; the rest is only counted. */
const SHOWN_LOCKED = 3

/** The standard deck everyone has, extended by own cards. A tap swaps them in and out, changes are saved at once. */
export function DeckBuilder({ onClose, backLabel, inLobby = false }: {
  onClose: () => void
  backLabel: string
  /** At the table, leaving for the camera is not offered. */
  inLobby?: boolean
}) {
  const [detail, setDetail] = useState<Card | null>(null)
  const deck = useDeck()
  const { own, standard } = deck.lineup()
  const bench = deck.owned.filter((card) => !deck.ids.includes(card.id))
  const weakest = standard[standard.length - 1] as Card | undefined

  const add = (card: Card) => {
    if (!deck.toggle(card.id)) toast({ title: 'Dein Deck ist voll', description: 'Nimm zuerst eine andere eigene Karte heraus.' })
  }

  const bar = (
    <div className="deck-bar">
      <button type="button" className="page-back deck-bar__back" aria-label={backLabel} title={backLabel} onClick={onClose}><ArrowLeft aria-hidden="true" /></button>
      <button type="button" className="deck-button deck-button--main" onClick={onClose}>
        {deck.saving ? <Loader2 className="play-spinner" aria-hidden="true" /> : <Check aria-hidden="true" />}Fertig
      </button>
    </div>
  )

  if (deck.error) {
    return <><div className="collection-empty" role="alert"><p>{errorMessage(deck.error)}</p><button type="button" className="deck-button" onClick={deck.retry}>Erneut laden</button></div>{bar}</>
  }
  if (!deck.ready) return <><p className="deck-hint" role="status">Dein Deck wird geladen …</p>{bar}</>

  return (
    <>
      <UnlockButton />

      <section aria-labelledby="deck-current">
        <div className="deck-section__head">
          <h3 id="deck-current">Dein Deck</h3>
          <span role="status">{own.length === 0 ? 'Standarddeck' : `${own.length} von ${DECK_SIZE} eigene`}</span>
        </div>
        <ul className="deck-slots">
          {own.map((card) => (
            <li key={card.id}>
              <button type="button" className={`deck-slot deck-slot--own street-card--${card.rarity}`} aria-label={`${card.name}, eigene Karte, Stärke ${Math.round(cardStrength(card))}, herausnehmen`} onClick={() => deck.toggle(card.id)}>
                <img src={card.image_url || '/art/street-mattress.svg'} alt="" /><b>{Math.round(cardStrength(card))}</b>
                <i aria-hidden="true"><Minus /></i>
              </button>
            </li>
          ))}
          {standard.map((card) => (
            <li key={card.id}>
              <button type="button" className={`deck-slot${bench.length > 0 && card === weakest ? ' deck-slot--next' : ''}`} aria-label={`${card.name}, Standardkarte, Stärke ${Math.round(cardStrength(card))}, Details ansehen`} onClick={() => setDetail(card)}>
                <img src={card.image_url || '/art/street-mattress.svg'} alt="" /><b>{Math.round(cardStrength(card))}</b>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {bench.length > 0 && (
        <section aria-labelledby="deck-bench">
          <div className="deck-section__head"><h3 id="deck-bench">Deine Karten</h3><span>{bench.length} bereit</span></div>
          <p className="deck-hint">{weakest ? `Tippe eine Karte an, dann ersetzt sie „${weakest.name}“.` : 'Dein Deck besteht nur aus eigenen Karten. Nimm oben eine heraus, um zu tauschen.'}</p>
          <ul className="deck-grid">
            {bench.map((card) => (
              <DeckTile key={card.id} card={card} chosen={false} blocked={!weakest} onTap={() => add(card)} onInfo={() => setDetail(card)} />
            ))}
          </ul>
        </section>
      )}

      {(deck.locked > 0 || !deck.signedIn) && (
        <section aria-labelledby="deck-locked">
          <div className="deck-section__head"><h3 id="deck-locked">Freischalten</h3><span>noch {deck.locked} Karten</span></div>
          <div className="deck-locked">
            {Array.from({ length: Math.min(SHOWN_LOCKED, deck.locked) }, (_, index) => <span key={index} className="deck-locked__card" aria-hidden="true"><LockKeyhole /></span>)}
            <ul>
              <li><Swords aria-hidden="true" />Ein Sieg bringt 3 Karten, jede andere Partie eine.</li>
              <li><Camera aria-hidden="true" />{inLobby || !deck.signedIn ? 'Deine Straßenfunde werden Karten.' : <Link to="/submit">Eigene Matratze einreichen</Link>}</li>
            </ul>
          </div>
          {!deck.signedIn && (
            <>
              <p className="deck-hint">
                {deck.guestCards > 0
                  ? `${deck.guestCards === 1 ? 'Deine Karte ist' : `Deine ${deck.guestCards} Karten sind`} nur in diesem Browser gespeichert. Mit Konto behältst du sie dauerhaft und kannst sie ins Deck nehmen.`
                  : 'Mit Konto behältst du deine Karten dauerhaft und kannst sie ins Deck nehmen.'}
              </p>
              <div className="deck-links"><Link to="/auth/register" className="deck-button deck-button--main">Konto erstellen</Link><Link to="/auth" className="deck-button">Anmelden</Link></div>
            </>
          )}
        </section>
      )}

      {bar}
      {detail && <CardDetailModal slides={[{ id: detail.id, card: detail, owned: true }]} onClose={() => setDetail(null)} />}
    </>
  )
}
