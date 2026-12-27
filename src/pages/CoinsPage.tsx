import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Coins, Equal, Recycle, Trophy, Users, Heart } from 'lucide-react'
import { StreetPageHeader } from '@/components/layout/StreetPageHeader'
import { CreateRoomButton } from '@/components/room/CreateRoomButton'
import { MATCH_REWARDS } from '@/lib/rewards'
import { RARITY_ORDER } from '@/lib/booster-odds'
import { RECYCLE_REWARDS } from '@/lib/recycling'
import { getRarityLabel } from '@/lib/utils'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/auth-store'
import { useDemoGameStore } from '@/store/demo-game-store'

function Source({ icon, title, amount, children }: { icon: ReactNode; title: string; amount: number; children: ReactNode }) {
  return (
    <li className="coin-source">
      <span className="coin-source__icon" aria-hidden="true">{icon}</span>
      <span className="coin-source__text"><b>{title}</b><span>{children}</span></span>
      <span className="coin-source__amount" aria-label={`${amount} Münzen`}>+{amount}</span>
    </li>
  )
}

/** Coins cannot be bought; this page explains how to earn them. */
export function CoinsPage() {
  const user = useAuthStore((state) => state.user)
  const demoCoins = useDemoGameStore((state) => state.coins)
  // Shares its cache with the booster page, so the balance is right after a purchase.
  const balance = useQuery({
    queryKey: ['booster-balance', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('coins').eq('id', user!.id).single()
      if (error) throw error
      return data.coins
    },
    staleTime: 15_000,
  })

  return (
    <div className="street-screen coins-screen">
      <StreetPageHeader first="Münzen" accent="Verdienen" subtitle="Nicht käuflich" />

      <p className="coins-balance">
        <Coins aria-hidden="true" />
        <span>Dein Guthaben</span>
        <strong>{user ? balance.data?.toLocaleString('de-DE') ?? '…' : demoCoins.toLocaleString('de-DE')}</strong>
      </p>

      <section aria-labelledby="coins-match">
        <div className="street-section-heading"><h2 id="coins-match">Spiele gegen echte Menschen</h2><span>pro Partie</span></div>
        <ul className="coin-sources">
          <Source icon={<Trophy />} title="Sieg" amount={MATCH_REWARDS.win}>Du gewinnst die Partie.</Source>
          <Source icon={<Equal />} title="Unentschieden" amount={MATCH_REWARDS.draw}>Ihr teilt euch den ersten Platz.</Source>
          <Source icon={<Heart />} title="Niederlage" amount={MATCH_REWARDS.loss}>Auch Verlieren lohnt sich.</Source>
        </ul>
        <p className="street-demo-note">Spiel bis zum Ende: Wer vorher geht, bekommt nichts. Das Training gegen den Bot bringt keine Münzen.</p>
        <CreateRoomButton className="home-cta coins-play"><Users aria-hidden="true" />Spiel erstellen<ArrowRight aria-hidden="true" /></CreateRoomButton>
      </section>

      {user && (
        <section aria-labelledby="coins-recycling">
          <div className="street-section-heading"><h2 id="coins-recycling">Karten recyceln</h2><span>je 5 Karten</span></div>
          <dl className="recycle-rates">
            {RARITY_ORDER.map((rarity) => <div key={rarity}><dt>{getRarityLabel(rarity)}</dt><dd>+{RECYCLE_REWARDS[rarity]}</dd></div>)}
          </dl>
          <Link to="/recycling" className="street-secondary coins-boosters"><Recycle aria-hidden="true" />Karten zum Recyceln auswählen</Link>
        </section>
      )}

      {!user && (
        <section className="home-panel coins-account">
          <h2>500 Startmünzen mit Konto</h2>
          <p>Verdiente Münzen werden nur auf ein Konto gutgeschrieben. Meldest du dich innerhalb von sieben Tagen an, bekommst du auch die Münzen aus deinen Spielen als Gast.</p>
          <Link to="/auth/register" className="street-secondary">Konto erstellen</Link>
        </section>
      )}

      <Link to="/boosters" className="street-secondary coins-boosters">Münzen für Booster ausgeben<ArrowRight aria-hidden="true" /></Link>
    </div>
  )
}
