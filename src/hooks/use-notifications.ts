import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAppStore } from '@/store/app-store'
import { useAuthStore } from '@/store/auth-store'

export const notificationsKey = (userId: string | undefined) => ['notifications', userId]

/** The newest notifications of the signed-in player. */
export function useNotifications() {
  const userId = useAuthStore((state) => state.user?.id)
  const queryClient = useQueryClient()
  const list = useQuery({
    queryKey: notificationsKey(userId),
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from('notifications').select('id,type,title,message,is_read,created_at')
        .eq('user_id', userId!).order('created_at', { ascending: false }).limit(50)
      if (error) throw error
      return data
    },
    refetchInterval: 60_000,
  })
  const markRead = useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.from('notifications').update({ is_read: true }).in('id', ids)
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsKey(userId) }),
  })
  return { list, markRead }
}

/** Keeps the unread count in the account menu up to date. */
export function useNotificationCount() {
  const { list } = useNotifications()
  const setNotificationCount = useAppStore((state) => state.setNotificationCount)
  const unread = list.data?.filter((entry) => !entry.is_read).length ?? 0
  useEffect(() => setNotificationCount(unread), [unread, setNotificationCount])
}
