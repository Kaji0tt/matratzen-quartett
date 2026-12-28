import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Loader2, Users } from 'lucide-react'
import { AugmentScreen } from '@/components/room/AugmentScreen'
import { GameScreen } from '@/components/room/GameScreen'
import { JoinScreen } from '@/components/room/JoinScreen'
import { LobbyScreen } from '@/components/room/LobbyScreen'
import { PlayScreen } from '@/components/room/PlayScreen'
import { ResultScreen } from '@/components/room/ResultScreen'
import { useRoom } from '@/hooks/use-room'
import { CreateRoomButton } from '@/components/room/CreateRoomButton'
import {
  cleanPlayerName, forgetRoom, getStoredPlayerName, hasJoinedRoom,
  markRoomJoined, normalizeRoomCode, randomGuestName, storePlayerName,
} from '@/lib/room'
import { useAuthStore } from '@/store/auth-store'

function CenterScreen({ children }: { children: React.ReactNode }) {
  return (
    <PlayScreen><div className="play-center">{children}</div></PlayScreen>
  )
}

function NewRoomButton() {
  return <CreateRoomButton><Users aria-hidden="true" />Neues Spiel erstellen</CreateRoomButton>
}

export function RoomPage() {
  const { code: rawCode = '' } = useParams()
  const code = normalizeRoomCode(rawCode)
  if (!code) {
    return (
      <CenterScreen>
        <h1>Raum nicht gefunden</h1>
        <p>Der Link ist unvollständig. Ein Raum-Code hat 5 Zeichen, zum Beispiel MQ7K2.</p>
        <NewRoomButton />
      </CenterScreen>
    )
  }
  return <RoomView key={code} code={code} />
}

function RoomView({ code }: { code: string }) {
  const navigate = useNavigate()
  const username = useAuthStore((state) => state.profile?.username)
  const [joined, setJoined] = useState(() => hasJoinedRoom(code))
  const [name, setName] = useState(() => getStoredPlayerName() ?? username ?? randomGuestName())
  const trackedName = cleanPlayerName(name) || 'Gast'
  const room = useRoom(code, { joined, name: trackedName })

  useEffect(() => {
    document.title = `Raum ${code} · Matratzen Quartett`
    return () => { document.title = 'Matratzen Quartett' }
  }, [code])

  const join = () => {
    const clean = cleanPlayerName(name) || randomGuestName()
    setName(clean)
    storePlayerName(clean)
    markRoomJoined(code)
    setJoined(true)
  }

  const rename = (value: string) => {
    setName(value)
    storePlayerName(value)
  }

  const leave = () => {
    const running = room.game && room.game.phase !== 'finished' && room.game.seats.includes(room.me)
    if (running && !window.confirm('Spiel wirklich verlassen? Deine Karten werden dann automatisch weitergespielt.')) return
    forgetRoom(code)
    void room.leave()
    navigate('/')
  }

  if (room.roomMissing) {
    return (
      <CenterScreen>
        <h1>Dieser Raum ist leer</h1>
        <p>Alle sind gegangen oder der Code stimmt nicht. Starte einfach ein eigenes Spiel und lade die anderen ein.</p>
        <NewRoomButton />
      </CenterScreen>
    )
  }

  if (!joined) {
    return <JoinScreen room={room} code={code} name={name} onNameChange={setName} onJoin={join} />
  }

  if (!room.room && room.loadError) {
    return (
      <CenterScreen>
        <h1>Keine Verbindung</h1>
        <p>Der Spielserver ist gerade nicht erreichbar ({room.loadError}). Prüfe deine Internetverbindung und lade die Seite neu.</p>
        <button type="button" className="play-cta" onClick={() => window.location.reload()}>Neu laden</button>
      </CenterScreen>
    )
  }

  if (!room.room) {
    return (
      <CenterScreen>
        <Loader2 className="play-spinner" aria-hidden="true" />
        <p role="status">Verbinde mit Raum {code} …</p>
      </CenterScreen>
    )
  }

  if (!room.game) return <LobbyScreen room={room} code={code} onRename={rename} onLeave={leave} />
  if (room.game.phase === 'finished') return <ResultScreen room={room} onLeave={leave} />
  if (room.game.phase === 'augment' && room.game.match) return <AugmentScreen room={room} match={room.game.match} onLeave={leave} />
  return <GameScreen room={room} onLeave={leave} />
}
