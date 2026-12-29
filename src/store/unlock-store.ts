import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Card } from '@/types'

/** Owner of the cards that are opened without an account. */
export const GUEST = 'guest'

/** A card from a finished game or an exchange. It already belongs to the player; opening it is only the show. */
export interface Unlock {
  /** Source and position, as a win brings several cards. */
  id: string
  /** Id of the game, or of the exchange. */
  gameId: string
  /** Account id or GUEST. */
  userId: string
  card: Card
}

interface UnlockState {
  waiting: Unlock[]
  /** Ids of opened cards, so asking the server again does not wrap it up a second time. */
  opened: string[]
  /** The cards being opened right now. Survives a rematch that somebody else starts meanwhile. */
  showing: Unlock[] | null
  add: (gameId: string, userId: string, cards: Card[]) => void
  /** With gameId only the cards from there. */
  show: (userId: string, gameId?: string) => void
  markOpened: (id: string) => void
  close: () => void
}

const unlockId = (gameId: string, index: number) => `${gameId}:${index}`

export const useUnlockStore = create<UnlockState>()(
  persist(
    (set) => ({
      waiting: [],
      opened: [],
      showing: null,
      add: (gameId, userId, cards) => set((state) => {
        const fresh = cards.map((card, index) => ({ id: unlockId(gameId, index), gameId, userId, card }))
          .filter(({ id }) => !state.opened.includes(id) && !state.waiting.some((unlock) => unlock.id === id))
        // Cards that were still face down for a guest move to the account with their game.
        const waiting = state.waiting.map((unlock) => unlock.gameId === gameId ? { ...unlock, userId } : unlock)
        return { waiting: [...waiting, ...fresh].slice(-100) }
      }),
      show: (userId, gameId) => set((state) => {
        const mine = state.waiting.filter((unlock) => unlock.userId === userId && (!gameId || unlock.gameId === gameId))
        return mine.length > 0 ? { showing: mine } : state
      }),
      markOpened: (id) => set((state) => ({
        waiting: state.waiting.filter((unlock) => unlock.id !== id),
        opened: [...state.opened.filter((entry) => entry !== id), id].slice(-300),
      })),
      close: () => set({ showing: null }),
    }),
    {
      name: 'matratzen-quartett-unlocks',
      version: 1,
      partialize: ({ waiting, opened }) => ({ waiting, opened }),
      // Version 0 knew one card per game and used the game as its id.
      migrate: (stored) => {
        const { waiting = [], opened = [] } = (stored ?? {}) as { waiting?: Unlock[]; opened?: string[] }
        return {
          waiting: waiting.map((unlock) => ({ ...unlock, id: unlockId(unlock.gameId, 0) })),
          opened: opened.map((gameId) => unlockId(gameId, 0)),
        }
      },
    },
  ),
)
