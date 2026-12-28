import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Card } from '@/types'

/** A card from a finished game. It already belongs to the account; opening it is only the show. */
export interface Unlock {
  gameId: string
  userId: string
  card: Card
}

interface UnlockState {
  waiting: Unlock[]
  /** Games whose card was opened, so asking the server again does not wrap it up a second time. */
  opened: string[]
  /** The cards being opened right now. Survives a rematch that somebody else starts meanwhile. */
  showing: Unlock[] | null
  add: (unlock: Unlock) => void
  show: (userId: string) => void
  markOpened: (gameId: string) => void
  close: () => void
}

export const useUnlockStore = create<UnlockState>()(
  persist(
    (set) => ({
      waiting: [],
      opened: [],
      showing: null,
      add: (unlock) => set((state) => state.opened.includes(unlock.gameId) || state.waiting.some(({ gameId }) => gameId === unlock.gameId)
        ? state
        : { waiting: [...state.waiting, unlock].slice(-50) }),
      show: (userId) => set((state) => {
        const mine = state.waiting.filter((unlock) => unlock.userId === userId)
        return mine.length > 0 ? { showing: mine } : state
      }),
      markOpened: (gameId) => set((state) => ({
        waiting: state.waiting.filter((unlock) => unlock.gameId !== gameId),
        opened: [...state.opened.filter((id) => id !== gameId), gameId].slice(-100),
      })),
      close: () => set({ showing: null }),
    }),
    { name: 'matratzen-quartett-unlocks', partialize: ({ waiting, opened }) => ({ waiting, opened }) },
  ),
)
