import type { ItemKind } from '../data'

/** Chunky toy icons. Each kind reads by shape and colour alone. */
export function Icon({ kind, boss = false }: { kind: ItemKind; boss?: boolean }) {
  if (kind === 'fix') return (
    <svg viewBox="0 0 64 64" aria-hidden>
      <g stroke="#3b1020" strokeWidth="4" strokeLinecap="round">
        <path d="M14 22 L4 14 M12 34 L2 34 M14 46 L4 54 M50 22 L60 14 M52 34 L62 34 M50 46 L60 54" />
        <path d="M24 12 L18 4 M40 12 L46 4" />
      </g>
      <ellipse cx="32" cy="36" rx="19" ry="22" fill={boss ? '#b3123c' : '#ff4f6d'} stroke="#3b1020" strokeWidth="4" />
      <path d="M32 16 V58" stroke="#3b1020" strokeWidth="3" />
      <circle cx="23" cy="34" r="4" fill="#3b1020" /><circle cx="41" cy="40" r="4" fill="#3b1020" /><circle cx="25" cy="48" r="3" fill="#3b1020" />
      <circle cx="25" cy="20" r="6" fill="#fff" stroke="#3b1020" strokeWidth="3" /><circle cx="39" cy="20" r="6" fill="#fff" stroke="#3b1020" strokeWidth="3" />
      <circle cx="26" cy="21" r="2.5" fill="#3b1020" /><circle cx="38" cy="21" r="2.5" fill="#3b1020" />
    </svg>
  )
  if (kind === 'feature') return (
    <svg viewBox="0 0 64 64" aria-hidden>
      <path d="M32 4 C17 4 8 15 8 27 c0 9 5 14 9 19 c2 3 3 5 3 8 h24 c0-3 1-5 3-8 c4-5 9-10 9-19 C56 15 47 4 32 4z" fill="#ffd84a" stroke="#4a3500" strokeWidth="4" strokeLinejoin="round" />
      <path d="M24 30 l8 8 l8-8" fill="none" stroke="#4a3500" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M32 38 V52" stroke="#4a3500" strokeWidth="3.5" />
      <rect x="21" y="52" width="22" height="9" rx="3" fill="#9aa3b5" stroke="#4a3500" strokeWidth="3.5" />
      <path d="M16 14 q5-6 12-6" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".8" />
    </svg>
  )
  if (kind === 'chore') return (
    <svg viewBox="0 0 64 64" aria-hidden>
      <path d="M12 26 L22 8 L40 6 L54 18 L58 38 L46 56 L24 58 L8 44 Z" fill="#e9e3d6" stroke="#4b4538" strokeWidth="4" strokeLinejoin="round" />
      <path d="M22 8 L30 26 L12 26 M30 26 L54 18 M30 26 L40 44 L58 38 M40 44 L24 58 M40 44 L8 44" fill="none" stroke="#4b4538" strokeWidth="2.5" strokeLinejoin="round" opacity=".7" />
    </svg>
  )
  return (
    <svg viewBox="0 0 64 64" aria-hidden>
      <path d="M12 4 H42 L54 16 V60 H12 Z" fill="#f7fbff" stroke="#22324d" strokeWidth="4" strokeLinejoin="round" />
      <path d="M42 4 V16 H54" fill="#cfe0f5" stroke="#22324d" strokeWidth="4" strokeLinejoin="round" />
      <path d="M27 28 l-7 7 l7 7 M39 28 l7 7 l-7 7" fill="none" stroke="#3d7df2" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 51 H46" stroke="#9db4d6" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}

export function Mug({ level }: { level: number }) {
  const h = 30 * Math.max(0, Math.min(1, level))
  return (
    <svg viewBox="0 0 72 64" aria-hidden>
      <path d="M52 22 h8 a8 8 0 0 1 0 22 h-8" fill="none" stroke="#3a2a20" strokeWidth="5" />
      <path d="M10 12 H54 V48 a10 10 0 0 1 -10 10 H20 a10 10 0 0 1 -10 -10 Z" fill="#fffaf0" stroke="#3a2a20" strokeWidth="4" strokeLinejoin="round" />
      <rect x="15" y={52 - h - 2} width="34" height={h} rx="3" fill="#6b3e22" />
      {level > 0.25 && <path d="M24 8 q-4-5 0-9 M34 8 q-4-5 0-9 M44 8 q-4-5 0-9" transform="translate(0 4)" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />}
    </svg>
  )
}

export function Robot({ busy }: { busy: boolean }) {
  return (
    <svg viewBox="0 0 72 80" aria-hidden>
      <path d="M36 4 V14" stroke="#3a2418" strokeWidth="4" /><circle cx="36" cy="5" r="5" fill={busy ? '#fff27a' : '#ffb089'} stroke="#3a2418" strokeWidth="3" />
      <rect x="10" y="14" width="52" height="38" rx="12" fill="#e8825c" stroke="#3a2418" strokeWidth="4" />
      <circle cx="26" cy="32" r="7" fill="#fff" stroke="#3a2418" strokeWidth="3" /><circle cx="46" cy="32" r="7" fill="#fff" stroke="#3a2418" strokeWidth="3" />
      <circle cx={busy ? 28 : 26} cy="33" r="3" fill="#3a2418" /><circle cx={busy ? 48 : 46} cy="33" r="3" fill="#3a2418" />
      <path d="M28 44 q8 5 16 0" fill="none" stroke="#3a2418" strokeWidth="3" strokeLinecap="round" />
      <rect x="18" y="56" width="36" height="20" rx="8" fill="#c96a48" stroke="#3a2418" strokeWidth="4" />
    </svg>
  )
}
