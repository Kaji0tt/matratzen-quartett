import type { CardStatModifiers, CollectibleCondition } from '../lib/card-condition.ts'

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary'

export interface Card {
  id: string
  name: string
  description: string
  rarity: Rarity
  image_url: string
  location: string
  city: string
  country: string
  collectible_condition?: CollectibleCondition | null
  stat_modifiers?: CardStatModifiers
  /** Points gained or lost in the running game of a match, by the augment they come from. */
  game_bonuses?: Partial<Record<'fresh' | 'memory' | 'bugs', CardStats>>
  copy_kind?: 'creator' | 'editor'
  stats: CardStats
  notes?: string
  photographer_id: string
  photographer_username: string
  created_at: string
  is_approved: boolean
  report_count: number
  edition_number?: number
  total_editions?: number
  attributes: CardAttribute[]
}

export interface CardStats {
  witterung: number
  flecken: number
  ambiente: number
  komfort: number
  charakter: number
}

export interface CardAttribute {
  key: string
  value: string
}

export interface UserCard {
  id: string
  user_id: string
  card_id: string
  card: Card
  collectible_condition?: CollectibleCondition | null
  stat_modifiers?: CardStatModifiers
  acquired_at: string
  acquisition_type: 'booster' | 'trade' | 'gift' | 'achievement'
  is_for_trade: boolean
  trade_price?: number
  is_favorite: boolean
}

export interface User {
  id: string
  username: string
  avatar_url?: string
  bio?: string
  level: number
  xp: number
  xp_to_next_level: number
  elo_rating: number
  cards_collected: number
  cards_contributed: number
  achievements_unlocked: number
  created_at: string
  is_admin: boolean
  is_moderator: boolean
  is_banned: boolean
  ban_reason?: string
}

export interface Achievement {
  id: string
  key: string
  name: string
  description: string
  icon: string
  category: AchievementCategory
  requirement: number
  xp_reward: number
  coin_reward: number
  rarity: Rarity
}

export type AchievementCategory =
  | 'collection'
  | 'social'
  | 'trading'
  | 'battles'
  | 'exploration'
  | 'contribution'

export interface UserAchievement {
  achievement: Achievement
  unlocked_at: string
  progress: number
}

export interface Notification {
  id: string
  user_id: string
  type: NotificationType
  title: string
  message: string
  data?: Record<string, unknown>
  is_read: boolean
  created_at: string
}

export type NotificationType =
  | 'trade_offer'
  | 'trade_accepted'
  | 'trade_declined'
  | 'achievement_unlocked'
  | 'level_up'
  | 'card_approved'
  | 'card_rejected'
  | 'battle_challenge'
  | 'battle_result'
  | 'system'

export interface ModerationReport {
  id: string
  reporter_id: string
  reported_card_id?: string
  reported_user_id?: string
  reason: ReportReason
  description: string
  status: 'pending' | 'resolved' | 'dismissed'
  resolved_by?: string
  resolved_at?: string
  created_at: string
}

export type ReportReason =
  | 'inappropriate_content'
  | 'spam'
  | 'fake_card'
  | 'duplicate'
  | 'copyright'
  | 'other'

export interface Battle {
  id: string
  player1_id: string
  player2_id: string
  player1_username: string
  player2_username: string
  player1_deck: string[]
  player2_deck: string[]
  winner_id?: string
  status: 'pending' | 'active' | 'finished'
  elo_change_winner: number
  elo_change_loser: number
  created_at: string
  finished_at?: string
  rounds: BattleRound[]
}

export interface BattleRound {
  round_number: number
  player1_card_id: string
  player2_card_id: string
  chosen_stat: keyof CardStats
  winner_id: string
}
