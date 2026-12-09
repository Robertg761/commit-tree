import { useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../store'
import { MONTHS, fmtDate, fmtNum } from '../data'
import { addDays, dayOfYear } from '../sim'
import { buildStory, type Scene } from '../story'
import { buildRepoStory } from '../repo/story'
import { buildTree, type TreeModel } from '../tree/model'
import { drawTree, fit, toTree, type View } from '../tree/draw'
import { sfx } from '../sfx'

const dateOf = (year: number, t: number) => addDays(`${year}-01-01`, Math.floor(t))
const PLANT_SECONDS = 2.6

interface Tip { x: number; y: number; kicker: string; title: string; quote?: string }

/** What's under the pointer: a bird, flower, the fruit, or a leaf, and the real thing behind it. */
function hitTest(m: TreeModel, t: number, x: number, y: number, year: number): Omit<Tip, 'x' | 'y'> | null {
  const near = (px: number, py: number, r: number) => (px - x) ** 2 + (py - y) ** 2 < r * r
  for (const b of m.birds) if (t >= b.t + 3 && near(b.x, b.y + 0.012, 0.035)) return { kicker: fmtDate(b.date), title: `${b.name} arrives` }
  if (m.fruit && t >= m.fruit.t && near(m.fruit.x, m.fruit.y, 0.04)) return { kicker: fmtDate(m.fruit.date), title: `The golden day: ${fmtNum(m.fruit.n)} commits` }
  for (const f of m.flowers) if (t >= f.t && near(f.x, f.y, 0.022)) return { kicker: fmtDate(f.date), title: `Released ${f.label}` }
  let best = -1, bd = 0.03 * 0.03
  m.leaves.forEach((l, i) => { if (t >= l.t) { const d = (l.x - x) ** 2 + (l.y - y) ** 2; if (d < bd) { bd = d; best = i } } })
  if (best < 0) {
    const g = m.gaps.find((gp) => t >= gp.t0 && Math.abs(y - m.trunkAt(gp.t0)) < 0.04 && Math.abs(x) < 0.08)
    return g ? { kicker: `${fmtDate(dateOf(year, g.t0))} to ${fmtDate(dateOf(year, g.t1 - 1))}`, title: `${g.len} quiet days: no commits, no branch` } : null
  }
  const l = m.leaves[best], w = m.weeks[l.week]
  const q = w.msgs.length ? w.msgs[best % w.msgs.length] : undefined
  return { kicker: w.len === 1 ? fmtDate(w.start) : `Week of ${fmtDate(w.start)}`, title: `${fmtNum(w.commits)} commits on ${w.days} ${w.days === 1 ? 'day' : 'days'}`, quote: q }
}

/** The year grows as a tree while you scroll. The seed is planted first; each screen of scrolling
 *  is a stretch of the real year, and the year's moments slide past as you go. */
export function Grow() {
  const data = useGame((s) => s.data)!
  const finishRun = useGame((s) => s.finishRun)
  const goHome = useGame((s) => s.goHome)
  const model = useMemo(() => buildTree(data), [data])
  const span = Math.max(1, model.end - model.start)
  const moments = useMemo(() => {
    const scenes: Scene[] = data.repo ? buildRepoStory(data) : buildStory(data)
    return scenes.map((s) => ({ ...s, t: Math.max(model.start + 0.5, Math.min(model.end, dayOfYear(s.date) + 0.99)) }))
  }, [data, model])
  // scroll length: about a screen and a half per moment, at least eight screens for the year
  const yearScreens = Math.max(8, moments.length * 1.5)
  const frac = (t: number) => (t - model.start) / span
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const st = useRef({ t: model.start, target: model.start, plant: 0, view: null as View | null, lastDay: -1 })
  const [t, setT] = useState(model.start)
  const [planted, setPlanted] = useState(false)
  const [tip, setTip] = useState<Tip | null>(null)

  // read the scroll: the first screen is the sapling on day one, then the year
  useEffect(() => {
    const el = scroller.current!
    const onScroll = () => {
      const vh = el.clientHeight
      const f = Math.max(0, Math.min(1, (el.scrollTop - vh * 0.6) / (vh * yearScreens)))
      st.current.target = model.start + f * span
      setTip(null)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [model, span, yearScreens])

  // paint loop: plant the seed, then ease toward wherever the scroll says we are
  useEffect(() => {
    const c = canvas.current!, g = c.getContext('2d')!
    let raf = 0, frame = 0, prev = 0
    const loop = (now: number) => {
      const s = st.current
      const dt = prev ? Math.min(0.1, (now - prev) / 1000) : 0
      prev = now
      if (s.plant < 1) { s.plant = Math.min(1, s.plant + dt / PLANT_SECONDS); if (s.plant >= 1) setPlanted(true) }
      else s.t += (s.target - s.t) * Math.min(1, dt * 6)
      const day = Math.floor(s.t)
      if (day !== s.lastDay && s.plant >= 1) { if (s.lastDay >= 0 && model.commitsBy(day) !== model.commitsBy(s.lastDay)) sfx.tick(480 + (day % 7) * 40); s.lastDay = day }
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = c.clientWidth, H = c.clientHeight
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      const wide = W > 900
      const v = fit(model, wide ? W - 440 : W, wide ? H : H * 0.66, 0.86, 0.12)
      s.view = v
      drawTree(g, model, s.t, W, H, v, { time: now / 1000, plant: s.plant })
      if (frame++ % 3 === 0) setT(s.t)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [model])

  const onPointer = (e: React.PointerEvent) => {
    const v = st.current.view
    if (!v) return
    const r = canvas.current!.getBoundingClientRect()
    const [x, y] = toTree(v, e.clientX - r.left, e.clientY - r.top)
    const h = hitTest(model, st.current.t, x, y, data.year)
    setTip(h ? { ...h, x: e.clientX - r.left, y: e.clientY - r.top } : null)
  }
  const jump = (to: number) => {
    const el = scroller.current!
    el.scrollTo({ top: el.clientHeight * 0.6 + frac(to) * el.clientHeight * yearScreens, behavior: 'smooth' })
  }
  const finish = () => { sfx.flip(); finishRun({ persona: model.name.title, line: model.name.why.join(' · ') }) }

  const date = dateOf(data.year, t >= model.end - 0.6 ? model.end : t)
  const r = data.repo
  const atEnd = t >= model.end - 0.5
  return (
    <div className="grow" ref={scroller}>
      <div className="stage">
        <canvas ref={canvas} className="tree" onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setTip(null)} />
        <div className="hud">
          <p className="kicker">{r ? r.fullName : `@${data.owner} · all public repos`}</p>
          <b>{fmtDate(date)}, {data.year}</b>
          <span>{fmtNum(model.commitsBy(t >= model.end - 0.6 ? model.end : t))} commits so far</span>
        </div>
        {tip && (
          <div className="tip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 300), top: Math.max(8, tip.y - 70) }}>
            <small>{tip.kicker}</small><b>{tip.title}</b>{tip.quote && <code>{tip.quote}</code>}
          </div>
        )}
        <div className="progress" aria-hidden>
          <i style={{ width: `${frac(t) * 100}%` }} />
          {MONTHS.map((m, i) => { const d = dayOfYear(`${data.year}-${String(i + 1).padStart(2, '0')}-01`); return d >= model.start - 15 && d <= model.end ? <button key={m} style={{ left: `${Math.max(0, frac(d)) * 100}%` }} onClick={() => jump(Math.max(d, model.start))}>{m.slice(0, 3)}</button> : null })}
        </div>
        <button className="link away" onClick={goHome}>Another repo</button>
      </div>

      {/* the scroll track: the sapling first, then each moment at its place in the year */}
      <div className="track" style={{ height: `calc(${(yearScreens + 1.65) * 100}vh)` }}>
        <section className={`story moment sapling ${planted ? 'on' : ''}`} style={{ top: '18vh' }}>
          <p className="kicker">{fmtDate(model.sapling.date)}, {data.year}</p>
          <h2>{model.sapling.size < 0.03 ? 'A seed' : 'A sapling'}</h2>
          <p className="text">{model.sapling.line} Scroll, and watch what {data.year} does to it.</p>
          <ul className="legend">
            <li>🌿 Leaves are commits. Busy weeks grow big branches.</li>
            <li>🌸 Flowers are releases. 🐦 Birds are {r ? 'people' : 'projects'} arriving.</li>
            <li>🍊 The golden fruit is the busiest day. Quiet stretches stay bare.</li>
          </ul>
          <p className="scrollhint">Scroll to grow ↓</p>
        </section>
        {moments.map((m, n) => (
          <section key={m.id} className={`story moment ${m.crunch ? 'crunch' : ''}`} style={{ top: `calc(85vh + ${frac(m.t) * yearScreens * 100}vh)` }}>
            <p className="kicker">{m.kicker}</p>
            <h2>{m.title}</h2>
            <p className="text">{m.text}</p>
            {m.quote && <p className="quote"><small>actual commit</small>{m.quote}</p>}
            <div className="facts">{m.facts.map((f) => <span key={f}>{f}</span>)}</div>
            {n === moments.length - 1 && (
              <div className="ending">
                <small>Your tree is</small>
                <b>{model.name.title}</b>
                <span>{model.name.why.join(' · ')}</span>
                <div className="row center"><button className="primary big2" onClick={finish}>See your card</button></div>
              </div>
            )}
          </section>
        ))}
      </div>
      {atEnd && <div className="endbar"><button className="primary" onClick={finish}>See your card</button></div>}
    </div>
  )
}
