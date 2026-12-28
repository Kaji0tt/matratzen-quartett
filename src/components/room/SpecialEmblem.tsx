import type { ReactNode } from 'react'
import type { SpecialId } from '@/lib/specials'

const INK = '#130a2e'

/** Hand-drawn emblems of the Special Actions: neon stickers with a mattress in each of them. */
const ART: Record<SpecialId, ReactNode> = {
  // A shield, quilted like a mattress.
  shield: (
    <>
      <path d="M32 4C40 9 49 11 57 11c1 23-5 39-25 49C12 50 6 34 7 11c8 0 17-2 25-7z" fill="#22d3ee" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M32 11c6 4 13 6 19 6 0 17-5 29-19 36z" fill="#0e7fa8" />
      <path d="M32 11c-6 4-13 6-19 6 0 17 5 29 19 36z" fill="#a5f3fc" />
      <path d="M14 27 27 15M15 38 41 14M20 46 50 18M27 52l23-22M50 27 38 15M49 38 23 14M44 46 14 18M37 52 14 30" stroke={INK} strokeOpacity=".38" strokeWidth="1.8" />
      <g fill="#fff" stroke={INK} strokeWidth="1.6"><circle cx="32" cy="22.500" r="2.800" /><circle cx="22" cy="31" r="2.800" /><circle cx="42" cy="31" r="2.800" /><circle cx="32" cy="40" r="2.800" /></g>
      <path d="M12 16c5-.3 9-1.400 13-3.300" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" fill="none" />
    </>
  ),
  // A mattress standing on its edge, whirled around by two arrows.
  flip: (
    <>
      <g strokeLinejoin="round" stroke={INK} strokeWidth="3">
        <path d="M8 30C9 15 21 5 35 6l-1-5 15 9-13 10-1-6c-9 0-17 6-19 16z" fill="#f0abfc" />
        <path d="M56 34c-1 15-13 25-27 24l1 5-15-9 13-10 1 6c9 0 17-6 19-16z" fill="#a855f7" />
      </g>
      <g transform="rotate(-24 32 32)">
        <rect x="14" y="24" width="36" height="17" rx="5" fill="#6b21a8" stroke={INK} strokeWidth="3.500" />
        <rect x="14" y="22" width="36" height="11" rx="5" fill="#fdf4ff" stroke={INK} strokeWidth="3" />
        <path d="M23 23v9M32 23v9M41 23v9" stroke="#d8b4fe" strokeWidth="2" />
        <path d="M19 37h26" stroke="#e9d5ff" strokeWidth="2" strokeDasharray="3 3" />
      </g>
    </>
  ),
  // A heap of bulky waste: mattress, lamp and a sprung coil, with a plus sprayed on top.
  junk: (
    <>
      <path d="M3 57c4-9 9-10 13-16 5-8 11-6 17-10 7 1 13 3 17 11 4 5 8 7 11 15z" fill="#4d7c0f" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <g transform="rotate(-31 27 30)"><rect x="8" y="22" width="37" height="16" rx="5" fill="#f7fee7" stroke={INK} strokeWidth="3.500" /><path d="M17 23v14M26 23v14M35 23v14" stroke="#a3e635" strokeWidth="2.200" /></g>
      <path d="M42 41l9-16" stroke={INK} strokeWidth="6" /><path d="M42 41l9-16" stroke="#fbbf24" strokeWidth="2.600" />
      <path d="M44 21l7-9 11 7-4 10z" fill="#fbbf24" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M12 52c-2-5 6-6 5-1s6 4 5-1 6-4 5 1 6 3 5-1" fill="none" stroke={INK} strokeWidth="5.500" /><path d="M12 52c-2-5 6-6 5-1s6 4 5-1 6-4 5 1 6 3 5-1" fill="none" stroke="#d9f99d" strokeWidth="2.400" />
      <path d="M16 3h7v6h6v7h-6v6h-7v-6h-6V9h6z" fill="#a3e635" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    </>
  ),
  // Two mattress cards thrown into the flames.
  allin: (
    <>
      <path d="M32 2c3 9 12 9 12 18 3-1 4-4 4-7 8 8 12 17 10 27-2 13-13 21-26 21S7 53 6 40c-1-9 4-15 9-21 0 4 1 7 4 8 0-10 10-14 13-25z" fill="#f97316" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M32 15c2 7 9 9 9 17 5 3 9 7 8 13-1 7-8 11-17 11s-16-4-17-11c-1-6 3-9 7-13 0-7 7-9 10-17z" fill="#fde047" />
      <g stroke={INK} strokeWidth="3">
        <rect x="16" y="26" width="19" height="27" rx="3.500" fill="#fff7ed" transform="rotate(-13 25 40)" />
        <rect x="29" y="26" width="19" height="27" rx="3.500" fill="#fff" transform="rotate(12 38 40)" />
      </g>
      <g transform="rotate(12 38 40)"><rect x="32.500" y="34" width="12" height="7" rx="2" fill="#f97316" stroke={INK} strokeWidth="1.800" /><path d="M36.500 34v7M40.500 34v7" stroke={INK} strokeWidth="1.200" /><path d="M33 46h11M33 30h5" stroke="#fb923c" strokeWidth="2" /></g>
    </>
  ),
  // A mattress coil fired straight through the bullseye.
  shot: (
    <>
      <circle cx="29" cy="35" r="25" fill="#e11d48" stroke={INK} strokeWidth="4" />
      <circle cx="29" cy="35" r="17.500" fill="#fff1f2" /><circle cx="29" cy="35" r="11" fill="#fb7185" /><circle cx="29" cy="35" r="4.500" fill="#fff" stroke={INK} strokeWidth="1.500" />
      <path d="M29 35l6-7-3-5 9 2-1-9 9 3-1-9 6 1" fill="none" stroke={INK} strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M29 35l6-7-3-5 9 2-1-9 9 3-1-9 6 1" fill="none" stroke="#fde68a" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M51 14l1-11 4 5 6-3-3 6 4 4z" fill="#fde047" stroke={INK} strokeWidth="2.600" strokeLinejoin="round" />
      <path d="M3 14l6 4M14 3l3 7M4 60l5-4M58 48l-5-3" stroke="#fda4af" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
}

export function SpecialEmblem({ special }: { special: SpecialId }) {
  return <svg className={`special-emblem special-emblem--${special}`} viewBox="0 0 64 64" aria-hidden="true">{ART[special]}</svg>
}
