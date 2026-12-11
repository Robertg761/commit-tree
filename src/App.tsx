import { useEffect, useState } from 'react'
import { useGame } from './store'
import { parseRepo } from './repo/github'
import { skyOf } from './highlights'
import { Home } from './ui/Home'
import { Grow } from './ui/Grow'
import { Reveal } from './ui/Reveal'
import { Backdrop } from './ui/Backdrop'

export default function App() {
  const phase = useGame((s) => s.phase)
  const attempt = useGame((s) => s.attempt)
  const run = useGame((s) => s.run)
  // (a reload, or Forward to a year no longer in memory, opens on the sky of the moment it reopens)
  const again = useGame((s) => s.again && s.phase === 'loading')
  const veilT = useGame((s) => s.veilT)
  const cardSky = run?.persona ? skyOf(run.persona.split(' ')[1]) : 358
  // (from the tree to the share screen, the tree stays mounted underneath for a moment while the share screen
  // fades up over it: the finished tree dissolves into the card's meadow, with never an empty frame between)
  const [was, setWas] = useState({ phase, attempt })
  const [linger, setLinger] = useState<number | null>(null)
  // (from the share screen back to the tree, by any way back, the browser's too: the card and its meadow stay up
  // over the tree screen until its tree is drawn underneath, then fade away off it; never an empty meadow between)
  const [cardOut, setCardOut] = useState(false)
  const [treeUp, setTreeUp] = useState(false)
  // (from the share screen to the start screen, "Plant another": the card sinks and its shade lifts as the meadow
  // turns from night to morning, and the start screen's words come up once it has)
  const [cardHome, setCardHome] = useState(false)
  // (arriving at the start screen from the story or the card: its words wait until the meadow has covered what was there)
  const [arrive, setArrive] = useState(false)
  if (was.phase !== phase || was.attempt !== attempt) {
    // (and from the tree to the home page: the meadow fades up over it, rather than a cut)
    setLinger(was.phase === 'play' && (phase === 'reveal' || phase === 'home') ? was.attempt : null)
    const out = was.phase === 'reveal' && phase === 'play'
    setCardOut(out); setTreeUp(false)
    setCardHome(was.phase === 'reveal' && phase === 'home')
    setArrive((was.phase === 'play' || was.phase === 'reveal') && phase === 'home')
    setWas({ phase, attempt })
  }
  useEffect(() => {
    if (!cardOut) return
    const up = () => setTreeUp(true)
    window.addEventListener('tree-drawn', up)
    const id = window.setTimeout(up, 1500)
    return () => { window.removeEventListener('tree-drawn', up); clearTimeout(id) }
  }, [cardOut])
  useEffect(() => {
    if (!cardOut || !treeUp) return
    // (once the card has gone and the finale's words have come up after it: 0.4 s, then 0.36 s from 0.4 s)
    const id = window.setTimeout(() => { setCardOut(false); setTreeUp(false) }, 820)
    return () => clearTimeout(id)
  }, [cardOut, treeUp])
  useEffect(() => {
    if (!cardHome) return
    const id = window.setTimeout(() => setCardHome(false), 520)
    return () => clearTimeout(id)
  }, [cardHome])
  useEffect(() => {
    if (!arrive) return
    const id = window.setTimeout(() => setArrive(false), 1400)
    return () => clearTimeout(id)
  }, [arrive])
  useEffect(() => {
    if (linger === null) return
    const id = window.setTimeout(() => setLinger(null), 1000)
    return () => clearTimeout(id)
  }, [linger])
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const repo = q.get('repo') && parseRepo(q.get('repo')!)
    // (a shared link opens its story; that page has no home page under it in this tab's history)
    // (a reload keeps the page's own state: where it stood in the history, the moment it was on, or the card)
    if ((repo || q.get('play') === 'robert') && typeof history.state?.h !== 'number') history.replaceState({ story: 1, h: -1 }, '', location.href)
    if (repo) useGame.getState().loadRepo(repo, true)
    else if (q.get('play') === 'robert') useGame.getState().loadRobert(true)
    else if (q.has('repo') || q.has('play')) { const u = new URL(location.href); u.searchParams.delete('repo'); u.searchParams.delete('play'); history.replaceState({ h: 0 }, '', u) }
    // the browser's Back and Forward: the page comes from the address and the history's state
    // (card, story or home), never from guessing at what was on screen
    const onPop = () => useGame.getState().route()
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  return (
    <div className={`app ph-${phase} ${linger !== null ? 'over' : ''} ${cardOut ? 'card-out' : ''} ${treeUp ? 'tree-up' : ''}`}>
      {phase === 'play' ? <Grow key={attempt} /> : linger !== null && <Grow key={linger} />}
      {(phase !== 'play' || cardOut) && <Backdrop t={phase === 'reveal' || cardOut ? cardSky : again ? veilT : 24} seed={phase !== 'reveal' && !cardOut && !again} busy={phase === 'loading'} dim={phase === 'reveal' || cardOut ? 0.5 : again ? 0.42 : 0} />}
      {/* (loading happens on the start screen itself, so an error lands under the box without the page starting over) */}
      {(phase === 'home' || phase === 'loading') && <div className={`overlay ph-home ${arrive ? 'arrive' : ''} ${again ? 'reopening' : ''}`}><Home /></div>}
      {(phase === 'reveal' || cardOut || cardHome) && <div className={`overlay ph-reveal ${cardHome ? 'homeward' : ''}`}><Reveal /></div>}
    </div>
  )
}
