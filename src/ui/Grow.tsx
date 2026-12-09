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

interface Tip { x: number; y: number; kicker: string; title: string; quote?: string }

/** What's under the pointer: a bird, flower, the fruit, or a leaf, and the real thing behind it. */
function hitTest(m: TreeModel, t: number, x: number, y: number, year: number): Omit<Tip, 'x' | 'y'> | null {
  const near = (px: number, py: number, r: number) => (px - x) ** 2 + (py - y) ** 2 < r * r
  for (const b of m.birds) if (t >= b.t + 3 && near(b.x, b.y + 0.012, 0.035)) return { kicker: fmtDate(b.date), title: `${b.name} arrives`, quote: undefined }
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

/** The year grows as a tree, day by day. It pauses at the real moments of the year; you keep it going. */
export function Grow() {
  const data = useGame((s) => s.data)!
  const finishRun = useGame((s) => s.finishRun)
  const goHome = useGame((s) => s.goHome)
  const model = useMemo(() => buildTree(data), [data])
  const moments = useMemo(() => {
    const scenes: Scene[] = data.repo ? buildRepoStory(data) : buildStory(data)
    return scenes.map((s) => ({ ...s, t: Math.max(model.start + 1, Math.min(model.end, dayOfYear(s.date) + 0.99)) }))
  }, [data, model])
  const canvas = useRef<HTMLCanvasElement>(null)
  const st = useRef({ t: model.start, playing: true, next: 0, last: 0, view: null as View | null })
  const [t, setT] = useState(model.start)
  const [playing, setPlaying] = useState(true)
  const [moment, setMoment] = useState<number | null>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  const [typed, setTyped] = useState(0)
  const span = model.end - model.start
  const speed = Math.max(2.5, span / 75) // days a second: a full year in about 75 seconds of growing

  // the loop: advance time, stop at the next moment, paint
  useEffect(() => {
    const c = canvas.current!, g = c.getContext('2d')!
    let raf = 0, frame = 0
    const loop = (now: number) => {
      const s = st.current
      const dt = s.last ? Math.min(0.1, (now - s.last) / 1000) : 0
      s.last = now
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = c.clientWidth, H = c.clientHeight
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      const wide = W > 900
      // leave room for the caption: right side on wide screens, bottom on narrow ones
      const tv = fit(model, wide ? W - 440 : W, wide ? H : H * 0.62, 0.86, 0.12)
      s.view = tv
      if (s.playing) {
        const nt = Math.min(model.end, s.t + dt * speed)
        const m = moments[s.next]
        if (m && nt >= m.t) { s.t = m.t; s.playing = false; setPlaying(false); setMoment(s.next); setTyped(0); s.next++; sfx.built() }
        else { s.t = nt; if (nt >= model.end) { s.playing = false; setPlaying(false) } }
        if (Math.floor(s.t) !== Math.floor(s.t - dt * speed)) sfx.tick(500 + (model.commitsBy(s.t) % 7) * 40)
      }
      drawTree(g, model, s.t, W, H, tv, { time: now / 1000 })
      if (frame++ % 4 === 0) setT(s.t)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [model, moments, speed])

  const cur = moment !== null ? moments[moment] : null
  const full = cur ? cur.text.length : 0
  useEffect(() => {
    if (!cur || typed >= full) return
    const id = window.setInterval(() => setTyped((n) => Math.min(full, n + 2)), 36)
    return () => clearInterval(id)
  }, [cur, typed, full])

  const isLast = moment !== null && moment >= moments.length - 1
  const keepGoing = () => {
    sfx.flip()
    if (isLast || st.current.t >= model.end) { finishRun({ persona: model.name.title, line: model.name.why.join(' · ') }); return }
    setMoment(null); st.current.playing = true; setPlaying(true)
  }
  const toggle = () => { if (moment !== null) return; st.current.playing = !st.current.playing; setPlaying(st.current.playing) }
  const scrub = (v: number) => {
    const s = st.current
    s.t = v
    // moments you skip past are skipped; scrubbing back lets them play again
    s.next = moments.findIndex((m) => m.t > v)
    if (s.next < 0) s.next = moments.length
    setMoment(null); setT(v)
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (moment !== null) { if (typed < full) setTyped(full); else keepGoing() } else toggle()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const onPointer = (e: React.PointerEvent) => {
    const v = st.current.view
    if (!v) return
    const r = (e.target as HTMLElement).getBoundingClientRect()
    const [x, y] = toTree(v, e.clientX - r.left, e.clientY - r.top)
    const h = hitTest(model, st.current.t, x, y, data.year)
    setTip(h ? { ...h, x: e.clientX - r.left, y: e.clientY - r.top } : null)
  }

  const date = dateOf(data.year, t)
  const done = typed >= full
  const r = data.repo
  return (
    <div className="grow">
      <canvas ref={canvas} className="tree" onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setTip(null)} />
      <div className="hud">
        <p className="kicker">{r ? r.fullName : `@${data.owner} · all public repos`}</p>
        <b>{fmtDate(date)}</b>
        <span>{fmtNum(model.commitsBy(t))} commits so far</span>
      </div>
      {tip && (
        <div className="tip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 300), top: Math.max(8, tip.y - 70) }}>
          <small>{tip.kicker}</small><b>{tip.title}</b>{tip.quote && <code>{tip.quote}</code>}
        </div>
      )}
      {cur && (
        <div className={`story moment ${cur.crunch ? 'crunch' : ''}`} key={cur.id}>
          <div className="dots" aria-label={`Moment ${moment! + 1} of ${moments.length}`}>{moments.map((m, n) => <i key={m.id} className={n < moment! ? 'past' : n === moment ? 'now' : ''} />)}</div>
          <p className="kicker">{cur.kicker}</p>
          <h2>{cur.title}</h2>
          <p className="text" onClick={() => setTyped(full)}>{cur.text.slice(0, typed)}{!done && <span className="caret" />}</p>
          {done && (
            <>
              {cur.quote && <p className="quote"><small>actual commit</small>{cur.quote}</p>}
              <div className="facts">{cur.facts.map((f) => <span key={f}>{f}</span>)}</div>
              <div className="row"><button className="primary" onClick={keepGoing} autoFocus>{isLast ? 'See your tree' : 'Keep growing'}</button></div>
            </>
          )}
        </div>
      )}
      <div className="controls">
        <button onClick={toggle} disabled={moment !== null} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
        <div className="scrub">
          <input type="range" min={model.start} max={model.end} step={0.5} value={t} onChange={(e) => scrub(+e.target.value)} aria-label="Scrub through the year" />
          <div className="months">{MONTHS.map((m, i) => { const d = dayOfYear(`${data.year}-${String(i + 1).padStart(2, '0')}-01`); return d >= model.start - 15 && d <= model.end ? <span key={m} style={{ left: `${((Math.max(d, model.start) - model.start) / Math.max(1, span)) * 100}%` }}>{m.slice(0, 3)}</span> : null })}</div>
        </div>
        {!playing && moment === null && t >= model.end ? <button className="primary" onClick={keepGoing}>See your tree</button> : <button className="link" onClick={goHome}>Another repo</button>}
      </div>
    </div>
  )
}
