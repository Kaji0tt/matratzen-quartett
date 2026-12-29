import { useState } from 'react'
import { Check, Layers, X } from 'lucide-react'
import { Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { CardOpening } from '@/components/unlock/CardOpening'
import { KeepCards } from '@/components/unlock/KeepCards'
import { useDeck } from '@/hooks/use-deck'
import { DECK_SIZE } from '@/lib/game-config'
import { GUEST, useUnlockStore, type Unlock } from '@/store/unlock-store'

/** Opens the cards of finished games and exchanges, one after the other. Lives above all pages. */
export function UnlockOverlay() {
  const showing = useUnlockStore((state) => state.showing)
  const closeShow = useUnlockStore((state) => state.close)
  /** Cards a guest has opened in this show. */
  const [received, setReceived] = useState(0)
  const [hint, setHint] = useState(false)
  const close = () => {
    setHint(false)
    setReceived(0)
    closeShow()
  }
  // Whoever takes cards without an account hears once per show where they are kept.
  const leave = () => received > 0 && !hint ? setHint(true) : close()
  return (
    <Dialog open={!!showing} onOpenChange={(open) => { if (!open) leave() }}>
      <DialogPortal>
        <DialogOverlay className="bg-transparent" />
        <DialogPrimitive.Content className="unlock-overlay">
          {showing && (hint
            ? <GuestHint count={received} onClose={close} />
            : <UnlockShow key={showing[0].id} unlocks={showing} onClose={leave} onRevealed={() => { if (showing[0].userId === GUEST) setReceived((count) => count + 1) }} />)}
          <DialogClose className="unlock-overlay__close" aria-label="Schließen"><X aria-hidden="true" /></DialogClose>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}

function GuestHint({ count, onClose }: { count: number; onClose: () => void }) {
  const several = count > 1
  return (
    <>
      <div className="unlock-overlay__head">
        <DialogTitle className="unlock-overlay__title">Eingesackt!</DialogTitle>
        <DialogDescription className="unlock-overlay__lead">
          {several ? `${count} Karten liegen` : 'Sie liegt'} jetzt in deiner Sammlung.
        </DialogDescription>
      </div>
      <KeepCards
        title="Nur in diesem Browser gespeichert"
        text={`Löschst du die Browserdaten oder wechselst du das Gerät, ${several ? 'sind sie' : 'ist sie'} weg. Mit einem Konto ${several ? 'gehören sie' : 'gehört sie'} dauerhaft zu deinem Profil.`}
        later="Ohne Konto weiter"
        onLater={onClose}
        onLeave={onClose}
      />
    </>
  )
}

function UnlockShow({ unlocks, onClose, onRevealed }: { unlocks: Unlock[]; onClose: () => void; onRevealed: () => void }) {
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
      <CardOpening key={id} card={card} onRevealed={() => { setRevealed(true); markOpened(id); onRevealed() }} />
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
