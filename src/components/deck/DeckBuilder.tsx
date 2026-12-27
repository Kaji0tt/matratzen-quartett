import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, Layers, Loader2, PackageOpen, Save } from 'lucide-react'
import { CardDetailModal } from '@/components/cards/CardDetailModal'
import { DeckTile } from '@/components/deck/DeckTile'
import { useDecks } from '@/hooks/use-decks'
import { toast } from '@/hooks/use-toast'
import { MODE_ORDER, MODES, playerDeckSize, type ModeId } from '@/lib/game-config'
import { errorMessage } from '@/lib/submissions'
import type { Card } from '@/types'

/** Builds one deck per game mode from the own collection. Only complete decks can be saved. */
export function DeckBuilder({ onClose, backLabel }: {
  onClose: () => void
  backLabel: string
}) {
  const [mode, setMode] = useState<ModeId>('classic')
  const [detail, setDetail] = useState<Card | null>(null)
  const decks = useDecks()
  const size = playerDeckSize(mode)
  const ids = decks.deck(mode)
  const full = ids.length >= size
  const missing = size - ids.length
  const dirty = decks.isDirty(mode)
  const back = <button type="button" className="page-back deck-bar__back" aria-label={backLabel} title={backLabel} onClick={onClose}><ArrowLeft aria-hidden="true" /></button>

  const tap = (card: Card) => {
    if (full && !ids.includes(card.id)) {
      toast({ title: 'Dein Deck ist voll', description: 'Nimm zuerst eine andere Karte heraus.' })
      return
    }
    decks.toggle(mode, card.id)
  }

  const save = () => decks.save.mutate(mode, {
    onSuccess: () => toast({ title: `Deck für „${MODES[mode].label}“ gespeichert` }),
    onError: (error: unknown) => toast({ title: 'Deck nicht gespeichert', description: errorMessage(error), variant: 'destructive' }),
  })

  if (!decks.signedIn) {
    return (
      <>
        <div className="collection-empty">
          <Layers className="h-12 w-12" aria-hidden="true" />
          <h3>Eigene Decks gibt es mit Konto</h3>
          <p>Als Gast spielst du mit einem Zufallsdeck. Mit einem Konto sammelst du Karten und stellst dir für jeden Spielmodus ein Deck zusammen.</p>
          <div className="deck-links"><Link to="/auth/register" className="deck-button deck-button--main">Registrieren</Link><Link to="/auth" className="deck-button">Anmelden</Link></div>
        </div>
        <div className="deck-bar">{back}</div>
      </>
    )
  }

  return (
    <>
      <div className="deck-modes" role="group" aria-label="Spielmodus">
        {MODE_ORDER.map((id) => (
          <button key={id} type="button" aria-pressed={id === mode} onClick={() => setMode(id)}>
            <strong>{MODES[id].label}</strong>
            <span>{decks.ready ? `${decks.deck(id).length} / ${playerDeckSize(id)}` : '–'}{decks.isDirty(id) && <i aria-label="nicht gespeichert" />}</span>
          </button>
        ))}
      </div>

      {decks.error ? (
        <div className="collection-empty" role="alert"><p>{errorMessage(decks.error)}</p><button type="button" className="deck-button" onClick={decks.retry}>Erneut laden</button></div>
      ) : !decks.ready ? (
        <p className="deck-hint" role="status">Deine Karten werden geladen …</p>
      ) : decks.cards.length === 0 ? (
        <div className="collection-empty">
          <PackageOpen className="h-12 w-12" aria-hidden="true" />
          <h3>Noch keine Karten</h3>
          <p>Öffne einen Booster und baue dir dann aus deinen Karten ein Deck.</p>
          <Link to="/boosters" className="deck-button deck-button--main">Booster entdecken</Link>
        </div>
      ) : (
        <>
          <div className="deck-status">
            <div className="collection-progress" role="progressbar" aria-label="Karten im Deck" aria-valuemin={0} aria-valuemax={size} aria-valuenow={ids.length}><span style={{ width: `${ids.length / size * 100}%` }} /></div>
            <p className="deck-hint" role="status">
              {full
                ? 'Dein Deck ist komplett. Zu dritt oder viert spielen die stärksten Karten daraus; tauschen kannst du in der Lobby.'
                : decks.cards.length < size
                  ? `Für dieses Deck brauchst du ${size} verschiedene Karten, du hast ${decks.cards.length}. Bis dahin spielst du mit dem Zufallsdeck.`
                  : `Wähle noch ${missing} ${missing === 1 ? 'Karte' : 'Karten'}. Ohne komplettes Deck spielst du mit dem Zufallsdeck.`}
              {ids.length > 0 && <> <button type="button" onClick={() => decks.clear(mode)}>Deck leeren</button></>}
            </p>
          </div>
          <ul className="deck-grid" aria-label="Deine Karten">
            {decks.cards.map((card) => (
              <DeckTile key={card.id} card={card} chosen={ids.includes(card.id)} blocked={full} onTap={() => tap(card)} onInfo={() => setDetail(card)} />
            ))}
          </ul>
          <p className="deck-hint">Die Zahl ist der Schnitt der fünf Werte. Jede Karte passt nur einmal ins Deck. Hast du mehrere Exemplare, spielt das beste.</p>
        </>
      )}

      <div className="deck-bar">
        {back}
        {decks.ready && decks.cards.length > 0 && <>
          <button type="button" className="deck-button deck-button--main" disabled={!full || !dirty || decks.save.isPending} onClick={save}>
            {decks.save.isPending ? <Loader2 className="play-spinner" aria-hidden="true" /> : full && !dirty ? <Check aria-hidden="true" /> : <Save aria-hidden="true" />}{!full ? `${ids.length} / ${size} Karten` : dirty ? 'Speichern' : 'Gespeichert'}
          </button>
        </>}
      </div>

      {detail && <CardDetailModal slides={[{ id: detail.id, card: detail, owned: true }]} onClose={() => setDetail(null)} />}
    </>
  )
}
