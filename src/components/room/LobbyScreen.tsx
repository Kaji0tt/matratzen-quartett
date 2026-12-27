import { useEffect, useState, type FormEvent } from 'react'
import { Check, ChevronLeft, Copy, Crown, Loader2, Pencil, Play, Plus, QrCode, Share2 } from 'lucide-react'
import QRCode from 'qrcode'
import { LineupPicker } from '@/components/deck/LineupPicker'
import { PlayerAvatar } from '@/components/room/play-art'
import { PlayScreen } from '@/components/room/PlayScreen'
import { copyText, shareOrCopy } from '@/lib/share'
import type { Room } from '@/hooks/use-room'
import { useDecks } from '@/hooks/use-decks'
import { toast } from '@/hooks/use-toast'
import { DECK_INFO, MODE_ORDER, MODES } from '@/lib/game-config'
import { cardsPerPlayer } from '@/lib/deck'
import { MAX_PLAYERS, MIN_PLAYERS } from '@/lib/quartett-engine'
import { cleanPlayerName, inviteUrl, MAX_NAME_LENGTH } from '@/lib/room'

function next<T>(options: T[], current: T): T {
  return options[(options.indexOf(current) + 1) % options.length]
}

export function LobbyScreen({ room, code, onRename, onLeave }: {
  room: Room
  code: string
  onRename: (name: string) => void
  onLeave: () => void
}) {
  const url = inviteUrl(code)
  const [copied, setCopied] = useState(false)
  const [qr, setQr] = useState<string | null>(null)
  const [showQr, setShowQr] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [showLineup, setShowLineup] = useState(false)
  const decks = useDecks()
  const settings = room.room?.settings
  const deck = settings && decks.ready ? decks.completeDeck(settings.mode) : null
  const playing = settings ? cardsPerPlayer(settings.mode, room.seated.length) : 0
  const lineup = room.lineup && room.lineup.mode === settings?.mode ? room.lineup.cardIds : []
  // The server lets anyone start when the host has left or closed their tab.
  const hostGone = !room.isHost && (!room.host || room.host.away)
  const mayStart = room.isHost || hostGone
  const canStart = mayStart && room.seated.length >= MIN_PLAYERS && !room.starting

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2200)
    return () => window.clearTimeout(timer)
  }, [copied])

  useEffect(() => {
    if (!showQr || qr) return
    QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#10092e', light: '#ffffff' } })
      .then(setQr)
      .catch(() => toast({ title: 'QR-Code konnte nicht erstellt werden', variant: 'destructive' }))
  }, [showQr, qr, url])

  const copyLink = async () => {
    if (await copyText(url)) setCopied(true)
    else toast({ title: 'Kopieren nicht möglich', description: url })
  }

  const share = async () => {
    const result = await shareOrCopy({ title: 'Matratzen Quartett', text: 'Spiel eine Runde Matratzen Quartett mit mir!', url })
    if (result === 'copied') setCopied(true)
    if (result === 'failed') toast({ title: 'Teilen nicht möglich', description: url })
  }

  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = cleanPlayerName(new FormData(event.currentTarget).get('name')?.toString() ?? '')
    if (value) onRename(value)
    setRenaming(false)
  }

  const statusText = room.seated.length < MIN_PLAYERS ? 'Warte auf Mitspieler:innen' : 'Bereit zum Start'
  const emptySeats = Math.max(0, MAX_PLAYERS - room.seated.length)

  return (
    <>
    <PlayScreen className="play-lobby">
      <header className="play-topbar">
        <button type="button" className="play-icon-button" aria-label="Lobby verlassen" onClick={onLeave}><ChevronLeft aria-hidden="true" /></button>
        <div className="play-topbar__title">
          <strong>Lobby</strong>
          <span><i className={`play-live-dot${room.status === 'error' ? ' play-live-dot--off' : ''}`} />{room.status === 'error' ? 'Verbindung unterbrochen' : statusText}</span>
        </div>
        <span className="play-topbar__spacer" />
      </header>

      <section className="play-invite" aria-label="Freunde einladen">
        <div className="play-eyebrow">Raum-Code</div>
        <div className="play-invite__code">{code}</div>
        <div className="play-invite__url">{url.replace(/^https?:\/\//, '')}</div>
        <button type="button" className="play-cta play-invite__copy" onClick={copyLink}>
          {copied ? <><Check aria-hidden="true" />Kopiert – ab in den Gruppenchat</> : <><Copy aria-hidden="true" />Einladungslink kopieren</>}
        </button>
        <span className="sr-only" role="status">{copied ? 'Einladungslink kopiert' : ''}</span>
        <div className="play-invite__more">
          <button type="button" className="play-secondary" onClick={share}><Share2 aria-hidden="true" />Teilen</button>
          <button type="button" className="play-secondary" aria-expanded={showQr} onClick={() => setShowQr((open) => !open)}><QrCode aria-hidden="true" />QR-Code</button>
        </div>
        {showQr && (
          <button type="button" className="play-qr" aria-label="QR-Code schließen" onClick={() => setShowQr(false)}>
            {qr ? <img src={qr} alt={`QR-Code für den Einladungslink zu Raum ${code}`} /> : <Loader2 className="play-spinner" aria-label="QR-Code wird erstellt" />}
            <span>Mit der Handykamera scannen<small>Zum Schließen tippen</small></span>
          </button>
        )}
      </section>

      <section className="play-section" aria-labelledby="lobby-seats">
        <div className="play-section__head">
          <h2 id="lobby-seats">Am Tisch</h2>
          <span>{room.seated.length} / {MAX_PLAYERS}</span>
        </div>
        <ul className="play-seats">
          {room.seated.map((member) => {
            const isMe = member.id === room.me
            return (
              <li key={member.id} className="play-seat">
                <PlayerAvatar id={member.id} name={member.name} />
                {isMe && renaming ? (
                  <form onSubmit={rename} style={{ display: 'flex', flex: 1, minWidth: 0 }}>
                    <label htmlFor="rename" className="sr-only">Dein Name</label>
                    <input id="rename" name="name" defaultValue={member.name} maxLength={MAX_NAME_LENGTH} autoFocus onBlur={(event) => event.currentTarget.form?.requestSubmit()} />
                  </form>
                ) : (
                  <span className="play-seat__name">{member.name}{isMe && <small>(Du)</small>}</span>
                )}
                {isMe && !renaming && (
                  <button type="button" className="play-seat__rename" aria-label="Namen ändern" onClick={() => setRenaming(true)}><Pencil aria-hidden="true" /></button>
                )}
                {member.host
                  ? <span className="play-chip play-chip--gold"><Crown aria-hidden="true" />Gastgeber:in</span>
                  : <span className="play-chip play-chip--cyan"><Check aria-hidden="true" />Dabei</span>}
              </li>
            )
          })}
          {emptySeats > 0 && (
            <li>
              <button type="button" className="play-seat play-seat--empty" onClick={share}>
                <span aria-hidden="true"><Plus /></span>{emptySeats === 1 ? 'Freie Matratze' : `${emptySeats} freie Matratzen`} – einladen
              </button>
            </li>
          )}
        </ul>
        {room.waiting.length > 0 && (
          <p className="play-waiting">Warteliste: {room.waiting.map((member) => member.name).join(', ')} – dabei, sobald ein Platz frei wird.</p>
        )}
      </section>

      {settings && (
        <div className="play-options">
          {deck && playing < deck.length ? (
            <button type="button" className="play-option" onClick={() => setShowLineup(true)}>
              <small>Dein Deck</small>
              <strong>{playing} von {deck.length} Karten</strong>
              <span>{lineup.length > 0 ? 'Eigene Auswahl' : 'Die stärksten'} · tippen</span>
            </button>
          ) : (
            <div className="play-option play-option--static">
              <small>Dein Deck</small>
              <strong>{deck ? 'Eigenes Deck' : decks.signedIn && !decks.ready && !decks.error ? '…' : DECK_INFO.label}</strong>
              <span>{deck ? `Alle ${deck.length} Karten spielen` : decks.signedIn ? 'Eigenes: in der Sammlung bauen' : DECK_INFO.hint}</span>
            </div>
          )}
          <button
            type="button"
            className="play-option"
            disabled={!room.isHost || room.savingSettings}
            aria-label={`Modus: ${MODES[settings.mode].label}${room.isHost ? ', tippen zum Wechseln' : ''}`}
            onClick={() => room.updateSettings({ mode: next(MODE_ORDER, settings.mode) })}
          >
            <small>Modus</small><strong>{MODES[settings.mode].label}</strong><span>{MODES[settings.mode].hint}</span>
          </button>
        </div>
      )}

      {settings && MODES[settings.mode].rules && <p className="play-mode-rules"><strong>So geht {MODES[settings.mode].label}:</strong> {MODES[settings.mode].rules}</p>}

      {room.room?.notice && <p className="play-notice" role="status">{room.room.notice}</p>}

      <div className="play-dock">
        {mayStart ? (
          <button type="button" className="play-cta" disabled={!canStart} onClick={() => void room.startGame()}>
            {room.starting ? <Loader2 className="play-spinner" aria-hidden="true" /> : <Play aria-hidden="true" fill="currentColor" />}
            {room.isHost ? 'Spiel starten' : 'Selbst starten'}
          </button>
        ) : (
          <div className="play-wait-host" role="status">
            <Loader2 aria-hidden="true" />
            {room.hostOnline ? `Warte, bis ${room.host?.name ?? 'die Gastgeber:in'} startet` : 'Gastgeber:in ist gerade offline'}
          </div>
        )}
        <p className="play-note">
          {hostGone
            ? `${room.host?.name ?? 'Die Gastgeber:in'} ist weg – du kannst die Runde selbst starten.`
            : mayStart && room.seated.length < MIN_PLAYERS
            ? 'Ab 2 Spieler:innen · Schick den Link, dann geht’s los'
            : 'Ab 2 Spieler:innen · Später Dazukommende steigen in der nächsten Runde ein'}
        </p>
      </div>
    </PlayScreen>
    {showLineup && settings && deck && playing < deck.length && (
      <LineupPicker
        key={`${settings.mode}-${playing}`}
        deck={deck}
        chosen={lineup}
        count={playing}
        onSave={async (cardIds) => !!await room.saveLineup(settings.mode, cardIds)}
        onClose={() => setShowLineup(false)}
      />
    )}
    </>
  )
}
