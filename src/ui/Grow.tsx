import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../store'
import { MONTHS, fmtDate, fmtNum, type YearData } from '../data'
import { addDays, dayOfYear } from '../sim'
import { buildStory, type Scene } from '../story'
import { buildRepoStory } from '../repo/story'
import { buildTree, type TreeModel } from '../tree/model'
import { drawTree, toPx, toTree, treeView, type DrawOpts, type View } from '../tree/draw'
import { climbView, finaleView, leafPx, nearSpec, zoomBetween } from '../tree/camera'
import { SPRAY } from '../tree/paint'
import { hitCritter } from '../tree/critters'
import { birdGone, bloomGone } from '../tree/life'
import { drawBack, drawFront, drawGround, palette, type SceneOpts } from '../tree/scene'
import { Governor, Meter, clear, fitCanvas, grainTile } from '../tree/stage'
import { Fx } from '../tree/fx'
import { WEATHER, gapAt, kindOf, seasonOf, weatherNow, type WeatherKind } from '../tree/weather'
import { sfx, ambience, stopAmbience } from '../sfx'
import { SoundToggle } from './SoundToggle'

const dateOf = (year: number, t: number) => addDays(`${year}-01-01`, Math.floor(t))
const PLANT_SECONDS = 3.4
/** How tightly the year follows the scroll (rad/s): about 0.4 s to settle after a wheel step. */
const SPRING = 10
/** How closely the camera keeps to its path (per second): close, so a fast scroll never leaves the growth off screen. */
const FOLLOW = 9
/** The finale's pull-back from the top of the crown to the whole tree, and the way back in, in seconds. */
const PULL_BACK = 3.2, PULL_IN = 1.3
/** How much of the camera's climb the far scenery follows. */
const FAR = 0.12
const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)

interface Tip { x: number; y: number; kicker: string; title: string; quote?: string; /** a flower's season, for its petals */ petal?: number }

const SEASON = { winter: ['❄', 'Winter'], spring: ['🌱', 'Spring'], summer: ['☀', 'Summer'], autumn: ['🍂', 'Autumn'] }
/** How strong the veil over the stage gets for each weather (index.css .veil). */
const VEIL: Record<WeatherKind, number> = { snow: 0.6, rain: 0.85, dry: 0.9, fog: 0.9 }

