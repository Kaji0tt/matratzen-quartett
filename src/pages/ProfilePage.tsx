import { Navigate } from 'react-router-dom'
import { BookOpen, Camera } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { signOut } from '@/hooks/use-auth'
import { useAuthStore } from '@/store/auth-store'

export function ProfilePage() {
  const { profile } = useAuthStore()

  if (!profile) return <Navigate to="/auth" replace />

  return (
    <div className="container mx-auto max-w-lg space-y-4 px-4 py-8">
      <div className="flex items-center gap-4">
        <div className="flex h-20 w-20 flex-shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-purple-600 text-3xl font-bold text-white">
          {profile.username[0].toUpperCase()}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold text-white">{profile.username}</h1>
          <p className="text-sm text-muted-foreground">Dabei seit {new Date(profile.created_at).toLocaleDateString('de-DE')}</p>
          {profile.is_admin ? <Badge variant="destructive">Admin</Badge> : profile.is_moderator && <Badge className="bg-purple-600">Mod</Badge>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {[
          { icon: BookOpen, label: 'Freigeschaltete Karten', value: profile.cards_collected },
          { icon: Camera, label: 'Eigene Funde', value: profile.cards_contributed },
        ].map(({ icon: Icon, label, value }) => (
          <Card key={label} className="border-border/50">
            <CardContent className="flex items-center gap-3 p-4">
              <Icon aria-hidden="true" className="h-5 w-5 flex-shrink-0 text-purple-400" />
              <div>
                <p className="text-lg font-bold text-white">{value.toLocaleString('de-DE')}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Button variant="destructive" size="sm" onClick={signOut}>Abmelden</Button>
    </div>
  )
}
