import { useEffect, useState } from 'react'
import { isMuted, onMute, setMuted, sfx } from '../sfx'

export function SoundToggle() {
  const [m, setM] = useState(isMuted())
  useEffect(() => onMute(setM), [])
  return (
    <button className="glass pill" aria-pressed={!m} aria-label={m ? 'Turn sound on' : 'Turn sound off'} onClick={() => { setMuted(!m); if (m) { sfx.unlock(); sfx.ambience() } }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" strokeWidth="1.4" />
        {m ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <><path d="M15.5 9a4.2 4.2 0 0 1 0 6" /><path d="M18.2 6.4a8 8 0 0 1 0 11.2" /></>}
      </svg>
      <span className="label">{m ? 'Sound off' : 'Sound on'}</span>
    </button>
  )
}
