import { BEST_OF_OPTIONS, ROUND_LIMIT_OPTIONS, TARGET_TRICKS_OPTIONS, winsNeeded, type MatchRules } from '@/lib/game-config'

function Options({ label, options, value, disabled, onChange }: {
  label: string
  options: readonly number[]
  value: number
  disabled: boolean
  onChange: (value: number) => void
}) {
  return (
    <div className="play-options" role="group" aria-label={label}>
      <span>{label}</span>
      {options.map((option) => (
        <button key={option} type="button" aria-pressed={option === value} disabled={disabled} onClick={() => { if (option !== value) onChange(option) }}>{option}</button>
      ))}
    </div>
  )
}

/** Lobby: length of the match and of a game. Everyone sees the choice, only the host changes it. */
export function RulesPicker({ rules, editable, busy, onChange }: {
  rules: MatchRules
  editable: boolean
  busy: boolean
  onChange: (rules: MatchRules) => void
}) {
  const { bestOf, targetTricks, roundLimit } = rules
  return (
    <section className="play-section" aria-labelledby="lobby-format">
      <div className="play-section__head">
        <h2 id="lobby-format">Best of {bestOf}</h2>
        <span>{winsNeeded(bestOf)} Siege, je {targetTricks} Stiche</span>
      </div>
      {editable && (
        <>
          <Options label="Spiele" options={BEST_OF_OPTIONS} value={bestOf} disabled={busy} onChange={(value) => onChange({ ...rules, bestOf: value })} />
          <Options label="Stiche je Spiel" options={TARGET_TRICKS_OPTIONS} value={targetTricks} disabled={busy} onChange={(value) => onChange({ ...rules, targetTricks: value })} />
          <Options label="Runden je Spiel" options={ROUND_LIMIT_OPTIONS} value={roundLimit} disabled={busy} onChange={(value) => onChange({ ...rules, roundLimit: value })} />
        </>
      )}
      <p className="play-format">Nach {roundLimit} Runden gewinnen die meisten Stiche. Zwischen den Spielen wählst du ein Augment.</p>
    </section>
  )
}
