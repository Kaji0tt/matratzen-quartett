import { TARGET_TRICKS, type TargetTricks } from '@/lib/game-config'

/** Lobby: how many tricks win the game. Everyone sees the choice, only the host changes it. */
export function TargetPicker({ value, editable, busy, onChange }: {
  value: TargetTricks
  editable: boolean
  busy: boolean
  onChange: (target: TargetTricks) => void
}) {
  return (
    <section className="play-section" aria-labelledby="lobby-target">
      <div className="play-section__head">
        <h2 id="lobby-target">Ziel: {value} Stiche</h2>
        <span>{editable ? 'Wer sie zuerst hat, gewinnt' : 'Wählt die Gastgeber:in'}</span>
      </div>
      {editable && (
        <div className="play-target" role="group" aria-label="Stiche zum Sieg">
          {TARGET_TRICKS.map((target) => (
            <button key={target} type="button" aria-pressed={target === value} aria-label={`${target} Stiche`} disabled={busy} onClick={() => { if (target !== value) onChange(target) }}>
              {target}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
