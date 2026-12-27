import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Layout } from '@/components/layout/Layout'
import { HomePage } from '@/pages/HomePage'
import { AuthPage } from '@/pages/AuthPage'
import { BoosterPage } from '@/pages/BoosterPage'
import { CollectionPage } from '@/pages/CollectionPage'
import { DecksPage } from '@/pages/DecksPage'
import { TradingPage } from '@/pages/TradingPage'
import { LeaderboardPage } from '@/pages/LeaderboardPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { NotificationsPage } from '@/pages/NotificationsPage'
import { AdminPage } from '@/pages/AdminPage'
import { ManualCardsPage } from '@/pages/ManualCardsPage'
import { SubmitCardPage } from '@/pages/SubmitCardPage'
import { SubmissionsPage } from '@/pages/SubmissionsPage'
import { RecyclingPage } from '@/pages/RecyclingPage'
import { CoinsPage } from '@/pages/CoinsPage'
import { TrainingPage } from '@/pages/TrainingPage'
import { RoomPage } from '@/pages/RoomPage'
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
  useAuth() // Initialize auth listener
  usePendingRewards()
  useNotificationCount()
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />}>
          <Route path="auth" element={<AuthPage key="login" />} />
          <Route path="auth/register" element={<AuthPage key="register" mode="register" />} />
        </Route>
        <Route path="/boosters" element={<BoosterPage />} />
        <Route path="/collection" element={<CollectionPage />} />
        <Route path="/decks" element={<DecksPage />} />
        <Route path="/trading" element={<TradingPage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/cards" element={<ManualCardsPage />} />
        <Route path="/submit" element={<SubmitCardPage />} />
        <Route path="/submissions" element={<SubmissionsPage />} />
        <Route path="/recycling" element={<RecyclingPage />} />
        <Route path="/coins" element={<CoinsPage />} />
        <Route path="/shop" element={<Navigate to="/coins" replace />} />
        <Route path="/training" element={<TrainingPage />} />
        <Route path="/r/:code" element={<RoomPage />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  )
}
