import { useEffect } from 'react'
import { useGame } from './store'
import { parseRepo } from './repo/github'
import { Home } from './ui/Home'
import { Grow } from './ui/Grow'
import { Reveal } from './ui/Reveal'
import { Backdrop } from './ui/Backdrop'

export default function App() {
  const phase = useGame((s) => s.phase)
  const step = useGame((s) => s.step)
  const attempt = useGame((s) => s.attempt)
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const repo = q.get('repo') && parseRepo(q.get('repo')!)
    if (repo) useGame.getState().loadRepo(repo)
    else if (q.get('play') === 'robert') useGame.getState().loadRobert()
  }, [])
  return (
    <div className={`app ${phase}`}>
      {phase === 'play' ? <Grow key={attempt} /> : (
        <>
          <Backdrop t={phase === 'reveal' ? 358 : 24} seed={phase !== 'reveal'} busy={phase === 'loading'} />
          <div className={`overlay ph-${phase}`}>
            {phase === 'home' && <Home />}
            {phase === 'loading' && <div className="loadbox glass" role="status"><span className="spinner" aria-hidden /><p>{step}…</p></div>}
            {phase === 'reveal' && <Reveal />}
          </div>
        </>
      )}
    </div>
  )
}
