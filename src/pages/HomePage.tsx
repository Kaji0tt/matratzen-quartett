import { useState, type FormEvent } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import { Crown, Users } from 'lucide-react'
import { AccountMenu } from '@/components/layout/AccountMenu'
import { CreateRoomButton } from '@/components/room/CreateRoomButton'
import { PlayScreen } from '@/components/room/PlayScreen'
import { MattressArt, MiniCard } from '@/components/room/play-art'
import { readRoomCodeInput } from '@/lib/room'
import { useAuthStore } from '@/store/auth-store'

export function HomePage() {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState('')

  const joinRoom = (event: FormEvent) => {
    event.preventDefault()
    const roomCode = readRoomCodeInput(code)
    if (!roomCode) {
      setCodeError('Ein Raum-Code hat 5 Zeichen, zum Beispiel MQ7K2.')
      return
    }
    navigate(`/r/${roomCode}`)
  }

  return (
    <>
      <PlayScreen className="play-home">
        <header className="play-home__header">
          <h1 className="play-home__brand">
            <Crown aria-hidden="true" />
            <span><span>MATRATZEN</span><br />QUARTETT</span>
          </h1>
          <div className="play-home__meta">
            <div className="play-home__account"><AccountMenu /></div>
          </div>
        </header>

        <div className="play-fan" aria-hidden="true">
          <MiniCard rarity="rare" name="Lattenrost Ost" meters={[70, 45, 85]} />
          <MiniCard rarity="legendary" name="Sperrmüll-Thron" meters={[90, 75, 95]} />
          <MiniCard rarity="epic" name="Hinterhof-King" meters={[80, 60, 92]} />
        </div>

        <ol className="play-steps" aria-label="So startest du ein Spiel">
          <li><b>1</b>Erstellen</li>
          <li><b>2</b>Link teilen</li>
          <li><b>3</b>Spielen</li>
        </ol>

        <CreateRoomButton className="play-cta play-home__create">
          <Users aria-hidden="true" />Spiel erstellen
        </CreateRoomButton>

        <form className="play-join-form" onSubmit={joinRoom} noValidate>
          <label htmlFor="room-code" className="sr-only">Raum-Code oder Einladungslink</label>
          <input
            id="room-code"
            value={code}
            onChange={(event) => { setCode(event.target.value); setCodeError('') }}
            placeholder="Code eingeben"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={codeError ? true : undefined}
            aria-describedby={codeError ? 'room-code-error' : undefined}
          />
          <button type="submit" className="play-secondary">Beitreten</button>
        </form>
        {codeError && <p id="room-code-error" className="play-field-error" role="alert">{codeError}</p>}

        <div className="play-home__more">
          <Link to="/submit" className="play-submit" aria-label="Karte hinzufügen: Dein Fund wird deine Karte">
            <span className="play-submit__glow" aria-hidden="true" />
            <span className="play-submit__skyline" aria-hidden="true" />
            <span className="play-submit__finder" aria-hidden="true">
              <i /><i /><i /><i />
              <MattressArt />
              <span className="play-brush play-brush--cyan play-submit__sticker">+1 KARTE</span>
            </span>
            <span className="play-submit__copy" aria-hidden="true">
              <span className="play-brush play-brush--cyan">KARTE HINZUFÜGEN</span>
              <span className="play-marker-title">Dein Fund.<br /><span>Deine Karte.</span></span>
            </span>
          </Link>

          <div className="play-tiles">
            <Link to="/collection" className="play-tile play-tile--collection" aria-label="Sammlung ansehen: Ein Sieg bringt drei Karten">
              <span className="play-tile__fan" aria-hidden="true">
                <MiniCard rarity="rare" plain><span className="play-mini-card__art"><MattressArt /></span></MiniCard>
                <MiniCard rarity="epic" plain><span className="play-mini-card__art"><MattressArt /></span></MiniCard>
                <MiniCard rarity="legendary" plain tag="LEGENDÄR"><span className="play-mini-card__art"><MattressArt tint="warm" /></span></MiniCard>
              </span>
              <span className="play-submit__copy" aria-hidden="true">
                <span className="play-brush play-brush--blue">SAMMLUNG</span>
                <span className="play-marker-title">Ein Sieg.<br /><span>Drei Karten.</span></span>
              </span>
            </Link>
          </div>

          {!user && (
            <p className="play-note">
              Als Gast unterwegs · <Link to="/auth/register">Konto erstellen</Link>, um deine Karten dauerhaft zu behalten
            </p>
          )}
        </div>
      </PlayScreen>
      <Outlet />
    </>
  )
}
