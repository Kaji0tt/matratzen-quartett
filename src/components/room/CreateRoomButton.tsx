import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { NameField } from '@/components/room/play-art'
import { callGame } from '@/lib/game-api'
import { cleanPlayerName, getStoredPlayerName, markRoomJoined, randomGuestName, storePlayerName } from '@/lib/room'
import { toast } from '@/hooks/use-toast'
import { useAuthStore } from '@/store/auth-store'

/**
 * Creates a room in one click. Only the very first time on a device – when no player
 * name is stored yet – it asks for a name first, because that name goes into the invite.
 */
export function CreateRoomButton({ className = 'play-cta', children }: { className?: string; children: ReactNode }) {
  const navigate = useNavigate()
  const username = useAuthStore((state) => state.profile?.username)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)

  // The server picks the code and seats the creator as host.
  const create = async (playerName: string) => {
    if (creating) return
    setCreating(true)
    try {
      const { room } = await callGame({ action: 'create', name: playerName })
      markRoomJoined(room.code)
      setOpen(false)
      navigate(`/r/${room.code}`)
    } catch (error) {
      toast({
        title: 'Spiel konnte nicht erstellt werden',
        description: error instanceof Error ? error.message : 'Bitte versuch es gleich noch einmal.',
        variant: 'destructive',
      })
    } finally {
      setCreating(false)
    }
  }

  const start = () => {
    const stored = getStoredPlayerName()
    if (stored) {
      void create(stored)
      return
    }
    setName(username ?? randomGuestName())
    setOpen(true)
  }

  const confirm = (event: FormEvent) => {
    event.preventDefault()
    const clean = cleanPlayerName(name) || randomGuestName()
    storePlayerName(clean)
    void create(clean)
  }

  const preview = cleanPlayerName(name) || 'Du'

  return (
    <>
      <button type="button" className={className} onClick={start} disabled={creating} aria-busy={creating}>
        {creating && !open ? <><Loader2 className="play-spinner" aria-hidden="true" />Raum wird erstellt …</> : children}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="play-name-dialog">
          <DialogTitle className="play-name-dialog__title">Wie sollen dich die anderen nennen?</DialogTitle>
          <DialogDescription className="play-name-dialog__lead">
            Dein Name steht in der Einladung. So wissen deine Freund:innen, wer sie einlädt.
          </DialogDescription>
          <form onSubmit={confirm}>
            <NameField id="host-name" label="Dein Name" value={name} onChange={setName} autoFocus />
            <p className="play-name-dialog__preview" aria-live="polite">
              In der Einladung steht: <strong>„{preview} lädt dich zum Quartett ein“</strong>
            </p>
            <button type="submit" className="play-cta" disabled={creating}>
              {creating ? <Loader2 className="play-spinner" aria-hidden="true" /> : null}Spiel erstellen{!creating && <ArrowRight aria-hidden="true" />}
            </button>
          </form>
          <p className="play-note">Wir fragen nur dieses eine Mal. Ändern kannst du den Namen später in der Lobby.</p>
        </DialogContent>
      </Dialog>
    </>
  )
}
