import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, Loader2, Lock, Mail, MailCheck } from 'lucide-react'
import { AuthDialog } from '@/components/layout/AuthDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from '@/hooks/use-toast'
import { getAuthErrorMessage } from '@/lib/auth-errors'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/store/auth-store'

function SubmitButton({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <Button type="submit" variant="outline" className="auth-dialog__submit" disabled={busy}>
      {busy && <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />}
      {children}
      {!busy && <ArrowRight aria-hidden="true" />}
    </Button>
  )
}

/** Asks for the email address and sends a link that leads to NewPasswordPage. */
export function PasswordResetPage() {
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const address = email.trim()
      // /auth is the return address allowed in the Supabase project; App.tsx takes it from there.
      const { error } = await supabase.auth.resetPasswordForEmail(address, { redirectTo: `${window.location.origin}/auth` })
      if (error) throw error
      setSentTo(address)
    } catch (error) {
      setError(getAuthErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthDialog title="Passwort vergessen" description="Wir schicken dir einen Link, mit dem du ein neues festlegst." error={error}>
      {sentTo ? (
        <div className="auth-dialog__confirmation space-y-4" role="status">
          <MailCheck aria-hidden="true" className="h-10 w-10 text-cyan-300" />
          <p className="text-sm">
            Wenn es ein Konto mit <strong className="break-all">{sentTo}</strong> gibt, ist der Link unterwegs. Schau auch im Spam-Ordner nach.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} aria-busy={busy}>
          <fieldset disabled={busy} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="reset-email">E-Mail</Label>
              <div className="relative">
                <Mail aria-hidden="true" className="auth-dialog__input-icon" />
                <Input id="reset-email" type="email" autoComplete="email" placeholder="du@beispiel.de" className="auth-dialog__input"
                  value={email} onChange={(event) => setEmail(event.target.value)} required />
              </div>
            </div>
            <SubmitButton busy={busy}>Link anfordern</SubmitButton>
          </fieldset>
        </form>
      )}
      <Link to="/auth" className="auth-dialog__link">Zur Anmeldung</Link>
    </AuthDialog>
  )
}

/** Opened from the link in the email, which has already signed the player in. */
export function NewPasswordPage() {
  const navigate = useNavigate()
  const { user, isLoading } = useAuthStore()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!user && !isLoading) return <Navigate to="/auth/reset" replace />

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      toast({ title: 'Dein neues Passwort gilt ab jetzt' })
      navigate('/', { replace: true })
    } catch (error) {
      setError(getAuthErrorMessage(error))
      setBusy(false)
    }
  }

  return (
    <AuthDialog title="Neues Passwort" description="Leg fest, womit du dich ab jetzt anmeldest." error={error}>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy || !user} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="new-password">Neues Passwort</Label>
            <div className="relative">
              <Lock aria-hidden="true" className="auth-dialog__input-icon" />
              <Input id="new-password" type="password" autoComplete="new-password" className="auth-dialog__input"
                value={password} onChange={(event) => setPassword(event.target.value)} required minLength={6} aria-describedby="new-password-hint" />
            </div>
            <p id="new-password-hint" className="text-xs text-muted-foreground">Mindestens 6 Zeichen.</p>
          </div>
          <SubmitButton busy={busy}>Passwort speichern</SubmitButton>
        </fieldset>
      </form>
    </AuthDialog>
  )
}
