/**
 * Coins for multiplayer games against people; the bot pays nothing. Relative imports only, so the browser
 * and the `game` edge function (Deno) pay the same amounts.
 */
export type MatchResult = 'win' | 'loss' | 'draw'

export const MATCH_REWARDS: Record<MatchResult, number> = { win: 100, draw: 75, loss: 50 }

/** What a player got out of a finished game; several winners share a draw. */
export function matchResult(winners: readonly string[], playerId: string): MatchResult {
  if (!winners.includes(playerId)) return 'loss'
  return winners.length > 1 ? 'draw' : 'win'
}

export function formatCurrency(amount: number): string {
  return `${amount.toLocaleString('de-DE')} ${Math.abs(amount) === 1 ? 'Münze' : 'Münzen'}`
}
