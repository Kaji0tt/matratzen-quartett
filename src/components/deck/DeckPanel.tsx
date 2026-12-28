import { ChevronRight, Plus } from 'lucide-react'
import type { useDeck } from '@/hooks/use-deck'
import { cardsPerPlayer } from '@/lib/deck'
import { DECK_SIZE } from '@/lib/game-config'

/** The own deck in the lobby: own cards stand out, and the plus shows that it can grow. */
export function DeckPanel({ deck, players, onOpen }: {
  deck: ReturnType<typeof useDeck>
  /** People at the table: with three or four, not the whole deck plays. */
  players: number
  onOpen: () => void
}) {
  const count = cardsPerPlayer(players)
  const { own, standard } = deck.lineup(count)
  const spare = deck.ids.length < DECK_SIZE ? deck.owned.length - deck.ids.length : 0
  const title = own.length === 0 ? 'Standarddeck'
    : standard.length === 0 ? 'Nur eigene Karten'
      : `Standarddeck + ${own.length} eigene`
  const hint = !deck.signedIn ? 'Mit Konto bringt dir jede Partie eine Karte fürs Deck.'
    : spare > 0 ? `${spare === 1 ? 'Eine eigene Karte wartet' : `${spare} eigene Karten warten`} auf den Einsatz.`
      : deck.owned.length === 0 ? 'Jede Partie bringt eine Karte, die dein Deck erweitert.'
        : count < DECK_SIZE ? `Es spielen ${count} Karten mit, deine eigenen zuerst.`
          : 'Jede Partie bringt eine neue Karte dafür.'

  return (
    <button type="button" className={`deck-panel${spare > 0 ? ' deck-panel--spare' : ''}`} disabled={!deck.ready} onClick={onOpen}>
      <span className="deck-panel__head">
        <span><small>Dein Deck</small><strong>{deck.ready ? title : '…'}</strong></span>
        <span className="deck-panel__edit">{deck.signedIn ? 'Anpassen' : 'Ansehen'}<ChevronRight aria-hidden="true" /></span>
      </span>
      <span className="deck-panel__strip" aria-hidden="true">
        {[...own, ...standard].map((card, index) => (
          <span key={card.id} className={`deck-panel__card street-card--${card.rarity}${index < own.length ? ' is-own' : ''}`}><img src={card.image_url || '/art/street-mattress.svg'} alt="" /></span>
        ))}
        <span className="deck-panel__card deck-panel__card--add"><Plus /></span>
      </span>
      <span className="deck-panel__hint">{hint}</span>
    </button>
  )
}
