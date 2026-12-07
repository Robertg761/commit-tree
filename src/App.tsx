import { Suspense, useEffect } from 'react'
import { Canvas } from '@react-three/fiber'
import { Room } from './scene/Room'
import { useGame } from './store'
import { loadYear } from './data'
import { Intro } from './ui/Intro'
import { Rhythm } from './ui/Rhythm'
import { Desk } from './ui/Desk'
import { ShiftGame } from './ui/ShiftGame'
import { Reveal } from './ui/Reveal'

export default function App() {
  const phase = useGame((s) => s.phase)
  const error = useGame((s) => s.error)
  const setData = useGame((s) => s.setData)
  const setError = useGame((s) => s.setError)
  useEffect(() => { loadYear().then(setData).catch((e) => setError(String(e.message ?? e))) }, [setData, setError])
  return (
    <>
      <Canvas shadows camera={{ fov: 50, position: [0, 1.6, 2.6], near: 0.05, far: 50 }} dpr={[1, 2]}>
        <Suspense fallback={null}><Room /></Suspense>
      </Canvas>
      <div className="overlay">
        {error && <div className="panel center"><h2>Couldn't load the year</h2><p>{error}</p></div>}
        {!error && phase === 'loading' && <div className="panel center"><p>Unlocking the office…</p></div>}
        {phase === 'intro' && <Intro />}
        {phase === 'rhythm' && <Rhythm />}
        {phase === 'desk' && <Desk />}
        {phase === 'shift' && <ShiftGame />}
        {phase === 'reveal' && <Reveal />}
      </div>
    </>
  )
}
