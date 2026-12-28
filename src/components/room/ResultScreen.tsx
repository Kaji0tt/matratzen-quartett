import { useState } from 'react'
import { Check, Home, RotateCcw, Share2, Trophy } from 'lucide-react'
import { PlayerAvatar } from '@/components/room/play-art'
import { PlayScreen } from '@/components/room/PlayScreen'
import { shareOrCopy } from '@/lib/share'
import { KeepCards } from '@/components/unlock/KeepCards'
import { UnlockButton } from '@/components/unlock/UnlockButton'
import { useMatchCards } from '@/hooks/use-match-cards'
import type { Room } from '@/hooks/use-room'
import { toast } from '@/hooks/use-toast'
import { useAuthStore } from '@/store/auth-store'
import { useUnlockStore } from '@/store/unlock-store'

export function ResultScreen({ room, onLeave }: { room: Room; onLeave: () => void }) {
  const game = room.game!
  const user = useAuthStore((state) => state.user)
  const [hideAccountOffer, setHideAccountOffer] = useState(false)
  const me = room.me
  const matchCards = useMatchCards(room.room!.code, game, me)
  const unopened = useUnlockStore((state) => state.waiting.some((unlock) => unlock.gameId === game.id))
  const several = !!matchCards && matchCards.count > 1
  const top = game.winners
  const iWon = top.includes(me)
  const shared = top.length > 1
  const name = (id: string) => id === me ? 'Du' : game.names[id] ?? 'Jemand'
  const others = game.ranking.filter((id) => !top.includes(id)).map((id) => game.names[id] ?? 'Jemand')
  const cards = (id: string) => game.counts[id] ?? 0
  const tricks = (id: string) => game.tricks[id] ?? 0

  const { match } = game
  const target = game.targetTricks
  /** Won because everyone else ran out of cards before anybody reached the target. */
  const lastStanding = !match && !!target && !shared && tricks(top[0]) < target
  /** Everybody else has left. */
  const walkover = !!match && match.gone.length > 0
  const score = (id: string) => {
    if (match) return `${match.wins[id]} ${match.wins[id] === 1 ? 'Sieg' : 'Siege'} · ${match.tricks[id]} Stiche`
    const won = `${tricks(id)}${target ? ` / ${target}` : ''} ${!target && tricks(id) === 1 ? 'Stich' : 'Stiche'}`
    return target ? `${won} · ${cards(id)} ${cards(id) === 1 ? 'Karte' : 'Karten'}` : `${cards(id)} Karten · ${won}`
  }

  const matchScore = match && game.ranking.map((id) => match.wins[id]).join(':')
  const title = shared ? 'Unentschieden!' : iWon ? 'Du gewinnst!' : `${name(top[0])} gewinnt!`
  const lead = shared
    ? `${top.map(name).join(' und ')} liegen gleichauf.`
    : walkover
      ? `${iWon ? 'Du bist' : `${name(top[0])} ist`} als Einzige:r noch da.`
    : matchScore
      ? `Das Match endet ${matchScore}.${iWon ? '' : ' Revanche?'}`
    : lastStanding
      ? `${iWon ? 'Du hast' : `${name(top[0])} hat`} als Einzige:r noch Karten.`
    : iWon
      ? others.length ? `${others.join(' und ')} ${others.length === 1 ? 'hat' : 'haben'} das Nachsehen.` : 'Starker Stapel.'
      : `Du holst ${tricks(me)} ${tricks(me) === 1 ? 'Stich' : 'Stiche'}. Revanche?`

  const share = async () => {
    const text = iWon
      ? `Ich hab gerade Matratzen Quartett gewonnen – ${match ? `mit ${match.wins[me]} Siegen` : `mit ${game.tricks[me]} Stichen`}. Trau dich:`
      : 'Ich spiele gerade Matratzen Quartett – Straßenmatratzen als Karten. Spiel mit:'
    const result = await shareOrCopy({ title: 'Matratzen Quartett', text, url: window.location.origin })
    if (result === 'copied') toast({ title: 'Text und Link kopiert' })
    if (result === 'failed') toast({ title: 'Teilen nicht möglich', variant: 'destructive' })
  }

  return (
    <PlayScreen className="play-screen--gold play-result">
      <header className="play-topbar">
        <button type="button" className="play-icon-button" aria-label="Zum Start" onClick={onLeave}><Home aria-hidden="true" /></button>
        <span className="play-eyebrow" style={{ color: '#e9d8b0' }}>{match ? 'Match vorbei' : 'Runde vorbei'}</span>
        <span className="play-topbar__spacer" />
      </header>

      <div className="play-trophy" aria-hidden="true"><Trophy /></div>
      <h1 className="play-result__title">{title}</h1>
      <p className="play-result__lead">{lead}</p>

      <UnlockButton large />
      {matchCards && !unopened && (
        <p className="play-reward" role="status">
          {matchCards.state === 'failed'
            ? <>{several ? 'Deine Karten fehlen' : 'Deine Karte fehlt'} noch <button type="button" onClick={matchCards.retry}>Nochmal versuchen</button></>
            : matchCards.state === 'pending' ? several ? 'Deine Karten werden geholt …' : 'Deine Karte wird geholt …'
              : <><Check aria-hidden="true" />{several ? 'Deine Karten sind' : 'Deine Karte ist'} in der Sammlung</>}
        </p>
      )}

      <ol className="play-ranking" aria-label="Rangliste">
        {game.ranking.map((id, index) => (
          <li key={id}>
            <span className="play-ranking__place">{index + 1}</span>
            <PlayerAvatar id={id} name={game.names[id] ?? '?'} small />
            <span className="play-ranking__name">{name(id)}</span>
            <span className="play-ranking__score">
              {score(id)}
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

      {!user && !hideAccountOffer && matchCards?.state === 'credited' && !unopened && (
        <KeepCards
          title="Nur in diesem Browser gespeichert"
          text="Mit einem Konto gehören deine Karten dauerhaft zu deinem Profil."
          later="Später"
          onLater={() => setHideAccountOffer(true)}
        />
      )}
    </PlayScreen>
  )
}
