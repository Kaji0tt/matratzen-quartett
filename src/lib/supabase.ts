import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database-gen'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? ''
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  || import.meta.env.VITE_SUPABASE_ANON_KEY
  || ''

/** This page was opened from a password reset email. Read here, because the client clears the address. */
export const openedFromRecoveryLink = new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'

export const supabase = createClient<Database>(supabaseUrl, supabaseKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
})

export type SupabaseClient = typeof supabase