/** What's under the pointer: a bird, flower, the fruit, or a leaf, and the real thing behind it. */
/** What is under the pointer, in tree space. `twig`: in the close view, the radius on screen of a twig of leaves (0 when pulled back). */
function hitTest(m: TreeModel, t: number, x: number, y: number, year: number, pxPerUnit: number, twig = 0): Omit<Tip, 'x' | 'y'> | null {
  // (close up, things are the size they are drawn: by the twig, not by the tree)
  const R = twig / Math.max(1, pxPerUnit)
  const near = (px: number, py: number, r: number) => (px - x) ** 2 + (py - y) ** 2 < r * r
  const critter = hitCritter(m, t, x, y, pxPerUnit)
  if (critter) return critter
  for (let i = 0; i < m.birds.length; i++) { const b = m.birds[i]; if (t >= b.t + 3 && !birdGone(i) && near(b.x, b.y + (R ? R * 0.3 : 0.012), R ? R * 0.5 : 0.035)) return { kicker: fmtDate(b.date), title: `${b.name} arrives` } }
  if (m.fruit && t >= m.fruit.t && near(m.fruit.x, m.fruit.y, R ? R * 0.36 : 0.04)) return { kicker: fmtDate(m.fruit.date), title: `The golden day: ${fmtNum(m.fruit.n)} commits` }
  for (let i = 0; i < m.flowers.length; i++) { const f = m.flowers[i]; if (t >= f.t && !bloomGone(i) && near(f.x, f.y + R * 0.2, R ? R * 0.42 : 0.022)) return { kicker: fmtDate(f.date), title: `Released ${f.label}`, petal: f.s } }
  let best = -1, bd = R ? R * R * 0.9 : 0.03 * 0.03
  m.leaves.forEach((l, i) => { if (t >= l.t && (!R || l.nk === 1)) { const d = (l.x - x) ** 2 + (l.y - y) ** 2; if (d < bd) { bd = d; best = i } } })
  if (best < 0) {
    const g = m.gaps.find((gp) => t >= gp.t0 && Math.abs(y - m.trunkAt(gp.t0)) < 0.04 && Math.abs(x) < 0.08)
    return g ? { kicker: `${fmtDate(dateOf(year, g.t0))} to ${fmtDate(dateOf(year, g.t1 - 1))}`, title: `${g.len} quiet days: ${WEATHER[kindOf(g.t0)].phrase}` } : null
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
  const maxDay = useMemo(() => Math.max(1, ...Object.values(data.days)), [data])
  // scroll length: about a screen and a half per moment, at least eight screens for the year
  const yearScreens = Math.max(8, moments.length * 1.5)
  const frac = (t: number) => (t - model.start) / span
  // each card sits at its date, but never on top of the one before it
  const tops = useMemo(() => {
    const out: number[] = []
    for (const m of moments) out.push(Math.max(85 + ((m.t - model.start) / span) * yearScreens * 100, out.length ? out[out.length - 1] + 72 : 0))
    return out
  }, [moments, model, span, yearScreens])
  const trackVh = Math.max((yearScreens + 1.65) * 100, (tops[tops.length - 1] ?? 0) + 80)
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const sky = useRef<HTMLCanvasElement>(null)
  const veil = useRef<HTMLDivElement>(null)
  const fogbank = useRef<HTMLDivElement>(null)
  const barFill = useRef<HTMLElement>(null)
  const barSeed = useRef<HTMLElement>(null)
  const st = useRef({ t: model.start, target: model.start, plant: 0, view: null as View | null, cam: null as View | null, camW: 0, camH: 0, tween: null as { from: View; at: number; dur: number } | null, lastDay: -1, endAt: 0, quietWas: 0, gust: 0, lastTarget: model.start, fx: new Fx(), shook: 0, finWas: false, v: 0, twig: 0 })
  const [ended, setEnded] = useState(false)
  const [t, setT] = useState(model.start)
  const [planted, setPlanted] = useState(false)
  const [tip, setTip] = useState<Tip | null>(null)
  const [lowFx, setLowFx] = useState(false)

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
    // moment cards fade up as they come into view
    const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('in', e.isIntersecting)), { root: el, threshold: 0.15 })
    el.querySelectorAll('.moment').forEach((n) => io.observe(n))
    return () => { el.removeEventListener('scroll', onScroll); io.disconnect() }
  }, [model, span, yearScreens])

  // sound: the meadow hums once the visitor has touched the page
  useEffect(() => {
    sfx.ambience()
    const wake = () => { sfx.unlock(); sfx.ambience() }
    window.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake); window.addEventListener('wheel', wake, { passive: true }); window.addEventListener('touchstart', wake, { passive: true })
    return () => { stopAmbience(); window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); window.removeEventListener('wheel', wake); window.removeEventListener('touchstart', wake) }
  }, [])

  // paint loop: plant the seed, then ease toward wherever the scroll says we are
  // Three layers keep each frame cheap: the scenery on its own low-resolution canvas, the tree and
  // weather on a transparent one, and grain, vignette and frost in CSS. The governor lowers the
  // resolution if the frame rate drops, and raises it again when there is room.
  useEffect(() => {
    const c = canvas.current!, g = c.getContext('2d')!
    const sc = sky.current!, sg = sc.getContext('2d', { alpha: false })!
    const gov = new Governor(), meter = new Meter(c.parentElement)
    let camG = 0
    let raf = 0, frame = 0, prev = 0, shownDay = NaN, shownAt = 0, shownBar = NaN, shownVeil = NaN, shownKind = '', shownFog = NaN
    const loop = (now: number) => {
      if (!gov.due(now)) { raf = requestAnimationFrame(loop); return }
      const s = st.current
      const dt = prev ? Math.min(0.1, (now - prev) / 1000) : 0
      if (prev) { if (gov.frame(now - prev)) setLowFx(gov.lowFx); meter.frame(now - prev, gov) }
      meter.start()
      prev = now
      const was = s.t
      if (s.plant < 1) {
        const p0 = s.plant
        s.plant = Math.min(1, s.plant + dt / PLANT_SECONDS)
        if (p0 === 0 && s.plant > 0) sfx.plantFall()
        if (p0 < 0.28 && s.plant >= 0.28) sfx.plantLand()
        if (p0 < 0.42 && s.plant >= 0.42) sfx.sprout()
        if (s.plant >= 1) setPlanted(true)
      } else {
        // follow the scroll on a critically damped spring: it eases in and out of each wheel step
        // instead of lurching at full speed the instant the target moves (exact step, any dt)
        const x0 = s.t - s.target, e = Math.exp(-SPRING * dt), k = s.v + SPRING * x0
        s.t = s.target + (x0 + k * dt) * e
        s.v = (s.v - SPRING * k * dt) * e
        if (Math.abs(s.t - s.target) < 1e-4 && Math.abs(s.v) < 1e-3) { s.t = s.target; s.v = 0 }
        if (s.t > model.end || s.t < model.start) { s.t = Math.min(model.end, Math.max(model.start, s.t)); s.v = 0 } // never past the year
      }
      // scrolling fast whips up the wind
      if (dt > 0) { const speed = Math.abs(s.target - s.lastTarget) / dt / Math.max(1, span) * 60; s.gust = Math.max(s.gust * (1 - dt * 1.5), Math.min(1, speed / 25)) }
      s.lastTarget = s.target
      // the year's events, as you pass them
      if (s.plant >= 1 && s.t > was) {
        const day = Math.floor(s.t)
        if (day !== s.lastDay) { const n = data.days[dateOf(data.year, day)] || 0; if (s.lastDay >= 0 && n) sfx.pluck(Math.sqrt(n / maxDay)); s.lastDay = day }
        let bells = 0, bursts = 0
        const v0 = s.view
        for (const f of model.flowers) if (f.t > was && f.t <= s.t) { if (bells++ < 2) sfx.bell(); if (v0 && bursts++ < 4) { const [x, y] = toPx(v0, f.x, f.y); s.fx.petals(x, y, 12, f.s) } }
        for (const b of model.birds) if (b.t > was && b.t <= s.t) sfx.chirp()
        if (model.fruit && model.fruit.t > was && model.fruit.t <= s.t) { sfx.fruit(); s.fx.flash = 1; if (v0) { const [x, y] = toPx(v0, model.fruit.x, model.fruit.y); s.fx.sparks(x, y) } }
        if (!s.endAt && s.t >= model.end - 0.5) { s.endAt = now; sfx.finale(); s.fx.lanterns(c.clientWidth, c.clientHeight) }
      }
      // a quiet stretch turns on the weather of its season (weather.ts)
      const wx = weatherNow(model, s.t, now / 1000)
      if (wx.quiet > 0.5 && s.quietWas <= 0.5) sfx.weather(wx.kind)
      s.quietWas = wx.quiet
      if (frame % 10 === 0) ambience(wx, palette(s.t).dusk)

      const W = c.clientWidth, H = c.clientHeight
      if (!W || !H) { raf = requestAnimationFrame(loop); return } // not laid out (hidden): nothing to paint
      // the camera is tight on the tree and climbs it with the newest growth through the year
      // (camera.ts); the finale is the one time it pulls back, to show the whole tree
      const wide = W > 900, fin = !!s.endAt && s.t >= model.end - 0.6
      if (fin !== s.finWas) {
        s.finWas = fin; setEnded(fin); if (fin) sfx.whoosh()
        if (s.cam) s.tween = { from: { ...s.cam }, at: now, dur: fin ? PULL_BACK : PULL_IN }
      }
      const tc = s.plant < 1 ? model.start : s.t
      const target = fin ? finaleView(model, W, H, wide) : climbView(model, tc, W, H, wide)
      if (!s.cam || s.camW !== W || s.camH !== H) { s.cam = { ...target }; s.camW = W; s.camH = H; s.tween = null }
      else if (s.tween) {
        const u = (now - s.tween.at) / 1000 / s.tween.dur
        if (u >= 1) { s.cam = { ...target }; s.tween = null }
        else s.cam = zoomBetween(s.tween.from, target, easeInOut(u), W, H)
      } else {
        const k = 1 - Math.exp(-dt * FOLLOW)
        // (the zoom eases toward the tree's size on screen, not the camera's own number: the tree grows
        // with the day at once, and a camera easing behind it made a busy day swell and settle back)
        const g1 = model.scale(tc), g0 = camG || g1, now0 = s.cam.s * g0
        s.cam = { s: (now0 + (target.s * g1 - now0) * k) / g1, x0: s.cam.x0 + (target.x0 - s.cam.x0) * k, gy: s.cam.gy + (target.gy - s.cam.gy) * k }
      }
      camG = model.scale(tc)
      const v = s.cam
      s.view = treeView(model, s.t, v)
      // petals, sparks and whatever falls past the camera are sized to go with the leaves on screen
      const near = nearSpec(model, W, H, wide)
      const leaf = leafPx(model, s.t, v, near)
      s.fx.cr = leaf
      s.twig = s.view.s > near.px(s.t) * 0.82 ? near.leaf * SPRAY : 0
      s.fx.step(dt)
      if (s.shook > 0) s.shook = Math.max(0, s.shook - dt * 1.2)
      const time = now / 1000
      const sceneT = fin ? Math.min(366, model.end + (now - s.endAt) / 1000 * 6) : undefined
      const scene: SceneOpts = { t: sceneT ?? s.t, time, W, H, gy: v.gy, cx: v.x0, wx, leaf }
      // the scenery: sky, sun, hills and ground
      meter.lap('logic')
      fitCanvas(sc, sg, W, H, gov.skyScale)
      // far things barely move as the camera climbs: the hills and the sun sink a little, the ground drops away
      const rest = H * (wide ? 0.86 : 0.8)
      drawBack(sg, { ...scene, gy: rest + (v.gy - rest) * FAR })
      if (v.gy < H * 1.2) drawGround(sg, scene)
      meter.lap('sky')
      // the tree, then the grass and weather in front of it, then the effects
      fitCanvas(c, g, W, H, gov.dpr)
      clear(g)
      const opts: DrawOpts & { quality?: number } = { time, plant: s.plant, gust: Math.max(s.gust, s.shook), sceneT, background: false, quality: gov.quality, near, deep: sg }
      drawTree(g, model, s.t, W, H, v, opts)
      meter.lap('tree')
      drawFront(g, scene)
      s.fx.draw(g, W, H)
      meter.lap('front')
      // the weather's veil (frost, rain haze, heat haze, fog) and the fog bank are CSS layers; only touch them when they change
      const va = Math.round(wx.amt * VEIL[wx.kind] * 100) / 100
      if (va > 0 && wx.kind !== shownKind) { shownKind = wx.kind; veil.current!.className = `veil ${wx.kind}` }
      if (va !== shownVeil) { shownVeil = va; veil.current!.style.opacity = String(va) }
      const fa = Math.round(wx.fog * 100) / 100
      if (fa !== shownFog) { shownFog = fa; const el = fogbank.current!; el.style.opacity = String(fa); el.style.display = fa > 0 ? 'block' : 'none' }
      // the progress bar moves every frame without React; the HUD text re-renders once a day
      const bar = Math.round(((s.t - model.start) / span) * 2000) / 20
      if (bar !== shownBar) { shownBar = bar; barFill.current!.style.width = `${bar}%`; barSeed.current!.style.left = `${bar}%` }
      // (at most ~15 times a second while scrolling fast: nobody reads a date that flickers past)
      const day = Math.floor(s.t)
      if (day !== shownDay && (now - shownAt > 66 || Math.abs(s.target - s.t) < 0.5)) { shownDay = day; shownAt = now; setT(s.t) }
      meter.lap('hud')
      frame++
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); meter.dispose() }
  }, [model, data, maxDay, span])

  const onPointer = (e: React.PointerEvent) => {
    const v = st.current.view
    if (!v) return
    const r = canvas.current!.getBoundingClientRect()
    const [x, y] = toTree(v, e.clientX - r.left, e.clientY - r.top)
    const h = hitTest(model, st.current.t, x, y, data.year, v.s, st.current.twig)
    setTip(h ? { ...h, x: e.clientX - r.left, y: e.clientY - r.top } : null)
    // a tap on the tree shakes it, and a few leaves come loose
    if (e.type === 'pointerdown' && x > model.bounds.minX - 0.05 && x < model.bounds.maxX + 0.05 && y > 0 && y < model.bounds.maxY + 0.05) {
      const s = st.current
      s.shook = 1; sfx.rustle()
      const near = model.leaves.filter((l) => l.t <= s.t).sort((a, b) => (a.x - x) ** 2 + (a.y - y) ** 2 - ((b.x - x) ** 2 + (b.y - y) ** 2)).slice(0, 7)
      for (const l of near) { const [px, py] = toPx(v, l.x, l.y); s.fx.leaf(px, py, `hsl(${l.hue}, 55%, ${l.light}%)`) }
      if (h && h.petal !== undefined) s.fx.petals(e.clientX - r.left, e.clientY - r.top, 10, h.petal)
      if (h && h.title.includes('arrives')) sfx.chirp()
      if (h && h.title.startsWith('The golden')) { sfx.fruit(); s.fx.sparks(e.clientX - r.left, e.clientY - r.top, 24) }
    }
  }
  const jump = (to: number) => {
    const el = scroller.current!
    el.scrollTo({ top: el.clientHeight * 0.6 + frac(to) * el.clientHeight * yearScreens, behavior: 'smooth' })
  }
  const finish = () => { sfx.flip(); finishRun({ persona: model.name.title, line: model.name.why.join(' · ') }) }

  const tt = t >= model.end - 0.6 ? model.end : t
  const date = dateOf(data.year, tt)
  const r = data.repo
  const [icon, seasonName] = SEASON[seasonOf(tt)]
  // in a quiet stretch the HUD says what the weather means
  const quiet = gapAt(model.gaps, tt), spell = quiet ? WEATHER[kindOf(tt)] : null
  const dark = palette(tt).dusk > 0.45
  return (
    <div className={`grow ${dark ? 'dark' : ''} ${ended ? 'ended' : ''} ${lowFx ? 'lowfx' : ''}`} ref={scroller}>
      <div className="stage">
        <canvas ref={sky} className="sky" aria-hidden />
        <canvas ref={canvas} className="tree" onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setTip(null)} />
        <div className="post" aria-hidden>
          <div className="vignette" />
          <div className="veil" ref={veil} />
          <div className="fogbank" ref={fogbank}><i /><i /></div>
          <div className="grain" style={{ backgroundImage: grainTile() }} />
        </div>
        <div className="hud glass">
          <p className="kicker">{r ? r.fullName : `@${data.owner} · all public repos`}</p>
          <b>{fmtDate(date)}, {data.year}</b>
          <span><i>{icon} {seasonName}</i> {fmtNum(model.commitsBy(tt))} commits</span>
          {quiet && spell && <span className="spell"><i>{spell.icon} {spell.name}</i> {quiet.len} quiet days</span>}
        </div>
        <div className="topbar">
          <SoundToggle />
          <button className="glass pill" onClick={goHome} aria-label="Another repo">↺<span className="label"> Another repo</span></button>
        </div>
        {tip && (
          <div className="tip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 300), top: Math.max(8, tip.y - 70) }}>
            <small>{tip.kicker}</small><b>{tip.title}</b>{tip.quote && <code>{tip.quote}</code>}
          </div>
        )}
        <div className="progress glass">
          <div className="bar">
            <i ref={barFill} />
            <em ref={barSeed}>🌱</em>
            {moments.map((m, n) => <s key={m.id} title={m.title} className={m.t <= t ? 'past' : ''} style={{ left: `${frac(m.t) * 100}%` }} onClick={() => { const el = scroller.current!; el.scrollTo({ top: (tops[n] - 30) / 100 * el.clientHeight, behavior: 'smooth' }) }} />)}
          </div>
          <div className="months">
            {MONTHS.map((m, i) => { const d = dayOfYear(`${data.year}-${String(i + 1).padStart(2, '0')}-01`); return d >= model.start - 15 && d <= model.end ? <button key={m} style={{ left: `${Math.max(0, frac(d)) * 100}%` }} onClick={() => jump(Math.max(d, model.start))}>{m.slice(0, 3)}</button> : null })}
          </div>
        </div>
        {ended && (
          <div className="finale">
            <small>Your {data.year} grew into</small>
            <h1 aria-label={model.name.title}>
              {model.name.title.split(' ').map((w, wi, all) => (
                <span className="word" key={wi}>{[...w].map((ch, ci) => <span key={ci} style={{ animationDelay: `${0.5 + (all.slice(0, wi).join('').length + ci) * 0.06}s` }}>{ch}</span>)}</span>
              ))}
            </h1>
            <p>{model.name.why.join(' · ')}</p>
            <button className="primary big2" onClick={finish}>See your card →</button>
          </div>
        )}
        {!planted ? null : t < model.start + span * 0.02 && <p className="nudge">Scroll to grow</p>}
      </div>

      <Track data={data} model={model} moments={moments} tops={tops} trackVh={trackVh} planted={planted} />
    </div>
  )
}

