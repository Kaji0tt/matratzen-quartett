import { Gift } from 'lucide-react'
import { Link } from 'react-router-dom'

/** Tells guests that their cards live in this browser only, and how to keep them for good. */
export function KeepCards({ title, text, later, onLater, onLeave }: {
  title: string
  text: string
  later?: string
  onLater?: () => void
  onLeave?: () => void
}) {
  return (
    <section className="play-keep" aria-label={title}>
      <div className="play-keep__row">
        <span className="play-keep__icon" aria-hidden="true"><Gift /></span>
        <div>
          <h2>{title}</h2>
          <p>{text}</p>
        </div>
      </div>
      <div className="play-keep__actions">
        <Link to="/auth/register" className="play-keep__primary" onClick={onLeave}>Konto erstellen</Link>
        {later && <button type="button" className="play-keep__later" onClick={onLater}>{later}</button>}
      </div>
    </section>
  )
}
