import { useNavigate } from 'react-router-dom'
import { DeckBuilder } from '@/components/deck/DeckBuilder'
import { StreetPageHeader } from '@/components/layout/StreetPageHeader'

export function DecksPage() {
  const navigate = useNavigate()
  return (
    <div className="street-screen deck-screen">
      <StreetPageHeader first="Deck" accent="Bau" subtitle="Deine Auswahl" />
      <DeckBuilder backLabel="Zurück zur Sammlung" onClose={() => navigate('/collection')} />
    </div>
  )
}