type Moment = Scene & { t: number }
/** The scroll track: the sapling first, then each moment at its place in the year. It doesn't change
 *  as the tree grows, so it is kept out of the HUD's re-renders. */
const Track = memo(function Track({ data, model, moments, tops, trackVh, planted }: { data: YearData; model: TreeModel; moments: Moment[]; tops: number[]; trackVh: number; planted: boolean }) {
  const r = data.repo
  return (
    <div className="track" style={{ height: `${trackVh}vh` }}>
      <section className={`story moment sapling ${planted ? 'on' : ''}`}>
        <p className="kicker">{fmtDate(model.sapling.date)}, {data.year}</p>
        <h2>{model.sapling.size < 0.03 ? 'A seed' : 'A sapling'}</h2>
        <p className="text">{model.sapling.line} Scroll, and watch what {data.year} does to it.</p>
        <ul className="legend">
          <li><b>🍃</b><span><strong>Leaves</strong> are commits. Busy weeks grow big branches.</span></li>
          <li><b>🌸</b><span><strong>Flowers</strong> are releases.</span></li>
          <li><b>🐦</b><span><strong>Birds</strong> are {r ? 'people' : 'projects'} arriving.</span></li>
          <li><b>✨</b><span><strong>The golden fruit</strong> is the busiest day.</span></li>
          <li><b>🌦</b><span><strong>The weather turns</strong> when nothing is committed for a week or more: snow in winter, rain in spring, a dry spell in summer, fog in autumn.</span></li>
        </ul>
        <p className="scrollhint">Scroll to grow <span>↓</span></p>
      </section>
      {moments.map((m, n) => (
        <section key={m.id} className={`story moment ${m.crunch ? 'crunch' : ''} ${n === moments.length - 1 ? 'last' : ''}`} style={{ top: `${tops[n]}vh` }}>
          <p className="kicker">{m.kicker}</p>
          <h2>{m.title}</h2>
          <p className="text">{m.text}</p>
          {m.quote && <p className="quote"><small>actual commit</small>{m.quote}</p>}
          <div className="facts">{m.facts.map((f) => <span key={f}>{f}</span>)}</div>
        </section>
      ))}
    </div>
  )
})
