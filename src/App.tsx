import { useEffect } from 'react'
import { useGame } from './store'
import { parseRepo } from './repo/github'
import { Home } from './ui/Home'
import { Grow } from './ui/Grow'
import { Reveal } from './ui/Reveal'
import { Backdrop } from './ui/Backdrop'

export default function App() {
  const phase = useGame((s) => s.phase)
  const attempt = useGame((s) => s.attempt)
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const repo = q.get('repo') && parseRepo(q.get('repo')!)
    if (repo) useGame.getState().loadRepo(repo, true)
    else if (q.get('play') === 'robert') useGame.getState().loadRobert(true)
    // the browser's Back: from the card to the tree, from the tree to the home page
    const onPop = () => {
      const g = useGame.getState()
      if (g.phase === 'reveal') g.backToTree()
      else if (g.phase === 'play' || g.phase === 'loading') g.goHome()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  return (
    <div className={`app ${phase}`}>
      {phase === 'play' ? <Grow key={attempt} /> : (
        <>
          <Backdrop t={phase === 'reveal' ? 358 : 24} seed={phase !== 'reveal'} busy={phase === 'loading'} />
          <div className={`overlay ph-${phase === 'loading' ? 'home' : phase}`}>
            {/* (loading happens on the start screen itself, so an error lands under the box without the page starting over) */}
            {(phase === 'home' || phase === 'loading') && <Home />}
            {phase === 'reveal' && <Reveal />}
          </div>
        </>
      )}
    </div>
  )
}
