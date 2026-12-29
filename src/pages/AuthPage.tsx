import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Mail, Lock, User, Loader2, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthDialog } from '@/components/layout/AuthDialog'
import { useAuthStore } from '@/store/auth-store'
import { getAuthErrorMessage } from '@/lib/auth-errors'
import { supabase } from '@/lib/supabase'
import { toast } from '@/hooks/use-toast'

export function AuthPage({ mode = 'login' }: { mode?: 'login' | 'register' }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [username, setUsername] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.hash.slice(1))
    const search = new URLSearchParams(window.location.search)
    const description = params.get('error_description') ?? search.get('error_description')
    const code = params.get('error_code') ?? search.get('error_code')
    return description || code ? getAuthErrorMessage(Object.assign(new Error(description ?? 'Anmeldung fehlgeschlagen.'), { code })) : null
  })
  const { user, isLoading: isAuthLoading } = useAuthStore()

  if (user && !isAuthLoading) return <Navigate to="/" replace />

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading || isAuthLoading) return
    setErrorMessage(null)
    if (mode === 'register' && username.trim().length < 3) {
      setErrorMessage('Der Benutzername muss mindestens 3 Zeichen ohne äußere Leerzeichen enthalten.')
      return
    }
    if (mode === 'register' && password !== passwordConfirmation) {
      setErrorMessage('Die Passwörter stimmen nicht überein.')
      return
    }
    setIsLoading(true)

    try {
      if (mode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { username: username.trim() } },
        })
        if (error) throw error
        // Only without a session if "Confirm email" is switched on in the Supabase project.
        if (!data.session) throw new Error('Die Registrierung ist gerade nicht möglich. Bitte versuche es später erneut.')
        toast({ title: 'Willkommen! Dein Account wurde erstellt.' })
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
        toast({ title: 'Willkommen zurück!', variant: 'default' })
      }
    } catch (err) {
      setErrorMessage(getAuthErrorMessage(err))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthDialog
      title={mode === 'login' ? 'Anmelden' : 'Registrieren'}
      description={mode === 'login' ? 'Deine Sammlung wartet auf dich.' : 'Dein Fund. Deine Karten. Dein Quartett.'}
      error={errorMessage}
    >
      <form onSubmit={handleSubmit} aria-busy={isLoading || isAuthLoading}>
        <fieldset disabled={isLoading || isAuthLoading} className="space-y-4">
          {mode === 'register' && (
            <div className="space-y-2">
              <Label htmlFor="username">Benutzername</Label>
              <div className="relative">
                <User aria-hidden="true" className="auth-dialog__input-icon" />
                <Input
                  id="username"
                  autoComplete="username"
                  placeholder="MatratzenKönig"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="auth-dialog__input"
                  required
                  minLength={3}
                  maxLength={20}
                />
              </div>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="email">E-Mail</Label>
            <div className="relative">
              <Mail aria-hidden="true" className="auth-dialog__input-icon" />
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="du@beispiel.de"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="auth-dialog__input"
                required
                aria-describedby={mode === 'register' ? 'email-hint' : undefined}
              />
            </div>
            {mode === 'register' && <p id="email-hint" className="text-xs text-muted-foreground">Nur dafür da, dein Passwort zurückzusetzen, falls du es vergisst.</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Passwort</Label>
            <div className="relative">
              <Lock aria-hidden="true" className="auth-dialog__input-icon" />
              <Input
                id="password"
                type="password"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                placeholder="Dein Passwort"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="auth-dialog__input"
                required
                minLength={6}
                aria-describedby={mode === 'register' ? 'password-hint' : undefined}
              />
            </div>
          </div>
          {mode === 'register' && (
            <div className="space-y-2">
              <Label htmlFor="password-confirmation">Passwort wiederholen</Label>
              <div className="relative">
                <Lock aria-hidden="true" className="auth-dialog__input-icon" />
                <Input
                  id="password-confirmation"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Noch einmal dein Passwort"
                  value={passwordConfirmation}
                  onChange={(e) => setPasswordConfirmation(e.target.value)}
                  className="auth-dialog__input"
                  required
                  minLength={6}
                  aria-describedby="password-hint"
                />
              </div>
              <p id="password-hint" className="text-xs text-muted-foreground">Mindestens 6 Zeichen. Verwende am besten ein langes, einzigartiges Passwort.</p>
            </div>
          )}
          <Button type="submit" variant="outline" className="auth-dialog__submit" disabled={isLoading || isAuthLoading}>
            {(isLoading || isAuthLoading) && <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />}
            {mode === 'login' ? 'Anmelden' : 'Account erstellen'}
            {!isLoading && !isAuthLoading && <ArrowRight aria-hidden="true" />}
          </Button>
        </fieldset>
        {mode === 'login' && <Link to="/auth/reset" className="auth-dialog__link">Passwort vergessen?</Link>}
        <Link to={mode === 'login' ? '/auth/register' : '/auth'} className="auth-dialog__link">
          {mode === 'login' ? 'Noch kein Account? Jetzt registrieren' : 'Bereits registriert? Anmelden'}
        </Link>
      </form>
    </AuthDialog>
  )
}
