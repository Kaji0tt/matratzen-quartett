import type { FormEvent } from 'react'
import { ArrowRight, Crown } from 'lucide-react'
import { MattressArt, MiniCard, NameField, PlayerAvatar } from '@/components/room/play-art'
import type { Room } from '@/hooks/use-room'
import { MODES } from '@/lib/game-config'
import { MAX_PLAYERS } from '@/lib/quartett-engine'

export function JoinScreen({ room, code, name, onNameChange, onJoin }: {
  room: Room
  code: string
  name: string
  onNameChange: (name: string) => void
  onJoin: () => void
}) {
  const hostName = room.host?.name
  const free = Math.max(0, MAX_PLAYERS - room.members.length)
  const running = !!room.game && room.game.phase !== 'finished'
  const mode = room.room?.settings.mode

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onJoin()
  }

  return (
    <div className="play-screen play-join">
      <div className="play-shell">
        <div className="play-join__brand"><Crown aria-hidden="true" /><span>MATRATZEN</span> QUARTETT</div>

        <div className="play-fan" aria-hidden="true">
          <MiniCard rarity="rare" plain><span className="play-mini-card__art"><MattressArt /></span></MiniCard>
          <MiniCard rarity="legendary" plain><span className="play-mini-card__art"><MattressArt tint="warm" /></span></MiniCard>
          <MiniCard rarity="epic" plain><span className="play-join__question">?</span></MiniCard>
        </div>

        <div className="play-eyebrow play-join__eyebrow">Einladung</div>
        <h1 className="play-join__title">
          {hostName ? <>{hostName} lädt dich<br /><span>zum Quartett ein</span></> : <>Du bist zum<br /><span>Quartett eingeladen</span></>}
        </h1>

        <div className="play-join__room">
          {room.members.length > 0 && (
            <span className="play-stack" aria-hidden="true">
              {room.members.slice(0, MAX_PLAYERS).map((member) => <PlayerAvatar key={member.id} id={member.id} name={member.name} small />)}
              {Array.from({ length: free }, (_, index) => <span key={index} className="play-stack__empty" />)}
            </span>
          )}
          <span>
            Raum {code}
            {room.room && room.members.length > 0 && (
              running ? ' · Runde läuft gerade' : free > 0 ? ` · noch ${free} ${free === 1 ? 'Platz' : 'Plätze'} frei` : ' · Tisch voll, Warteliste'
            )}
          </span>
        </div>

        <form onSubmit={submit}>
          <NameField id="player-name" label="Wie sollen dich die anderen nennen?" value={name} onChange={onNameChange} />
          <button type="submit" className="play-cta">Beitreten<ArrowRight aria-hidden="true" /></button>
        </form>
        <p className="play-note">
          {running
            ? 'Die anderen spielen gerade. Du bist ab der nächsten Runde dabei.'
            : 'Kein Konto, keine App. Ein Konto brauchst du erst, wenn du Karten behalten willst.'}
        </p>

        <section className="play-rules" aria-labelledby="join-rules">
          <h2 id="join-rules">So geht's</h2>
          <ol>
            <li><b>1</b>Jede Karte ist eine echte, auf der Straße gefundene Matratze.</li>
            {mode === 'hand' ? (
              <>
                <li><b>2</b>Wer dran ist, sagt einen Wert an. Dann legen alle verdeckt eine von drei Handkarten.</li>
                <li><b>3</b>Der höchste Wert gewinnt die Karten. Wer am Ende die meisten hat, siegt.</li>
              </>
            ) : (
              <>
                <li><b>2</b>Wer dran ist, wählt einen Wert. Der höchste holt den Stich.</li>
                <li><b>3</b>{mode === 'sprint' ? `Wer zuerst ${MODES.sprint.targetTricks} Stiche holt, gewinnt.` : 'Wer am Ende alle Karten hat, gewinnt.'}</li>
              </>
            )}
          </ol>
        </section>
      </div>
    </div>
  )
}
