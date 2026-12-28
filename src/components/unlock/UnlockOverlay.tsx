import { useState } from 'react'
import { Check, Layers, X } from 'lucide-react'
import { Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { CardOpening } from '@/components/unlock/CardOpening'
import { useDeck } from '@/hooks/use-deck'
import { DECK_SIZE } from '@/lib/game-config'
import { useUnlockStore, type Unlock } from '@/store/unlock-store'

/** Opens the cards of finished games, one after the other. Lives above all pages. */
export function UnlockOverlay() {
  const showing = useUnlockStore((state) => state.showing)
  const close = useUnlockStore((state) => state.close)
  return (
    <Dialog open={!!showing} onOpenChange={(open) => { if (!open) close() }}>
      <DialogPortal>
        <DialogOverlay className="bg-transparent" />
        <DialogPrimitive.Content className="unlock-overlay">
          {showing && <UnlockShow key={showing[0].id} unlocks={showing} onClose={close} />}
          <DialogClose className="unlock-overlay__close" aria-label="Schließen"><X aria-hidden="true" /></DialogClose>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}

function UnlockShow({ unlocks, onClose }: { unlocks: Unlock[]; onClose: () => void }) {
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const markOpened = useUnlockStore((state) => state.markOpened)
  const deck = useDeck()
  const { card, id } = unlocks[index]
  const more = index < unlocks.length - 1
  const inDeck = deck.ids.includes(card.id)
  const mayAdd = deck.ready && !inDeck && deck.ids.length < DECK_SIZE && deck.owned.some((entry) => entry.id === card.id)

  const next = () => {
    if (!more) return onClose()
    setIndex(index + 1)
    setRevealed(false)
  }

  return (
    <>
      <div className="unlock-overlay__head">
        <DialogTitle className="unlock-overlay__title">{revealed ? 'Freigeschaltet!' : unlocks.length > 1 ? 'Deine Fundstücke' : 'Dein Fundstück'}</DialogTitle>
        <DialogDescription className="unlock-overlay__lead" role="status">
          {revealed ? `${card.name} gehört jetzt dir.` : 'Tippe die Karte zum Aufdecken an.'}
          {unlocks.length > 1 && ` (${index + 1} von ${unlocks.length})`}
        </DialogDescription>
      </div>
      <CardOpening key={id} card={card} onRevealed={() => { setRevealed(true); markOpened(id) }} />
      <div className="unlock-overlay__actions">
        {revealed && (
          <>
            {inDeck
              ? <p className="unlock-overlay__done"><Check aria-hidden="true" />Spielt in deinem Deck mit</p>
              : mayAdd && <button type="button" className="play-cta" onClick={() => deck.toggle(card.id)}><Layers aria-hidden="true" />Ins Deck nehmen</button>}
            <button type="button" className="play-secondary" onClick={next}>{more ? 'Nächste Karte' : 'Weiter'}</button>
          </>
        )}
      </div>
    </>
  )
}
