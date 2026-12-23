import { useState, type FormEvent } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import { ArrowRight, Coins, Crown, Swords, Users } from 'lucide-react'
import { AccountMenu } from '@/components/layout/AccountMenu'
import { CreateRoomButton } from '@/components/room/CreateRoomButton'
import { MattressArt, MiniCard } from '@/components/room/play-art'
import { readRoomCodeInput } from '@/lib/room'
import { useAuthStore } from '@/store/auth-store'
import { useDemoGameStore } from '@/store/demo-game-store'

export function HomePage() {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const profile = useAuthStore((state) => state.profile)
  const isLoading = useAuthStore((state) => state.isLoading)
  const demoCoins = useDemoGameStore((state) => state.coins)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState('')
  const coins = profile?.coins ?? demoCoins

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
      <div className="play-screen">
        <div className="play-shell">
          <header className="play-home__header">
            <div className="play-home__brand">
              <Crown aria-hidden="true" />
              <span><span>MATRATZEN</span><br />QUARTETT</span>
            </div>
            <div className="play-home__meta">
              <Link to="/shop" className="play-wallet" aria-label={isLoading ? 'Münzen werden geladen' : `${profile ? 'Münzen' : 'Demo-Münzen'}: ${coins}, zum Shop`}>
                <Coins aria-hidden="true" />
                {isLoading ? '…' : coins.toLocaleString('de-DE')}
              </Link>
              <div className="play-home__account"><AccountMenu /></div>
            </div>
          </header>

          <div className="play-fan" aria-hidden="true">
            <MiniCard rarity="rare" name="Lattenrost Ost" meters={[70, 45, 85]} />
            <MiniCard rarity="legendary" name="Sperrmüll-Thron" meters={[90, 75, 95]} />
            <MiniCard rarity="epic" name="Hinterhof-King" meters={[80, 60, 92]} />
          </div>

          <h1 className="play-home__title">Quartett mit<br /><span>Straßenmatratzen</span></h1>
          <p className="play-home__lead">Lade Freunde per Link ein und spielt sofort – ohne Anmeldung.</p>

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

          <Link to="/training" className="play-text-link play-home__bot">
            <Swords aria-hidden="true" />Erst mal allein gegen den Bot üben
          </Link>

          <div className="play-home__more">
            <Link to="/submit" className="play-submit" aria-label="Matratze einreichen: Dein Fund wird deine Karte">
              <span className="play-submit__glow" aria-hidden="true" />
              <span className="play-submit__skyline" aria-hidden="true" />
              <span className="play-submit__finder" aria-hidden="true">
                <i /><i /><i /><i />
                <MattressArt />
                <span className="play-brush play-brush--cyan play-submit__sticker">+1 KARTE</span>
              </span>
              <span className="play-submit__copy" aria-hidden="true">
                <span className="play-brush play-brush--cyan">EINREICHEN</span>
                <span className="play-marker-title">Dein Fund.<br /><span>Deine Karte.</span></span>
              </span>
            </Link>

            <div className="play-tiles">
              <Link to="/collection" className="play-tile play-tile--collection" aria-label="Sammlung ansehen">
                <span className="play-tile__fan" aria-hidden="true">
                  <MiniCard rarity="rare" plain><span className="play-mini-card__art"><MattressArt /></span></MiniCard>
                  <MiniCard rarity="epic" plain><span className="play-mini-card__art"><MattressArt /></span></MiniCard>
                  <MiniCard rarity="legendary" plain tag="LEGENDÄR"><span className="play-mini-card__art"><MattressArt tint="warm" /></span></MiniCard>
                </span>
                <span className="play-brush play-brush--blue" aria-hidden="true">SAMMLUNG</span>
                <ArrowRight className="play-tile__arrow" aria-hidden="true" />
              </Link>

              <Link to="/boosters" className="play-tile play-tile--booster" aria-label="Booster öffnen">
                <span className="play-tile__rays" aria-hidden="true" />
                <span className="play-pack" aria-hidden="true">
                  <Crown />
                  <span>MATRATZEN</span>
                  <strong>QUARTETT</strong>
                </span>
                <span className="play-sticker" aria-hidden="true">5<br />KARTEN</span>
                <span className="play-brush" aria-hidden="true">BOOSTER</span>
                <ArrowRight className="play-tile__arrow" aria-hidden="true" />
              </Link>
            </div>

            {!user && (
              <p className="play-note">
                Als Gast unterwegs · <Link to="/auth/register">Konto erstellen</Link>, um Karten zu behalten
              </p>
            )}
          </div>
        </div>
      </div>
      <Outlet />
    </>
  )
}
