import { useState } from 'react'
import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import { CardDetailModal } from '@/components/cards/CardDetailModal'
import { DeckTile } from '@/components/deck/DeckTile'
import { toast } from '@/hooks/use-toast'
import { pickLineup } from '@/lib/deck'
import type { Card } from '@/types'

/** In the lobby: which cards of the own deck play when more than two sit at the table. */
export function LineupPicker({ deck, chosen, count, onSave, onClose }: {
  deck: Card[]
  chosen: string[]
  count: number
  /** An empty list means: always the strongest. Resolves to false when saving failed. */
  onSave: (ids: string[]) => Promise<boolean>
  onClose: () => void
}) {
  const [ids, setIds] = useState(() => pickLineup(deck, chosen, count).map((card) => card.id))
  const [detail, setDetail] = useState<Card | null>(null)
  const [saving, setSaving] = useState(false)
  const strongest = pickLineup(deck, [], count).map((card) => card.id)
  const isStrongest = ids.length === count && strongest.every((id) => ids.includes(id))
  const missing = count - ids.length

  const tap = (id: string) => {
    if (ids.includes(id)) setIds(ids.filter((entry) => entry !== id))
    else if (missing > 0) setIds([...ids, id])
    else toast({ title: `Es spielen nur ${count} Karten`, description: 'Nimm zuerst eine andere heraus.' })
  }

  const save = async () => {
    setSaving(true)
    const saved = await onSave(isStrongest ? [] : ids)
    setSaving(false)
    if (saved) onClose()
  }

  return (
    <div className="deck-overlay" role="dialog" aria-modal="true" aria-labelledby="lineup-title">
      <div className="deck-screen">
        <h2 id="lineup-title">{count} von {deck.length} Karten spielen mit</h2>
        <p className="deck-hint" role="status">
          {missing > 0
            ? `Wähle noch ${missing} ${missing === 1 ? 'Karte' : 'Karten'}.`
            : isStrongest ? 'Deine stärksten Karten sind ausgewählt. Tippe, um zu tauschen.' : 'Deine eigene Auswahl.'}
          {!isStrongest && <> <button type="button" onClick={() => setIds(strongest)}>Die stärksten nehmen</button></>}
        </p>
        <ul className="deck-grid deck-grid--lineup" aria-label="Dein Deck">
          {pickLineup(deck, [], deck.length).map((card) => (
            <DeckTile key={card.id} card={card} chosen={ids.includes(card.id)} blocked={missing === 0} onTap={() => tap(card.id)} onInfo={() => setDetail(card)} />
          ))}
        </ul>
        <div className="deck-bar">
          <button type="button" className="page-back deck-bar__back" aria-label="Zurück zur Lobby" title="Zurück zur Lobby" onClick={onClose}><ArrowLeft aria-hidden="true" /></button>
          <button type="button" className="deck-button deck-button--main" disabled={missing > 0 || saving} onClick={() => void save()}>
            {saving ? <Loader2 className="play-spinner" aria-hidden="true" /> : <Check aria-hidden="true" />}Übernehmen
          </button>
        </div>
      </div>
      {detail && <CardDetailModal slides={[{ id: detail.id, card: detail, owned: true }]} onClose={() => setDetail(null)} />}
    </div>
  )
}
