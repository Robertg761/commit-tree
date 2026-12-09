import { useEffect, useState } from 'react'
import { isMuted, onMute, setMuted, sfx } from '../sfx'

export function SoundToggle() {
  const [m, setM] = useState(isMuted())
  useEffect(() => onMute(setM), [])
  return (
    <button className="glass pill" aria-pressed={!m} aria-label={m ? 'Turn sound on' : 'Turn sound off'} onClick={() => { setMuted(!m); if (m) { sfx.unlock(); sfx.ambience() } }}>
      {m ? '🔇' : '🔊'}<span className="label">{m ? ' Sound off' : ' Sound on'}</span>
    </button>
  )
}
