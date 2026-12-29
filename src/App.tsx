import { useEffect, useRef } from 'react'
import { BrowserRouter, Navigate, Routes, Route, useNavigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Layout } from '@/components/layout/Layout'
import { HomePage } from '@/pages/HomePage'
import { AuthPage } from '@/pages/AuthPage'
import { NewPasswordPage, PasswordResetPage } from '@/pages/PasswordPages'
import { openedFromRecoveryLink } from '@/lib/supabase'
import { CollectionPage } from '@/pages/CollectionPage'
import { DecksPage } from '@/pages/DecksPage'
import { ExchangePage } from '@/pages/ExchangePage'
import { ProfilePage } from '@/pages/ProfilePage'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { AdminPage } from '@/pages/AdminPage'
import { ManualCardsPage } from '@/pages/ManualCardsPage'
import { SubmitCardPage } from '@/pages/SubmitCardPage'
import { SubmissionsPage } from '@/pages/SubmissionsPage'
import { RoomPage } from '@/pages/RoomPage'
import { UnlockOverlay } from '@/components/unlock/UnlockOverlay'
import { useAuth } from '@/hooks/use-auth'
import { useNotificationCount } from '@/hooks/use-notifications'
import { usePendingRewards } from '@/hooks/use-pending-rewards'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 1,
    },
  },
})

function AppRoutes() {
  const { user } = useAuth() // Initialize auth listener
  const navigate = useNavigate()
  const signedIn = !!user
  const recovering = useRef(openedFromRecoveryLink)
  // The reset link signs in; what the player came for is choosing a new password.
  useEffect(() => {
    if (!recovering.current || !signedIn) return
    recovering.current = false
    navigate('/auth/password', { replace: true })
  }, [signedIn, navigate])
  usePendingRewards()
  useNotificationCount()
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />}>
          <Route path="auth" element={<AuthPage key="login" />} />
          <Route path="auth/register" element={<AuthPage key="register" mode="register" />} />
          <Route path="auth/reset" element={<PasswordResetPage />} />
          <Route path="auth/password" element={<NewPasswordPage />} />
        </Route>
        <Route path="/collection" element={<CollectionPage />} />
        <Route path="/decks" element={<DecksPage />} />
        <Route path="/exchange" element={<ExchangePage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/cards" element={<ManualCardsPage />} />
        <Route path="/submit" element={<SubmitCardPage />} />
        <Route path="/submissions" element={<SubmissionsPage />} />
        <Route path="/r/:code" element={<RoomPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
        <UnlockOverlay />
      </BrowserRouter>
    </QueryClientProvider>
  )
}
