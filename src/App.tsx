import { Suspense, useEffect } from 'react'
import { Canvas } from '@react-three/fiber'
import { Room } from './scene/Room'
import { useGame } from './store'
import { parseRepo } from './repo/github'
import { Home } from './ui/Home'
import { Intro } from './ui/Intro'
import { Story } from './ui/Story'
import { Reveal } from './ui/Reveal'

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
    <>
      <Canvas camera={{ fov: 50, position: [0, 1.6, 2.6], near: 0.05, far: 50 }} dpr={[1, 2]}>
        <Suspense fallback={null}><Room /></Suspense>
      </Canvas>
      <div className="overlay">
        {phase === 'home' && <Home />}
        {phase === 'loading' && <div className="panel center"><p className="loading">{step}…</p></div>}
        {phase === 'intro' && <Intro />}
        {phase === 'play' && <Story key={attempt} />}
        {phase === 'reveal' && <Reveal />}
      </div>
    </>
  )
}
