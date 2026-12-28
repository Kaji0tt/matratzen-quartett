import type { ReactNode } from 'react'
import type { AugmentId } from '@/lib/augments'

const INK = '#130a2e'
const outline = { stroke: INK, strokeWidth: 3.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

/** A mattress seen from the side; the base of most emblems. */
function Mattress({ y = 34, cover = '#fdf4ff', side = '#a855f7' }: { y?: number; cover?: string; side?: string }) {
  return (
    <>
      <rect x="6" y={y} width="52" height="18" rx="6" fill={side} {...outline} />
      <rect x="6" y={y - 3} width="52" height="12" rx="6" fill={cover} {...outline} />
    </>
  )
}

/** Hand-drawn emblems of the augments, in the sticker style of the Special Actions. */
const ART: Record<AugmentId, ReactNode> = {
  // Fresh patterned cover with sparkles.
  fresh: (
    <>
      <Mattress y={36} cover="#f9a8d4" side="#db2777" />
      <g fill="#fff"><circle cx="17" cy="39" r="2.400" /><circle cx="27" cy="39" r="2.400" /><circle cx="37" cy="39" r="2.400" /><circle cx="47" cy="39" r="2.400" /></g>
      <path d="M24 4l3.500 8.500L36 16l-8.500 3.500L24 28l-3.500-8.500L12 16l8.500-3.500z" fill="#fde047" {...outline} strokeWidth="3" />
      <path d="M46 12l2.200 5.800L54 20l-5.800 2.200L46 28l-2.200-5.800L38 20l5.800-2.200z" fill="#fff" {...outline} strokeWidth="2.500" />
    </>
  ),
  // A pennant stuck into the regular's spot.
  favorite: (
    <>
      <Mattress y={42} cover="#fef3c7" side="#d97706" />
      <path d="M30 42V6" {...outline} strokeWidth="7" /><path d="M30 41V7" stroke="#e2e8f0" strokeWidth="2.600" strokeLinecap="round" />
      <path d="M32 6l24 9-24 10z" fill="#fbbf24" {...outline} />
      <path d="M39 11.500v8M35.500 15.500h7" stroke={INK} strokeWidth="2.800" strokeLinecap="round" />
    </>
  ),
  // The last sheet hangs on the line like a white flag, but it clenches a fist.
  lastsheet: (
    <>
      <path d="M2 12q30 7 60 0" fill="none" stroke={INK} strokeWidth="4" />
      <path d="M12 13q20 4 40 0v38l-7-5-6 7-7-6-7 6-6-7-7 5z" fill="#e0f2fe" {...outline} />
      <path d="M22 28h14c5 0 6 3 6 6 0 5-4 8-10 8-7 0-10-4-10-8z" fill="#38bdf8" {...outline} strokeWidth="2.800" />
      <path d="M27 28v6M32 28v6M37 28.500v5" stroke={INK} strokeWidth="2.200" />
      <rect x="15" y="7" width="6" height="12" rx="2" fill="#fb923c" {...outline} strokeWidth="2.500" /><rect x="43" y="7" width="6" height="12" rx="2" fill="#fb923c" {...outline} strokeWidth="2.500" />
    </>
  ),
  // An eye whose rays show the springs inside.
  xray: (
    <>
      <path d="M3 24Q32-6 61 24 32 50 3 24z" fill="#ecfeff" {...outline} />
      <circle cx="32" cy="22" r="11" fill="#22d3ee" {...outline} strokeWidth="3" /><circle cx="32" cy="22" r="4.500" fill={INK} /><circle cx="35.500" cy="18.500" r="2.200" fill="#fff" />
      <path d="M12 46h40v14H12z" fill="#0e4a66" {...outline} />
      <path d="M17 57c-2-3 4-9 5-4s-4 5 1 4 3-9 5-4-4 5 1 4 3-9 5-4-4 5 1 4 3-9 5-4-4 5 1 4 3-9 5-4" fill="none" stroke="#67e8f9" strokeWidth="2.300" strokeLinecap="round" />
    </>
  ),
  // A mattress floating off on a feather.
  lightweight: (
    <>
      <g transform="rotate(-12 32 24)"><Mattress y={19} cover="#f5f3ff" side="#8b5cf6" /></g>
      <path d="M10 58C16 42 32 37 52 41 46 54 30 60 18 55z" fill="#c4b5fd" {...outline} />
      <path d="M8 61C18 52 30 48 45 45M24 52l-1-7M33 48.500l-1-6M27 51l5 5" fill="none" stroke={INK} strokeWidth="2.400" strokeLinecap="round" />
    </>
  ),
  // A bulky-waste container with a delivery arrow going round.
  junkplus: (
    <>
      <path d="M8 30h48l-6 28H14z" fill="#65a30d" {...outline} />
      <path d="M22 37l2 14M32 37v14M42 37l-2 14" stroke={INK} strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" />
      <g transform="rotate(-18 28 20)"><rect x="11" y="13" width="34" height="13" rx="5" fill="#f7fee7" {...outline} strokeWidth="3" /><path d="M20 14v11M28 14v11M36 14v11" stroke="#a3e635" strokeWidth="2" /></g>
      <rect x="4" y="26" width="56" height="8" rx="3" fill="#a3e635" {...outline} />
      <path d="M46 2h7v6h6v7h-6v6h-7v-6h-6V8h6z" fill="#fde047" {...outline} strokeWidth="2.800" />
    </>
  ),
  // A handprint that stays in the foam.
  memory: (
    <>
      <path d="M6 22q0-6 6-6h40q6 0 6 6v28q0 7-7 7H13q-7 0-7-7z" fill="#fdba74" {...outline} />
      <path d="M6 47h52" stroke={INK} strokeWidth="2.500" strokeOpacity=".5" />
      <path d="M24 42c-4-4-8-8-6-10s5 1 6 3l-1-13c0-3 4-3 4 0l1 8 0-11c0-3 4-3 4 0l1 11 2-10c1-3 5-2 4 1l-1 10 3-6c1-3 5-1 4 2-2 6-3 15-9 17-4 1-9 1-12-2z" fill="#c2570c" {...outline} strokeWidth="2.500" />
      <path d="M12 8q3-5 6 0t6 0M40 8q3-5 6 0t6 0" fill="none" stroke="#fed7aa" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  // A price tag with a target on it.
  blackfriday: (
    <>
      <path d="M6 28L30 5h24q5 0 5 5v24L35 58q-4 4-8 0L6 37q-4-5 0-9z" fill="#27213f" {...outline} />
      <path d="M11 32L32 11h20v20L31 52z" fill="none" stroke="#fb7185" strokeWidth="2.200" strokeDasharray="4 3" />
      <circle cx="48" cy="16" r="4.500" fill="#fff" {...outline} strokeWidth="2.500" />
      <path d="M22 33h17" stroke="#fde047" strokeWidth="6" strokeLinecap="round" /><path d="M48 12c4-6 9-7 13-4" fill="none" stroke="#fda4af" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  // A grinning bug on the edge of the bed.
  bugs: (
    <>
      <path d="M14 26L5 20M12 35H3M15 43l-8 7M50 26l9-6M52 35h9M49 43l8 7M25 14l-5-9M39 14l5-9" fill="none" stroke={INK} strokeWidth="4.500" strokeLinecap="round" />
      <ellipse cx="32" cy="36" rx="20" ry="22" fill="#dc2626" {...outline} />
      <path d="M13 32q19 9 38 0M14 43q18 9 36 0" fill="none" stroke={INK} strokeOpacity=".45" strokeWidth="2.800" />
      <circle cx="24" cy="23" r="5.500" fill="#fff" {...outline} strokeWidth="2.500" /><circle cx="40" cy="23" r="5.500" fill="#fff" {...outline} strokeWidth="2.500" />
      <circle cx="25.500" cy="24" r="2" fill={INK} /><circle cx="38.500" cy="24" r="2" fill={INK} />
      <path d="M26 31h12l-2.500 5-3.500-4-3.500 4z" fill="#fff" {...outline} strokeWidth="1.800" />
    </>
  ),
  // Someone turning over in bed.
  sidesleeper: (
    <>
      <Mattress y={43} cover="#dbeafe" side="#2563eb" />
      <path d="M22 41c2-13 14-16 24-12 7 3 10 7 10 12z" fill="#60a5fa" {...outline} />
      <rect x="5" y="32" width="19" height="10" rx="5" fill="#fff" {...outline} strokeWidth="3" /><circle cx="18" cy="29" r="8" fill="#fcd9b6" {...outline} strokeWidth="3" />
      <path d="M13.500 30q2 2 4 0" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <path d="M22 13C31 3 45 4 51 13l5-4-1 15-14-4 5-4c-4-6-12-7-19 0z" fill="#fde047" {...outline} strokeWidth="2.800" />
    </>
  ),
  // A hand pulling the blanket away.
  blanket: (
    <>
      <Mattress y={43} cover="#f5f3ff" side="#64748b" />
      <path d="M8 42c4-9 14-6 20-13s8-9 16-10l7 11c-8 3-7 14-17 14z" fill="#14b8a6" {...outline} />
      <path d="M17 39c7-2 12-4 16-10M27 41c7-2 9-6 14-11" fill="none" stroke="#99f6e4" strokeWidth="2.500" strokeLinecap="round" />
      <path d="M40 17c1-6 6-10 11-9l11-5v18l-9 4c-3 4-8 5-10 2z" fill="#fcd9b6" {...outline} />
      <path d="M44 18l6-3M45 22l6-3" stroke={INK} strokeWidth="2.200" strokeLinecap="round" />
    </>
  ),
}

export function AugmentEmblem({ augment }: { augment: AugmentId }) {
  return <svg className="augment-emblem" viewBox="0 0 64 64" aria-hidden="true">{ART[augment]}</svg>
}
