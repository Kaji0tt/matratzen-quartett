import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Coins, Gift, Home, RotateCcw, Share2, Trophy } from 'lucide-react'
import { PlayerAvatar } from '@/components/room/play-art'
import { PlayScreen } from '@/components/room/PlayScreen'
import { shareOrCopy } from '@/lib/share'
import { useGameReward } from '@/hooks/use-game-reward'
import type { Room } from '@/hooks/use-room'
import { toast } from '@/hooks/use-toast'
import { formatCurrency } from '@/lib/rewards'
import { useAuthStore } from '@/store/auth-store'

export function ResultScreen({ room, onLeave }: { room: Room; onLeave: () => void }) {
  const game = room.game!
  const user = useAuthStore((state) => state.user)
  const [hideAccountOffer, setHideAccountOffer] = useState(false)
  const me = room.me
  const reward = useGameReward(room.room!.code, game, me)
  const waiting = reward?.state === 'guest' ? reward.waiting : 0
  const top = game.winners
  const iWon = top.includes(me)
  const shared = top.length > 1
  const name = (id: string) => id === me ? 'Du' : game.names[id] ?? 'Jemand'
  const others = game.ranking.filter((id) => !top.includes(id)).map((id) => game.names[id] ?? 'Jemand')
  const sprint = game.targetTricks !== null
  // In hand mode the piles are used up; what counts are the captured cards.
  const cards = (id: string) => (game.handMode ? game.handMode.won[id] : game.counts[id]) ?? 0
  const tricks = (id: string) => game.tricks[id] ?? 0

  const title = shared ? 'Unentschieden!' : iWon ? 'Du gewinnst!' : `${name(top[0])} gewinnt!`
  const sprintFirst = sprint && top.length === 1 && tricks(top[0]) >= (game.targetTricks ?? 0) ? top[0] : null
  const lead = sprintFirst
    ? sprintFirst === me
      ? `Als Erste:r ${game.targetTricks} Stiche – Sprint gewonnen.`
      : `${name(sprintFirst)} hatte zuerst ${game.targetTricks} Stiche. Du holst ${game.tricks[me] ?? 0}. Revanche?`
    : shared
    ? `${top.map(name).join(' und ')} liegen gleichauf.`
    : iWon
      ? others.length ? `${others.join(' und ')} ${others.length === 1 ? 'hat' : 'haben'} das Nachsehen.` : 'Starker Stapel.'
      : `Du holst ${game.tricks[me] ?? 0} ${game.tricks[me] === 1 ? 'Stich' : 'Stiche'}. Revanche?`

  const share = async () => {
    const text = iWon
      ? `Ich hab gerade Matratzen Quartett gewonnen – mit ${game.tricks[me]} Stichen. Trau dich:`
      : 'Ich spiele gerade Matratzen Quartett – Straßenmatratzen als Karten. Spiel mit:'
    const result = await shareOrCopy({ title: 'Matratzen Quartett', text, url: window.location.origin })
    if (result === 'copied') toast({ title: 'Text und Link kopiert' })
    if (result === 'failed') toast({ title: 'Teilen nicht möglich', variant: 'destructive' })
  }

  return (
    <PlayScreen className="play-screen--gold play-result">
      <header className="play-topbar">
        <button type="button" className="play-icon-button" aria-label="Zum Start" onClick={onLeave}><Home aria-hidden="true" /></button>
        <span className="play-eyebrow" style={{ color: '#e9d8b0' }}>Runde vorbei</span>
        <span className="play-topbar__spacer" />
      </header>

      <div className="play-trophy" aria-hidden="true"><Trophy /></div>
      <h1 className="play-result__title">{title}</h1>
      <p className="play-result__lead">{lead}</p>

      {reward && (
        <p className="play-reward" role="status">
          <Coins aria-hidden="true" />
          {reward.state === 'failed'
            ? <>Belohnung noch nicht gutgeschrieben <button type="button" onClick={reward.retry}>Nochmal versuchen</button></>
            : <><strong>+{formatCurrency(reward.amount)}</strong>{reward.state === 'pending' ? ' …' : reward.state === 'guest' ? ' · nur mit Konto' : ''}</>}
        </p>
      )}

      <ol className="play-ranking" aria-label="Rangliste">
        {game.ranking.map((id, index) => (
          <li key={id}>
            <span className="play-ranking__place">{index + 1}</span>
            <PlayerAvatar id={id} name={game.names[id] ?? '?'} small />
            <span className="play-ranking__name">{name(id)}</span>
            <span className="play-ranking__score">
              {sprint
                ? `${tricks(id)} ${tricks(id) === 1 ? 'Stich' : 'Stiche'} · ${cards(id)} Karten`
                : `${cards(id)} Karten · ${tricks(id)} ${tricks(id) === 1 ? 'Stich' : 'Stiche'}`}
            </span>
          </li>
        ))}
      </ol>

      <div className="play-result__actions">
        <button type="button" className="play-cta" onClick={() => void room.rematch()} disabled={room.rematching}>
          <RotateCcw aria-hidden="true" />Revanche
        </button>
        <button type="button" className="play-secondary" onClick={share}>
          <Share2 aria-hidden="true" />{iWon ? 'Sieg teilen' : 'Spiel teilen'}
        </button>
        <p className="play-note">Revanche bringt alle zurück in die Lobby – Neue können dann noch dazukommen.</p>
      </div>

      {!user && !hideAccountOffer && (
        <section className="play-keep" aria-labelledby="keep-cards">
          <div className="play-keep__row">
            <span className="play-keep__icon" aria-hidden="true"><Gift /></span>
            <div>
              <h2 id="keep-cards">{waiting > 0 ? `Sichere dir deine ${formatCurrency(waiting)}` : 'Hol dir deine eigenen Karten'}</h2>
              <p>
                {waiting > 0
                  ? 'Münzen werden nur mit Konto gutgeschrieben. Leg eins an, dann bekommst du sie zusätzlich zu 500 Startmünzen.'
                  : 'Mit Konto bekommst du 500 Startmünzen für deine ersten Booster und baust deine Sammlung auf.'}
              </p>
            </div>
          </div>
          <div className="play-keep__actions">
            <Link to="/auth/register" className="play-keep__primary">Konto erstellen</Link>
            <button type="button" className="play-keep__later" onClick={() => setHideAccountOffer(true)}>Später</button>
          </div>
        </section>
      )}
    </PlayScreen>
  )
}
