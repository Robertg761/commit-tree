import { Fragment, memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../store'
import { drawCardAhead } from '../card'
import { MONTHS, fmtDate, fmtNum, type YearData } from '../data'
import { addDays, dayOfYear } from '../sim'
import { CROWN_T, buildHighlights, finaleOf, openingOf, skyOf, type Anchor, type Highlight } from '../highlights'
import { DWELL, EDGE, OPEN, pace, shown } from '../pace'
import { iconURL } from '../icons'
import { buildTree, FAM, type Leaf, type TreeModel } from '../tree/model'
import { drawTree, fitBox, toPx, toTree, treeView, type DrawOpts, type View } from '../tree/draw'
import { climbView, leafPx, nearSpec, zoomBetween } from '../tree/camera'
import { fallen, fallOf, shedOf, SPRAY, turnFam, turnOf } from '../tree/paint'
import { famCss } from '../tree/sprites'
import { critterAt, hitCritter } from '../tree/critters'
import { ART, type Art } from '../tree/painters'
import { birdGone, bloomGone } from '../tree/life'
import { atRest, jumpNext, keepOut as roomKeep, pin, seen, where } from '../tree/room'
import { drawBack, drawFront, drawGround, palette, type SceneOpts } from '../tree/scene'
import { Governor, Meter, clear, fitCanvas, grainTile } from '../tree/stage'
import { Fx } from '../tree/fx'
import { CLEAR, WEATHER, gapAt, kindOf, weatherAt, type Weather, type WeatherKind } from '../tree/weather'
import { sfx, ambience, stopAmbience } from '../sfx'
import { covered, lastMeadow } from './Backdrop'
import { SoundToggle } from './SoundToggle'

const dateOf = (year: number, t: number) => addDays(`${year}-01-01`, Math.floor(t))
const PLANT_SECONDS = 3.4
/** How tightly the year follows the scroll (rad/s): about 0.4 s to settle after a wheel step. */
const SPRING = 10
/** How closely the camera keeps to its path (per second): close, so a fast scroll never leaves the growth off screen. */
const FOLLOW = 12
/** How quickly the camera eases over to a highlight's subject, and back (per second); how far it goes is set by the scroll. */
const LEAN = 10
/** The fastest the camera's lean moves (px per second): a subject that appears never whips the view over. */
const LEAN_MAX = 600
/** The finale's pull-back from the top of the crown to the whole tree, and the way back in, in seconds. */
const PULL_BACK = 2.8, PULL_IN = 1.3
/** How long the scroll is still before it settles onto a highlight it stopped part-way into (ms): a
 *  wheel or trackpad pauses between strokes, a lifted finger has finished. */
const IDLE = 350, IDLE_TOUCH = 200
/** How much of the camera's climb the far scenery follows. */
const FAR = 0.12
const easeSine = (u: number) => (1 - Math.cos(Math.PI * u)) / 2
const smooth = (a: number, b: number, x: number) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u) }
const wideOf = (W: number) => W > 900

/** How far (screens) the scroll can be nudged off a stop and still spring back to it. */
const NUDGE = 0.08
/** The places the story rests (screens): the opening, the middle of each highlight, the finale. */
const stopsOf = (at: number[], end: number) => [0, ...at.map((a) => a + DWELL / 2), end]
/** Where the scroll should go when it comes to rest at p (screens), last moving `dir`: back to the
 *  stop it was only nudged off, or else on to the next stop that way. Each swipe, flick or wheel
 *  notch is one step through the story, and the year grows on the way; null where it is already
 *  resting on a stop. */
function settleTo(stops: number[], p: number, dir: number): number | null {
  let k = 0
  for (let i = 1; i < stops.length; i++) if (Math.abs(stops[i] - p) < Math.abs(stops[k] - p)) k = i
  const d = p - stops[k]
  if (Math.abs(d) <= NUDGE) return Math.abs(d) > 0.004 ? stops[k] : null
  return dir >= 0 ? stops.find((x) => x > p + 0.004) ?? null : [...stops].reverse().find((x) => x < p - 0.004) ?? null
}
/** At the finale, a step on (a tap, Space, the wheel) has nowhere to go: the share button bobs to say where next. */
function pokeCta() {
  const b = [...document.querySelectorAll<HTMLElement>('.hl.fin .hl-cta')].find((x) => x.offsetParent)
  // (a hop and a glow big enough to see from across the screen: this is where the story goes on)
  b?.animate([
    { transform: 'none', offset: 0 },
    { transform: 'translateY(-11px) scale(1.08)', boxShadow: '0 0 0 9px rgba(255, 214, 120, .36), 0 10px 30px rgba(255, 170, 60, .6)', offset: 0.3 },
    { transform: 'translateY(0) scale(.98)', offset: 0.55 },
    { transform: 'translateY(-4px) scale(1.03)', boxShadow: '0 0 0 5px rgba(255, 214, 120, .2)', offset: 0.75 },
    { transform: 'none', offset: 1 },
  ], { duration: 820, easing: 'ease-in-out' })
}
/** Where a month on the bar goes: the first highlight in it, else the month itself (a click always lands in the month
    it names; the next step goes on to the next moment). */
function monthTo(at: number[], p: number, p2: number) {
  const inside = at.find((a) => a >= p - 0.03 && a < p2)
  return inside !== undefined ? inside + DWELL / 2 : p + 0.004
}

/** The things on the tree a highlight is about (room.ts keys), newest last. */
function keysOf(m: TreeModel, a: Anchor): object[] {
  if (a.kind === 'fruit') return m.fruit ? [m.fruit] : []
  if (a.kind === 'bird') return m.birds[a.idx] ? [m.birds[a.idx]] : []
  if (a.kind === 'flowers') return a.idx.map((i) => m.flowers[i]).filter(Boolean).sort((x, y) => x.t - y.t)
  return [a.c]
}
/** Where those were drawn last frame (px): round the newest and those close to it. */
function drawnAt(keys: object[]): { x: number; y: number; r: number } | null {
  const ps = keys.map((k) => where(k)).filter((x): x is { x: number; y: number; r: number } => !!x)
  if (!ps.length) return null
  const last = ps[ps.length - 1]
  const near = ps.filter((p) => Math.hypot(p.x - last.x, p.y - last.y) < Math.max(60, last.r * 5))
  const x = near.reduce((a, p) => a + p.x, 0) / near.length, y = near.reduce((a, p) => a + p.y, 0) / near.length
  return { x, y, r: Math.max(...near.map((p) => Math.hypot(p.x - x, p.y - y) + p.r)) }
}

interface Tip { x: number; y: number; kicker: string; title: string; quote?: string; /** a flower's season, for its petals */ petal?: number }

/** How strong the veil over the stage gets for each weather (index.css .veil). */
const VEIL: Record<WeatherKind, number> = { snow: 0.55, rain: 0.7, dry: 0.7, fog: 0.6 }

/** A glide runs in story distance (Warp), not in scroll: it starts at vw (story units a second), comes to rest at w1,
 *  and `h` is the screen's height in px. */
type Glide = { from: number; to: number; at: number; dur: number; jump: boolean; w0: number; w1: number; vw: number; h: number; warp: Warp }
/**
 * Story distance along the scroll: a screen where the year moves counts in full, a screen where it stands still (the
 * opening, a highlight's stop) counts for little. A glide eases in this distance, so its time goes to the year growing,
 * not to crossing the stops: the year no longer races through in a short burst in the middle of a slow glide.
 */
interface Warp { W: (p: number) => number; P: (w: number) => number; slope: (p: number) => number }
function warpOf(at: number[]): Warp {
  const ps = [0], ws = [0]
  let p = 0, w = 0
  for (const [a, b] of [[0, OPEN], ...at.map((x) => [x, x + DWELL])]) {
    if (a > p) { w += a - p; p = a; ps.push(p); ws.push(w) }
    if (b > p) { w += (b - p) * STILL; p = b; ps.push(p); ws.push(w) }
  }
  const seg = (xs: number[], x: number) => { let i = 0; while (i < xs.length - 2 && x > xs[i + 1]) i++; return i }
  const W = (q: number) => {
    if (q >= ps[ps.length - 1]) return ws[ws.length - 1] + (q - ps[ps.length - 1])
    const i = seg(ps, q), d = ps[i + 1] - ps[i]
    return d > 0 ? ws[i] + ((ws[i + 1] - ws[i]) * (q - ps[i])) / d : ws[i]
  }
  const P = (x: number) => {
    if (x >= ws[ws.length - 1]) return ps[ps.length - 1] + (x - ws[ws.length - 1])
    const i = seg(ws, x), d = ws[i + 1] - ws[i]
    return d > 0 ? ps[i] + ((ps[i + 1] - ps[i]) * (x - ws[i])) / d : ps[i]
  }
  const slope = (q: number) => {
    if (q >= ps[ps.length - 1]) return 1
    const i = seg(ps, q), d = ps[i + 1] - ps[i]
    return d > 0 ? (ws[i + 1] - ws[i]) / d : 1
  }
  return { W, P, slope }
}
/** How much a screen of scroll where the year stands still counts in a glide's distance. */
const STILL = 0.2
/** A glide's story distance at u (0..1). */
const glideW = (g: Glide, u: number) => g.w0 + (g.w1 - g.w0) * (3 * u * u - 2 * u * u * u) + g.vw * g.dur * (u - 2 * u * u + u * u * u)
/** A glide's scroll position (px) at u (0..1). */
const glideAt = (g: Glide, u: number) => g.warp.P(glideW(g, u)) * g.h
/** Its speed now, px per second. */
function glideSpeed(g: Glide, now: number) {
  const u = Math.max(0, Math.min(1, (now - g.at) / 1000 / g.dur))
  const vw = ((g.w1 - g.w0) * (6 * u - 6 * u * u)) / g.dur + g.vw * (1 - 4 * u + 3 * u * u)
  return (vw / Math.max(0.05, g.warp.slope(glideAt(g, u) / g.h))) * g.h
}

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

/** What a click on a highlight's own subject, inside its ring, says: that thing, never a leaf in front of it or behind. */
function anchorTip(m: TreeModel, a: Anchor, t: number): Omit<Tip, 'x' | 'y'> | null {
  if (a.kind === 'fruit') return m.fruit ? { kicker: fmtDate(m.fruit.date), title: `The golden day: ${fmtNum(m.fruit.n)} commits` } : null
  if (a.kind === 'bird') { const b = m.birds[a.idx]; return b ? { kicker: fmtDate(b.date), title: `${b.name} arrives` } : null }
  if (a.kind === 'flowers') {
    const live = a.idx.filter((i) => t >= m.flowers[i].t)
    if (!live.length) return null
    const f = m.flowers[live.reduce((x, i) => (m.flowers[i].t > m.flowers[x].t ? i : x), live[0])]
    return { kicker: fmtDate(f.date), title: `Released ${f.label}`, petal: f.s }
  }
  return { kicker: a.c.kicker, title: a.c.title, quote: a.c.quote }
}

/** Where a highlight's subject is on screen right now, and how big a halo it wants (px), if it is drawn. */
function subjectAt(m: TreeModel, a: Anchor, t: number, v: View, cr: number, ahead = false): { x: number; y: number; r: number } | null {
  // (`ahead`: on the glide to it, before its day, where it will be: the lean comes on with the glide, not after it)
  if (ahead) t = Math.max(t, anchorT(m, a))
  if (a.kind === 'fruit') {
    if (!m.fruit || t < m.fruit.t) return null
    const [x, y] = toPx(v, m.fruit.x, m.fruit.y)
    return { x, y, r: cr * 0.42 }
  }
  if (a.kind === 'bird') {
    const b = m.birds[a.idx]
    if (!b || t < b.t || (!ahead && birdGone(a.idx))) return null
    const [x, y] = toPx(v, b.x, b.y)
    return { x, y: y - cr * 0.4, r: cr * 0.72 }
  }
  if (a.kind === 'flowers') {
    // (round the newest blossom and those close to it: a release spree can open on two branches at once)
    const live = a.idx.filter((i) => t >= m.flowers[i].t && (ahead || !bloomGone(i)))
    if (!live.length) return null
    const last = live.reduce((x, i) => (m.flowers[i].t > m.flowers[x].t ? i : x), live[0])
    const [lx, ly] = toPx(v, m.flowers[last].x, m.flowers[last].y)
    const ps = live.map((i) => toPx(v, m.flowers[i].x, m.flowers[i].y)).filter((p) => Math.hypot(p[0] - lx, p[1] - ly) < cr * 1.6)
    const x = ps.reduce((s, p) => s + p[0], 0) / ps.length, y = ps.reduce((s, p) => s + p[1], 0) / ps.length
    return { x, y, r: Math.max(cr * 0.5, ...ps.map((p) => Math.hypot(p[0] - x, p[1] - y) + cr * 0.34)) }
  }
  const c = a.c
  if (t < c.t) return null
  const [wx, wy] = critterAt(m, c, t)
  const [x, y] = toPx(v, wx, wy)
  const art = (ART as Record<string, Art>)[c.kind] ?? { w: 100, h: 100, ay: 0 }
  return { x, y: y - (art.ay ?? 0) * cr / 120, r: (Math.max(art.w, art.h) * cr / 120) * 0.6 }
}

/** The day the thing a highlight is about first shows. */
function anchorT(m: TreeModel, a: Anchor): number {
  if (a.kind === 'fruit') return m.fruit?.t ?? -Infinity
  if (a.kind === 'bird') return m.birds[a.idx]?.t ?? -Infinity
  if (a.kind === 'flowers') return a.idx.reduce((x, i) => Math.min(x, m.flowers[i]?.t ?? Infinity), Infinity)
  return a.c.t
}
/** The colour of a leaf on day t, as the crown is painted (draw.ts famOf): lime when new, turned in the autumn. */
function leafCss(m: TreeModel, l: Leaf, t: number) {
  const gs = m.style.greens
  let fam = gs[Math.floor(l.h1 * gs.length)] ?? FAM.green
  const age = t - l.t
  if (age < 9 && m.style.kind !== 'evergreen') fam = age < 4 ? FAM.lime : l.h1 < 0.5 ? FAM.lime : fam
  const tf = turnFam(m, turnOf(m, t), l.by, l.h1, l.h2)
  return famCss(tf >= 0 ? tf : fam)
}

/** The light on the thing a highlight is about: a bright rim with a faint pool inside (none on the fruit: it glows itself). */
function drawHalo(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, peak: boolean, pale = 0) {
  if (a <= 0.01) return
  g.save()
  // (on a pale sky a cream rim alone is lost: a thin dark line inside it holds the ring)
  if (pale > 0.01) { g.strokeStyle = `rgba(34,40,78,${0.34 * pale * a})`; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r * 0.93, 0, Math.PI * 2); g.stroke() }
  const pool = g.createRadialGradient(x, y, 0, x, y, r * 1.5)
  const inner = peak ? 0 : 0.09
  pool.addColorStop(0, `rgba(255,232,180,${inner * a})`); pool.addColorStop(0.8 / 1.5, `rgba(255,232,180,${inner * 0.4 * a})`)
  pool.addColorStop(0.97 / 1.5, `rgba(255,236,190,${0.5 * a})`); pool.addColorStop(1 / 1.5, `rgba(255,244,214,${0.92 * a})`)
  pool.addColorStop(1.05 / 1.5, `rgba(255,226,160,${0.42 * a})`); pool.addColorStop(1.22 / 1.5, `rgba(255,214,140,${0.14 * a})`); pool.addColorStop(1, 'rgba(255,214,140,0)')
  g.fillStyle = pool; g.beginPath(); g.arc(x, y, r * 1.5, 0, Math.PI * 2); g.fill()
  g.restore()
}

/** The burst behind the golden fruit, painted once: a warm glow and 24 soft rays. */
let burstSprite: HTMLCanvasElement | null = null
function burstOf() {
  if (burstSprite) return burstSprite
  const N = 512, c = document.createElement('canvas'), g = c.getContext('2d')!, m = N / 2
  c.width = c.height = N
  const glow = g.createRadialGradient(m, m, 0, m, m, m)
  glow.addColorStop(0, 'rgba(255,224,140,0.5)'); glow.addColorStop(0.1, 'rgba(255,196,90,0.24)')
  glow.addColorStop(0.32, 'rgba(255,170,60,0.08)'); glow.addColorStop(0.64, 'rgba(255,170,60,0.025)'); glow.addColorStop(1, 'rgba(255,170,60,0)')
  g.fillStyle = glow; g.fillRect(0, 0, N, N)
  const ray = g.createRadialGradient(m, m, m * 0.05, m, m, m)
  ray.addColorStop(0, 'rgba(255,232,170,0)'); ray.addColorStop(0.1, 'rgba(255,232,170,0.2)'); ray.addColorStop(0.45, 'rgba(255,232,170,0.07)'); ray.addColorStop(1, 'rgba(255,232,170,0)')
  g.fillStyle = ray
  // (soft shafts of light, not a badge's hard spokes: each ray is a few nested wedges, faint at its edges; uneven, so
  // no two look alike)
  for (let i = 0; i < 14; i++) {
    const th = (i / 14) * Math.PI * 2 + Math.sin(i * 7.3) * 0.12, w0 = 0.035 + 0.025 * (0.5 + 0.5 * Math.sin(i * 3.1))
    for (let k = 1; k <= 5; k++) { const w = (w0 * k) / 5; g.globalAlpha = 0.3; g.beginPath(); g.moveTo(m, m); g.arc(m, m, m * (0.75 + 0.25 * Math.cos(i * 1.7)), th - w, th + w); g.closePath(); g.fill() }
  }
  g.globalAlpha = 1
  burstSprite = c
  return c
}
/** The year's peak: the burst, turning slowly, drawn before the tree so the light is behind the branches. */
function drawBurst(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, time: number, H: number) {
  const R = Math.min(r * 9, H * 0.5)
  g.save()
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, a)
  g.translate(x, y); g.rotate(time * 0.05)
  g.drawImage(burstOf(), -R, -R, R * 2, R * 2)
  g.restore()
}

/** The colours behind the type ("r, g, b"): the sky's own colour in shade for the fade behind the words
 *  (darker the brighter the sky, so cream type always reads), a deep one for the shade under the month
 *  bar, and how dense the fade is. */
function skyShade(t: number) {
  const p = palette(t)
  const c = p.top.map((v, i) => v * 0.55 + p.mid[i] * 0.45)
  const lum = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255
  const k = Math.max(0.36, Math.min(0.66, 88 / Math.max(1, ...c)))
  const sc = c.map((v) => Math.round(v * k)).join(', ')
  // the deep one: the sky's hue, dark, never grey
  const [r, g, b] = c.map((v) => v / 255)
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  const sat = d ? d / (1 - Math.abs(mx + mn - 1)) : 0
  const H = sat < 0.12 ? 250 : Math.max(205, Math.min(275, h)), S = Math.max(0.46, Math.min(0.6, sat)), L = 0.16
  const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs(((H / 60) % 2) - 1)), M = L - C / 2
  const [a, bb, cc] = H < 60 ? [C, X, 0] : H < 120 ? [X, C, 0] : H < 180 ? [0, C, X] : H < 240 ? [0, X, C] : H < 300 ? [X, 0, C] : [C, 0, X]
  return { sc, sd: [a, bb, cc].map((v) => Math.round((v + M) * 255)).join(', '), fa: Math.max(0.64, Math.min(0.84, 0.56 + lum * 0.4)) }
}

/** The year grows as a tree while you scroll. The seed is planted first; then the year plays, and
 *  stops at each of its highlights, which are set on the scene beside the thing they are about. */
export function Grow() {
  const data = useGame((s) => s.data)!
  const finishRun = useGame((s) => s.finishRun)
  const toHome = useGame((s) => s.toHome)
  // (on the way to the start screen, or under the share screen as it comes up: the words and bars go first)
  const gone = useGame((s) => s.exiting || s.phase !== 'play')
  // (on the way to the start screen the picture keeps its shade, so it doesn't brighten; the meadow covers it)
  const homebound = useGame((s) => s.exiting || s.phase === 'home')
  const model = useMemo(() => buildTree(data), [data])
  const span = Math.max(1, model.end - model.start)
  const hs = useMemo(() => buildHighlights(data, model), [data, model])
  const pc = useMemo(() => pace(model, hs), [model, hs])
  const opening = useMemo(() => openingOf(data), [data])
  const fin = useMemo(() => finaleOf(data, model), [data, model])
  const maxDay = useMemo(() => Math.max(1, ...Object.values(data.days)), [data])
  const frac = (t: number) => (t - model.start) / span
  // the month bar's dots: where each highlight falls, nudged apart where two would touch
  const [barW, setBarW] = useState(() => Math.min(window.innerWidth * 0.94, 900) - 36)
  useEffect(() => { const on = () => setBarW(Math.min(window.innerWidth * 0.94, 900) - 36); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on) }, [])
  const dots = useMemo(() => {
    const gap = Math.max(1.6, (20 / Math.max(200, barW)) * 100)
    const xs = hs.map((x) => Math.max(0, Math.min(100, ((x.t - model.start) / span) * 100)))
    for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + gap)
    for (let i = xs.length - 1; i >= 0; i--) xs[i] = Math.min(xs[i], 100 - (xs.length - 1 - i) * gap)
    return xs
  }, [hs, model, span, barW])
  const scroller = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const sky = useRef<HTMLCanvasElement>(null)
  const veil = useRef<HTMLDivElement>(null)
  const fogbank = useRef<HTMLDivElement>(null)
  const barFill = useRef<HTMLElement>(null)
  const barSeed = useRef<HTMLElement>(null)
  const hudDate = useRef<HTMLElement>(null)
  const hudSub = useRef<HTMLSpanElement>(null)
  const st = useRef({ t: model.start, p: 0, target: 0, plant: 0, view: null as View | null, cam: null as View | null, camW: 0, camH: 0, tween: null as { from: View; at: number; dur: number; ease: (u: number) => number } | null, glide: null as Glide | null, dir: 1, hold: 0, lowWait: false, sub: null as { x: number; y: number; r: number } | null, text: null as { x0: number; y0: number; x1: number; y1: number } | null, finAt: 0, lastDay: -1, endAt: 0, quietWas: 0, gust: 0, lastT: model.start, fx: new Fx(), shook: 0, finWas: false, v: 0, twig: 0, act: -1, lean: { x: 0, y: 0 }, halo: 0, keep: { x0: 0, x1: 0, y0: 0, y1: 0 }, leave: null as { i: number; at: number; dir: number } | null, vis: 0, tap: null as { x: number; y: number; at: number } | null, holdQ: 1, holdSky: 1, wideWas: false, resumed: false, pv: 0, catch: null as { p: number; until: number } | null, restAt: 0, lastInput: 0, wxs: { ...CLEAR } as Weather, wxv: { quiet: 0, snow: 0, rain: 0, dry: 0, fog: 0, cold: 0, bow: 0 }, finSky: 0, seedFrom: null as { x: number; y: number } | null, bornAt: 0, baseX: null as number | null, queued: 0, glideX: null as { from: number; to: number } | null, jumped: 0, dissolveAt: 0, touching: false, finOff: 0, going: null as number | null, clampTop: -1, ringA: 0, subWas: null as { x: number; y: number } | null, still: 0, leanV: { x: 0, y: 0 }, wheelAt: 0, wheelGap: 30, firstAt: 0, unveilWait: false, hurry: false, lastTap: 0, hoverAt: 0, openBand: null as { y0: number; y1: number } | null, unveilJump: 0, snapLean: false, subMix: 0, fruitDue: false, flashAt: 0, goUntil: 0, holdLevel: 0, leanGap: 0, ovs: 0, actAt: 0, holdN: 0, shookAt: 0, camV: [0, 0, 0] })
  // (where to open: a link with &at=N or &at=end, or back from the share card at the finale)
  const [resume] = useState<number | 'end' | null>(() => {
    const r = useGame.getState().resume
    if (r !== false) { useGame.setState({ resume: false }); return r === true ? 'end' : r }
    const u = new URL(location.href), a = u.searchParams.get('at')
    // (once: a replay starts from the seed)
    if (a !== null) { u.searchParams.delete('at'); history.replaceState(history.state, '', u) }
    return a === 'end' ? 'end' : a !== null && /^\d+$/.test(a) ? +a : null
  })
  // (back at the finale, it is simply there: the name, its sky, no month bar coming and going)
  const [ended, setEnded] = useState(resume === 'end')
  const [quick, setQuick] = useState<0 | 1 | 2>(resume === 'end' ? 1 : 0)
  const [leaving, setLeaving] = useState(false)
  // (back from the share card the finale is simply there, words and all, as it was left; once the scroll goes back into the year it plays as usual)
  const [held, setHeld] = useState(resume === 'end')
  // (a second after the finale lands, before its button is up, the share card is drawn ahead in a quiet moment, so it
  // is there the moment it is asked for)
  useEffect(() => {
    if (!ended) return
    let idle = 0
    // (after the pull-back has settled: on a slow machine drawing the card is a long frame, so not while the camera moves)
    const id = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(() => void drawCardAhead(data), { timeout: 2500 })
      else void drawCardAhead(data)
    }, 2600)
    return () => { clearTimeout(id); if (idle) window.cancelIdleCallback(idle) }
  }, [ended, data])
  // (the story dissolves in from the sky of the screen before it, never from a flat colour)
  const unveil = useMemo(() => { const p = palette(useGame.getState().veilT), c = (x: number[]) => `rgb(${x.map(Math.round).join(',')})`; return `linear-gradient(180deg, ${c(p.top)} 0%, ${c(p.mid)} 52%, ${c(p.horizon)} 78%, ${c(p.hill)} 100%)` }, [])
  const unveilRef = useRef<HTMLCanvasElement>(null)
  // (the screen before's last frame, if there was one a moment ago: the meadow and its hills stay put while the tree screen fades up through them)
  useLayoutEffect(() => {
    const k = lastMeadow.c, u = unveilRef.current
    // (the veil, or the screen before's last frame, stays fully up until the tree's first frame is drawn under it:
    // it never fades to an empty sky, and the seed's moment on the old spot starts when it can be seen)
    if (u && performance.now() < covered.until) { covered.until = 0; u.style.animation = 'none'; u.style.opacity = '0'; st.current.unveilWait = true; return }
    if (u) { u.style.animation = 'none'; u.style.opacity = '1'; st.current.unveilWait = true }
    if (!k || !u || performance.now() - lastMeadow.at > 4000) return
    u.width = k.width; u.height = k.height
    u.getContext('2d')!.drawImage(k, 0, 0)
    st.current.seedFrom = lastMeadow.seed; st.current.bornAt = performance.now()
    lastMeadow.c = null; lastMeadow.seed = null
  }, [])
  useEffect(() => { counted.clear(); scroller.current?.focus({ preventScroll: true }) }, [])
  // (the finale's words fade out when the scroll goes back into the year, rather than vanish)
  const [finShown, setFinShown] = useState(resume === 'end')
  useEffect(() => {
    if (ended) { setFinShown(true); return }
    const id = window.setTimeout(() => setFinShown(false), 450)
    return () => clearTimeout(id)
  }, [ended])
  // (the finale shown as it was left keeps its words still until they have faded away: letting go of that sooner
  // would replay their rise from nothing, a cut)
  useEffect(() => { if (!finShown) setHeld(false) }, [finShown])
  const [t, setT] = useState(model.start)
  const [act, setAct] = useState(-1)
  // (which moment's words are actually on the page: the words fade in only once they are the right ones)
  const actShown = useRef(-1)
  useLayoutEffect(() => { actShown.current = act }, [act])
  // (the moment on screen goes into this page's history entry, so Back, Forward or a reload reopen it here,
  // with its day, so a reload opens on that moment's sky while the year loads)
  const visited = useRef(false), atOpening = t <= model.start + 0.5
  useEffect(() => {
    if (useGame.getState().phase !== 'play' || !history.state?.story) return
    if (!ended && act < 0) {
      // (between moments the last one stays the place; back at the opening, the page opens from the seed again)
      if (visited.current && atOpening && history.state.at !== undefined) { const { at: _a, day: _d, ...rest } = history.state; void _a; void _d; history.replaceState(rest, '', location.href) }
      return
    }
    visited.current = true
    const at = ended ? 'end' : act, day = Math.round(ended ? model.end : hs[act].t)
    if (history.state.at !== at || history.state.day !== day) history.replaceState({ ...history.state, at, day }, '', location.href)
  }, [act, ended, atOpening, model, hs])
  const [planted, setPlanted] = useState(false)
  const [tip, setTip] = useState<Tip | null>(null)
  // (the tip re-renders only when it shows something else; following the pointer, it is only moved)
  const tipEl = useRef<HTMLDivElement>(null), tipKey = useRef('')
  const showTip = useCallback((h: Omit<Tip, 'x' | 'y'> | null, x: number, y: number) => {
    const key = h ? `${h.kicker}|${h.title}|${h.quote ?? ''}` : ''
    if (key === tipKey.current) {
      const el = tipEl.current
      if (el) { const p = tipAt(x, y); el.style.left = `${p.left}px`; el.style.top = `${p.top}px`; el.style.translate = p.tr }
      return
    }
    tipKey.current = key
    setTip(h ? { ...h, x, y } : null)
  }, [])
  const hideTip = useCallback(() => showTip(null, 0, 0), [showTip])
  /** Where a tip goes: beside the thing clicked (right of it, else left), never on it, on a highlight's words or off the
   *  screen; with no room beside it, above it (below, near the top). */
  function tipAt(x: number, y: number) {
    const tx = st.current.text, Wd = window.innerWidth, w = 290, th = 120, gap = 26
    // (a click inside a highlight's ring: the tip goes beside the ring, not on the creature in it; and a click near it
    // never puts the tip over the ring either)
    const sb = st.current.sub, inRing = !!sb && Math.hypot(x - sb.x, y - sb.y) < sb.r
    const ax0 = inRing ? sb!.x - sb!.r + 10 : x, ax1 = inRing ? sb!.x + sb!.r - 10 : x
    const offRing = (l: number, t: number) => !sb || sb.x + sb.r < l || sb.x - sb.r > l + w || sb.y + sb.r < t || sb.y - sb.r > t + th
    const clear = (l: number, t: number) => l >= 8 && l + w <= Wd - 8 && (!tx || l + w < tx.x0 - 8 || l > tx.x1 + 8) && offRing(l, t)
    const top = Math.max(8, Math.min(window.innerHeight - 170, y - 56))
    if (clear(ax1 + gap, top)) return { left: ax1 + gap, top, tr: '0 0' }
    if (clear(ax0 - gap - w, top)) return { left: ax0 - gap, top, tr: '-100% 0' }
    // (a click by the ring: beside the ring, at the click's height, before above or below it)
    if (sb && !inRing) {
      const lx = Math.min(x, sb.x - sb.r) - gap - w, rx = Math.max(x, sb.x + sb.r) + gap
      if (clear(lx, top)) return { left: lx, top, tr: '0 0' }
      if (clear(rx, top)) return { left: rx, top, tr: '0 0' }
    }
    // (no room beside it: above it, or below, across where it fits; past the ring if the click was by it)
    const left = Math.max(8, Math.min(Wd - w - 8, x - w / 2))
    const up = Math.min(y, sb && !offRing(left, y - gap - th) ? sb.y - sb.r : y) - gap, down = Math.max(y, sb && !offRing(left, y + gap) ? sb.y + sb.r : y) + gap
    return up - th > 8 ? { left, top: up, tr: '0 -100%' } : { left, top: down, tr: '0 0' }
  }
  const [lowFx, setLowFx] = useState(false)
  const stepRef = useRef<(dir: number) => void>(() => {})

  /** Carry the scroll to p (screens) over a moment, as the loop's own animation; `jump` passes over
   *  the highlights on the way without showing them. A wheel, a touch or a key stops it. */
  const warp = useMemo(() => warpOf(pc.at), [pc])
  /** `launch`: set off at this share of the glide's average speed (from rest). */
  const glideTo = useCallback((p: number, jump: boolean, dur?: number, vStart = 0, launch = 0) => {
    const el = scroller.current, s = st.current
    if (!el) return
    const H = Math.max(1, el.clientHeight), from = s.glide ? s.target * H : el.scrollTop, to = Math.max(0, Math.min(el.scrollHeight - H, p * H))
    const dp = Math.abs(to - from) / H
    s.lastInput = performance.now()
    if (dp < 0.002) return
    // (a long jump, a month far off, Home, End: the picture dissolves to the place, rather than fast-forwarding the year)
    const u = unveilRef.current
    if (jump && dp > 1.1 && u && s.plant >= 1) {
      const c = canvas.current, sc = sky.current
      // (a second jump before the first has begun to dissolve keeps the picture that was on screen)
      if (c && sc && c.width && sc.width && !s.unveilJump) {
        u.width = c.width; u.height = c.height
        const ug = u.getContext('2d')!
        ug.drawImage(sc, 0, 0, u.width, u.height); ug.drawImage(c, 0, 0)
        // (under the words, the bars and the film over the picture: only the picture dissolves, the screen's furniture
        // stays put, and the old words fade on their own)
        u.style.zIndex = 'auto'
        // (held whole until the new place has been drawn under it and the old words have begun to go: the dissolve's
        // half second is all dissolve, however long that first frame takes)
        u.style.animation = 'none'; u.style.opacity = '1'
      }
      const now = performance.now()
      s.unveilJump = s.unveilJump || (c && sc && c.width && sc.width ? now : 0)
      s.glide = null; s.catch = null; s.going = null
      // (the words that were up fade over a quarter second on top of the dissolving picture; the finale's too, from
      // the press, not from the first frame of the new place)
      s.leave = s.act >= 0 ? { i: s.act, at: now, dir: Math.sign(to - from) } : null
      if (s.finWas && to < el.scrollHeight - H - 2) stage.current?.querySelectorAll('.hl.fin, .hl-fade.fv, .fin-moon').forEach((n) => n.classList.add('out'))
      el.scrollTop = to; s.target = s.p = to / H; s.v = 0; s.restAt = to / H
      s.cam = null; s.tween = null; s.jumped = 3; s.dissolveAt = now; s.dir = Math.sign(to - from) || 1
      s.halo = 0; s.ringA = 0; s.lean.x = s.lean.y = 0; s.leanV.x = s.leanV.y = 0; s.finSky = 0; s.queued = 0
      // (the camera lands where it will rest, leaned clear of the words: no slide across once the picture is there)
      s.baseX = null; s.snapLean = true; s.subMix = 0; s.holdN = 0
      jumpNext()
      // (the finale's lanterns don't follow a jump back into the year)
      if (to < el.scrollHeight - H - 2) s.fx.ps = s.fx.ps.filter((q) => q.kind !== 'lantern')
      return
    }
    const w0 = warp.W(from / H), w1 = warp.W(to / H), D = Math.abs(w1 - w0)
    // (as long as the story distance asks: brisk and fluid across a month, up to ~1.75 s for a long jump)
    const now = performance.now(), g0 = s.glide, T = dur ?? Math.min(1.75, 0.72 + 0.8 * D)
    // (a glide started while another runs carries on at that one's speed, so a second key press never
    // stalls it; one that turns back starts from rest, and none sets off faster than it can stop)
    const v0 = g0 ? glideSpeed(g0, now) : vStart
    let vw = (v0 / H) * warp.slope(from / H)
    // (from rest on a highlight the first part of the way is its own dwell, where the year stands still: so it
    // sets off at once through that, and the tree starts growing as the words fade, not half a second later)
    const P0 = from / H
    if (!g0 && Math.abs(v0) < 1 && pc.at.some((a) => P0 >= a - 0.02 && P0 <= a + DWELL + 0.02)) vw = Math.sign(w1 - w0) * 1.1 * D / T
    if (!g0 && launch) vw = Math.sign(w1 - w0) * launch * D / T
    if (Math.sign(vw) !== Math.sign(w1 - w0)) vw = 0
    else vw = Math.sign(vw) * Math.min(Math.abs(vw), (2.5 * D) / T)
    s.glide = { from, to, at: now, dur: T, jump: jump && dp > 1.1, w0, w1, vw, h: H, warp }
    // the highlight being left fades over a quarter second, and stays gone while the scroll carries on away
    const i = s.act
    if (i >= 0) {
      const P = to / H
      if (P >= pc.at[i] - 0.03 && P <= pc.at[i] + DWELL + 0.03) s.leave = null
      else if (!s.leave || s.leave.i !== i) s.leave = { i, at: now, dir: Math.sign(to - from) }
    }
  }, [pc, model, warp])

  // read the scroll, in screens. When it comes to rest it goes on to the next stop (a highlight, or
  // the finale), or back to the one it was only nudged off: every gesture is one step of the story.
  useEffect(() => {
    const el = scroller.current!, s = st.current
    const stops = stopsOf(pc.at, pc.length)
    let idle = 0, lastTop = el.scrollTop, touching = false, wheelAt = 0
    const H = () => Math.max(1, el.clientHeight)
    const settle = () => {
      if (s.glide || touching) return
      let q = el.scrollTop / H()
      // (a swipe made while a glide was still under way counts on from where that glide was going; a finger
      // that only rested on the screen lets it carry on there)
      const g = s.going
      if (g !== null) {
        s.going = null
        if (goingTouch && Math.abs(el.scrollTop - downTop) < H() * 0.02) { glideTo(g, false); return }
        if (s.dir > 0 && g > q - NUDGE) q = Math.max(q, g + NUDGE + 0.01)
        if (s.dir < 0 && g < q + NUDGE) q = Math.min(q, g - NUDGE - 0.01)
      }
      // (where a glide set it down between moments, a month with none, it stays)
      if (Math.abs(q - s.restAt) < 0.006) return
      const to = settleTo(stops, q, s.dir)
      if (to !== null) glideTo(to, false, undefined, s.v * H())
    }
    let wait = IDLE
    const later = () => { clearTimeout(idle); idle = window.setTimeout(settle, wait) }
    const onScroll = () => {
      const now = performance.now()
      // (a wheel that runs on past a stop is held there until the gesture is over: a fast spin never skips a highlight)
      // (and the browser's own smooth scrolling that trails the last notch is held too: only a fresh turn of the wheel lets go)
      if (s.catch && !s.glide) {
        if (now < s.catch.until + 1200) { el.scrollTop = s.catch.p * H(); s.target = s.catch.p; lastTop = el.scrollTop; return }
        s.catch = null
      }
      const top = el.scrollTop, q0 = lastTop / H(), q1 = top / H()
      // (the scroll held at the opening while the seed is planted: not the visitor turning back)
      if (s.clampTop >= 0 && Math.abs(top - s.clampTop) < 2) { lastTop = top; s.target = q1; s.clampTop = -1; return }
      s.target = q1
      if (Math.abs(top - lastTop) > 0.5) s.dir = top > lastTop ? 1 : -1
      lastTop = top
      hideTip()
      if (!s.glide) {
        s.lastInput = now
        // (turning back into a highlight that was being left brings it back)
        if (s.leave && s.dir !== s.leave.dir) s.leave = null
        if (now - wheelAt < 400 && s.plant >= 1) {
          const m = stops.find((x) => x > 0 && x < pc.length && Math.abs(x - s.restAt) > 0.01 && ((q0 < x - 0.005 && q1 >= x - 0.005) || (q0 > x + 0.005 && q1 <= x + 0.005)))
          if (m !== undefined) { s.catch = { p: m, until: now + 450 }; s.restAt = m; el.scrollTop = m * H(); s.target = m; lastTop = el.scrollTop }
        }
        later()
      }
    }
    // the wheel and the trackpad: each gesture is one step on or back. The browser's own scrolling is not used for
    // them (a trackpad's swipe and the momentum after it would creep the year along, then snap to the moment). A
    // gesture is a run of wheel events without a pause; turning the other way, or a fresh push in the middle of a
    // trackpad's momentum (its deltas swell again after dying down), starts a new one. A new gesture during a glide
    // steps on from where that glide is going, so two deliberate turns are two steps; a spin is one.
    let gest: { dir: number; acc: number; at: number; peak: number; low: number; stepped: boolean; n: number; notchy: boolean } | null = null, gestEnd = 0
    // (a mouse on a Mac sends a slow notch as one small delta, about 4 px, never the 50 px a deliberate trackpad push
    // adds up to: a gesture whose deltas are all a Mac notch's, or one of a few sizeable deltas, that ends without a
    // step is a notch; a trackpad's brush, a couple of pixels, is not)
    const NOTCH = 4.000244140625
    const isNotch = (d: number) => d >= 3.9 && Math.abs(d / NOTCH - Math.round(d / NOTCH)) < 0.001
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return // (a pinch: the page's zoom)
      const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * H() : e.deltaY
      if (Math.abs(e.deltaX) > Math.abs(dy)) return
      e.preventDefault()
      const now = performance.now(), d = Math.abs(dy), dir = Math.sign(dy)
      if (!dir) return
      s.lastInput = now; s.catch = null; s.wheelAt = now
      const discrete = e.deltaMode !== 0 || isNotch(d)
      const fresh = !gest || now - gest.at > 240 || dir !== gest.dir || (d > Math.max(18, gest.low * 3.5) && gest.low < gest.peak * 0.3)
      if (fresh) gest = { dir, acc: 0, at: now, peak: d, low: d, stepped: false, n: 0, notchy: true }
      const g = gest!
      g.at = now; g.acc += d; g.n++
      if (!isNotch(d)) g.notchy = false
      if (d >= g.peak) { g.peak = d; g.low = d } else g.low = Math.min(g.low, d)
      // (while the seed is being planted, a turn of the wheel hurries it along; the opening's words come first)
      if (s.plant < 1) { s.hurry = true; return }
      // (while a glide is already carrying us in the same direction, never stack extra highlights past it:
      // one scroll gesture = one calm step, never launching across half the year)
      if (s.glide && Math.sign(s.glide.to - s.glide.from) === dir) {
        g.stepped = true
        return
      }
      // (a discrete mouse notch steps immediately from rest; a trackpad's run of small deltas once it adds up to a deliberate push)
      if (g.stepped) return
      if (!discrete && g.acc < 30) {
        clearTimeout(gestEnd)
        gestEnd = window.setTimeout(() => {
          if (gest !== g || g.stepped || s.plant < 1 || !(g.notchy || (g.n <= 3 && g.peak >= 8))) return
          g.stepped = true
          stepRef.current(g.dir)
        }, 65)
        return
      }
      clearTimeout(gestEnd)
      g.stepped = true
      stepRef.current(dir)
    }
    let downTop = 0, goingTouch = false, fingerY = NaN, fingerAt = 0
    const fingerDown = (e: TouchEvent) => { fingerY = e.touches.length === 1 ? e.touches[0].clientY : NaN; fingerAt = performance.now() }
    const down = () => {
      touching = true; s.touching = true
      if (s.glide) { const cur = s.target * H(); el.scrollTop = cur; lastTop = cur; s.clampTop = cur }
      s.going = s.glide ? s.glide.to / H() : null; goingTouch = true; downTop = el.scrollTop; s.glide = null; s.catch = null; s.lastInput = performance.now(); clearTimeout(idle); el.style.overflowY = ''
    }
    // (a swipe is one moment on or back, chosen as the finger lifts, from where it started or where a glide under way
    // was going; the glide sets off at once at the finger's speed, and the browser's own fling is stopped so it can't
    // carry past the next moment. A tap is the pointer handler's; a finger that only rested lets a glide carry on.)
    const up = (e: TouchEvent) => {
      touching = false; s.touching = false; s.lastInput = performance.now()
      // (how far the finger went, not the page: the browser only starts to scroll after a few pixels, so a short
      // flick would otherwise count for nothing)
      const ft = e.changedTouches?.[0], fy = ft && !isNaN(fingerY) ? fingerY - ft.clientY : 0
      fingerY = NaN
      // (a quick flick counts from a shorter way than a slow drag)
      const flick = performance.now() - fingerAt < 200 && Math.abs(fy) >= 16
      const moved = flick ? Math.sign(fy) * 40 : Math.abs(fy) > Math.abs(el.scrollTop - downTop) ? fy * 1.2 : el.scrollTop - downTop
      if (s.plant < 1) { if (Math.abs(moved) > 30) s.hurry = true; wait = IDLE_TOUCH; later(); return }
      if (Math.abs(moved) < 36) {
        if (s.going !== null) { const g = s.going; s.going = null; glideTo(g, false, undefined, s.v * H()) }
        else if (Math.abs(moved) > 2) { wait = IDLE_TOUCH; later() }
        return
      }
      const dir = moved > 0 ? 1 : -1, base = s.going ?? downTop / H()
      // (nor one that set off while it was: a slow swipe lifted just after the glide lands is still that second press)
      if (dir > 0 && (performance.now() < s.goUntil || fingerAt < s.goUntil)) { if (s.going !== null) { const g = s.going; s.going = null; glideTo(g, false, undefined, s.v * H()) } return }
      s.going = null; s.dir = dir
      const to = dir > 0 ? stops.find((m) => m > base + 0.04) : [...stops].reverse().find((m) => m < base - 0.04)
      if (to === undefined) { if (dir > 0 && s.finWas) pokeCta(); wait = IDLE_TOUCH; later(); return }
      el.style.overflowY = 'hidden'
      window.setTimeout(() => { el.style.overflowY = '' }, 140)
      clearTimeout(idle)
      glideTo(to, false, undefined, s.v * H())
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('touchstart', down, { passive: true })
    el.addEventListener('touchstart', fingerDown, { passive: true })
    el.addEventListener('touchend', up, { passive: true })
    el.addEventListener('touchcancel', up, { passive: true })
    // keep the place in the year when the screen changes size (a phone turned on its side)
    let h = el.clientHeight
    const ro = new ResizeObserver(() => {
      const nh = el.clientHeight
      if (!nh || Math.abs(nh - h) < 1) return
      // (turned mid-glide: it lands where it was going, a moment and not somewhere between two)
      const q = s.glide ? s.glide.to / h : s.going ?? s.target
      if (s.glide || s.going !== null) s.restAt = q
      h = nh; s.glide = null; s.catch = null; s.going = null; s.queued = 0
      el.scrollTop = q * nh; s.target = q
      lastTop = el.scrollTop
    })
    ro.observe(el)
    // the keys step from one stop to the next (space, the arrows, page up and down; home and end)
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const tgt = e.target as HTMLElement | null
      if (e.key === ' ' && tgt?.closest?.('.progress')) e.preventDefault()
      if (tgt?.closest?.('input, textarea, select, [contenteditable]') || (tgt?.closest?.('button') && !tgt.closest('.progress') && (e.key === ' ' || e.key === 'Enter'))) return
      const p = s.glide ? s.glide.to / H() : s.target
      const fwd = ['ArrowDown', 'ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey)
      const back = ['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey)
      const to = fwd ? stops.find((m) => m > p + 0.04) ?? null : back ? [...stops].reverse().find((m) => m < p - 0.04) ?? null
        : e.key === 'Home' ? 0 : e.key === 'End' ? pc.length : null
      if (to === null) { if (fwd && s.finWas && !tgt?.closest?.('button')) { e.preventDefault(); pokeCta() } return }
      e.preventDefault()
      s.lastInput = performance.now(); s.catch = null
      if (e.repeat && s.glide) return // (holding a key steps once per glide, not a crawl and then a fling)
      if (fwd && performance.now() < s.goUntil && s.glide) return
      const q = s.glide ? s.target : el.scrollTop / H(), between = stops.filter((m) => (m - q) * (to - q) > 0 && Math.abs(m - q) > 0.04 && Math.abs(m - q) < Math.abs(to - q) - 0.04).length
      glideTo(to, e.key === 'Home' || e.key === 'End' || (!!s.glide && between >= 1))
    }
    window.addEventListener('keydown', onKey)
    // (a tap on a phone steps like a key: from where a glide under way was going, so two quick taps are two steps)
    stepRef.current = (dir: number) => {
      if (dir > 0 && performance.now() < s.goUntil && (s.glide || s.going !== null)) return
      const p = s.going ?? (s.glide ? s.glide.to / H() : s.target)
      s.going = null
      const to = dir > 0 ? stops.find((m) => m > p + 0.04) : [...stops].reverse().find((m) => m < p - 0.04)
      s.lastInput = performance.now(); s.catch = null
      if (to !== undefined) glideTo(to, false)
      else if (dir > 0 && s.finWas) pokeCta()
    }
    return () => {
      clearTimeout(idle); clearTimeout(gestEnd); ro.disconnect()
      el.removeEventListener('scroll', onScroll); el.removeEventListener('wheel', onWheel)
      el.removeEventListener('touchstart', down); el.removeEventListener('touchstart', fingerDown); el.removeEventListener('touchend', up); el.removeEventListener('touchcancel', up)
      window.removeEventListener('keydown', onKey)
    }
  }, [pc, glideTo, hideTip])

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
    const stg = stage.current!, el = scroller.current!
    // (it starts where it settled last time, and no higher than the start screen's meadow could hold)
    const gov = new Governor('tree', Governor.levelOf('meadow')), meter = new Meter(c.parentElement)
    setLowFx(gov.lowFx)
    const totalAt = pc.at.length && hs[pc.at.length - 1].id === 'leaves' ? pc.at.length - 1 : -1
    // (the finale comes in at the very end; it goes once the scroll is back at the last highlight's end)
    const finP = pc.posOf(model.end - 0.6), lastE = pc.at.length ? pc.at[pc.at.length - 1] + DWELL : 0
    const finOut = Math.min(finP - 0.05, Math.max(lastE + 0.1, finP - 0.3))
    const wholeIn = totalAt >= 0 ? pc.at[totalAt] - 0.12 : Infinity
    const wholeOut = totalAt > 0 ? Math.min(wholeIn - 0.04, Math.max(pc.at[totalAt] - 0.25, pc.at[totalAt - 1] + DWELL + 0.02)) : wholeIn - 0.13
    let camG = 0
    let raf = 0, frame = 0, prev = 0, shownDay = NaN, shownAt = 0, shownBar = NaN, shownVeil = NaN, shownKind = '', shownFog = NaN
    const vars: Record<string, string> = {}
    const setVar = (k: string, v: string) => { if (vars[k] !== v) { vars[k] = v; stg.style.setProperty(k, v) } }
    const loop = (now: number) => {
      // (under the start screen's meadow as it fades up: the tree holds its last frame, so the meadow has the frames)
      if (prev && useGame.getState().phase === 'home') return
      if (!gov.due(now)) { raf = requestAnimationFrame(loop); return }
      const s = st.current
      if (!s.firstAt) { s.firstAt = now; if (s.seedFrom) s.bornAt = now }
      const dt = prev ? Math.min(0.1, (now - prev) / 1000) : 0
      // (the governor learns from the growing tree, not from the cheap sapling of the opening; and the
      // glass blur behind the words is only dropped between highlights, never while one is being read)
      // (it keeps learning while a highlight holds the picture, so a slow machine steps down over the first few moments
      // rather than only in the short glides between them; one step at most per hold, as the held frames don't get cheaper)
      // (from the seed going in, after the first few frames of setting up: a slow machine finds its level in the first
      // second, not after the opening; but only steps up once the tree is growing, the opening's sapling is cheap)
      // (and when the frames are very slow, a held highlight lets go of its resolution too: ten frames a second is worse)
      if (prev) {
        const learn = now - s.firstAt > 600 && (!s.hold || gov.level === s.holdLevel || gov.urgent)
        if (learn && gov.frame(now - prev, s.plant >= 1 && s.p > OPEN * 0.8)) {
          s.lowWait = true
          if (s.hold && gov.urgent) { s.hold = gov.dpr; s.holdQ = gov.quality; s.holdSky = gov.skyScale; s.holdLevel = gov.level }
        }
        meter.frame(now - prev, gov)
      }
      // a glide (a key, a wheel step, a click on the month bar, settling onto a highlight) drives s.target directly
      // in floating-point without writing el.scrollTop every frame, then syncs el.scrollTop once it lands
      if (s.glide) {
        const gl = s.glide
        // (one asked for while the seed is planted waits for it, then sets off from where the scroll is held)
        if (s.plant < 1) { gl.at = now; gl.from = el.scrollTop; gl.w0 = gl.warp.W(el.scrollTop / gl.h); gl.vw = 0 }
        const u = Math.max(0, Math.min(1, (now - gl.at) / 1000 / gl.dur))
        const px = glideAt(gl, u)
        s.target = px / Math.max(1, gl.h)
        // (only a glide that gets there counts as resting there: one cut short by the wheel leaves its stop still to be caught)
        if (u >= 1) {
          s.glide = null; s.restAt = gl.to / Math.max(1, gl.h)
          el.scrollTop = gl.to; s.clampTop = gl.to
          if (s.queued) { const d = s.queued; s.queued = 0; stepRef.current(d) }
        }
      }
      // while planting, the scroll waits at the opening (a first scroll hurries the seed along)
      if (s.plant < 1 && el.scrollTop > OPEN * 0.3 * el.clientHeight) { el.scrollTop = OPEN * 0.3 * el.clientHeight; s.target = OPEN * 0.3; s.clampTop = el.scrollTop }
      const jumpTo = s.glide?.jump ? s.glide.to / Math.max(1, el.clientHeight) : NaN
      if (s.jumped > 0) s.jumped--
      /** The highlight being left by a glide fades over a quarter second, rather than vanishing. */
      const leave = s.leave ? s.leave.i : -1, leaveK = s.leave ? 1 - smooth(0, 0.25, (now - s.leave.at) / 1000) : 1
      meter.start()
      prev = now
      const was = s.t
      // follow the scroll on a critically damped spring: it eases in and out of each wheel step
      // instead of lurching at full speed the instant the target moves (exact step, any dt)
      {
        // (stiffer under a finger, so the tree keeps up with it)
        // (a step's glide is eased already: the year keeps close behind it, rather than a fifth of a second back, so it
        // starts growing as the old words leave instead of after a dead beat)
        const SP = s.touching ? 20 : s.glide && !s.glide.jump ? 36 : SPRING
        const x0 = s.p - s.target, e = Math.exp(-SP * dt), k = s.v + SP * x0
        s.p = s.target + (x0 + k * dt) * e
        s.v = (s.v - SP * k * dt) * e
        if (Math.abs(s.p - s.target) < 1e-4 && Math.abs(s.v) < 1e-3) { s.p = s.target; s.v = 0 }
      }
      if (s.plant < 1) {
        const p0 = s.plant
        s.p = 0; s.v = 0
        // (a seed handed over from the start screen waits on its spot while the meadow dissolves, then floats down)
        if (!(s.plant === 0 && s.seedFrom && now - s.bornAt < 820 && s.target <= 0.02)) s.plant = Math.min(1, s.plant + dt / (s.target > 0.02 || s.hurry || s.glide ? 1 : PLANT_SECONDS))
        if (p0 === 0 && s.plant > 0) sfx.plantFall()
        if (p0 < 0.28 && s.plant >= 0.28) sfx.plantLand()
        if (p0 < 0.42 && s.plant >= 0.42) sfx.sprout()
        if (s.plant >= 1) setPlanted(true)
      } else s.t = Math.max(model.start, Math.min(model.end, pc.tOf(s.p)))
      // scrolling fast whips up the wind
      if (dt > 0 && s.jumped <= 0) { const speed = Math.abs(s.t - s.lastT) / dt / Math.max(1, span) * 60; s.gust = Math.max(s.gust * (1 - dt * 1.5), Math.min(1, speed / 25)) }
      s.lastT = s.t
      // the year's events, as you pass them
      if (s.plant >= 1 && s.t > was) {
        const day = Math.floor(s.t)
        if (day !== s.lastDay) { const n = data.days[dateOf(data.year, day)] || 0; if (s.lastDay >= 0 && n) sfx.pluck(Math.sqrt(n / maxDay)); s.lastDay = day }
        let bells = 0, bursts = 0
        const v0 = s.view
        // (not while the scroll is carried past them to somewhere else)
        const passing = !isNaN(jumpTo) || s.jumped > 0
        for (const f of model.flowers) if (f.t > was && f.t <= s.t) { if (bells++ < 2 && !passing) sfx.bell(); if (v0 && !passing && bursts++ < 4) { const [x, y] = toPx(v0, f.x, f.y); s.fx.petals(x, y, 12, f.s) } }
        for (const b of model.birds) if (b.t > was && b.t <= s.t && !passing) sfx.chirp()
        if (model.fruit && model.fruit.t > was && model.fruit.t <= s.t && (!passing || Math.abs(pc.posOf(model.fruit.t) - jumpTo) < DWELL)) s.fruitDue = true
        if (!s.endAt && s.t >= model.end - 0.5) { s.endAt = now; sfx.finale(); s.fx.lanterns(c.clientWidth, c.clientHeight) }
      }
      // (the golden day's sparks and light come once the fruit shows: it waits for a bird perched on its spot to leave)
      if (model.fruit && s.t < model.fruit.t) s.fruitDue = false
      if (s.fruitDue && model.fruit && seen(model.fruit) > 0.6 && s.view) {
        s.fruitDue = false; s.flashAt = now; sfx.fruit()
        const [x, y] = toPx(s.view, model.fruit.x, model.fruit.y); s.fx.sparks(x, y)
      }
      // (its light swells over a sixth of a second rather than switching on)
      if (s.flashAt && now - s.flashAt < 160) s.fx.flash = Math.max(s.fx.flash, (now - s.flashAt) / 160)
      else s.flashAt = 0
      // a quiet stretch turns on the weather of its season (weather.ts)
      // (the finale is fair weather: the year is done)
      // (eased on a gentle spring, so a quiet stretch's weather starts softly and comes and goes over a moment
      // however fast the year moves; none on a long jump past it, and none on the whole tree at the end)
      {
        const tw = s.wideWas || (s.glide?.jump ?? false) ? CLEAR : weatherAt(model, s.t), w = s.wxs, vv = s.wxv
        // (after a dissolve the new place comes with its own weather, not the old place's melting away)
        if (s.plant < 1 || s.jumped > 0) { Object.assign(w, tw); for (const key in vv) vv[key as keyof typeof vv] = 0 }
        else for (const key of ['quiet', 'snow', 'rain', 'dry', 'fog', 'cold', 'bow'] as const) {
          // (critically damped, about a second to settle; never below zero)
          const W = 4.5, a = W * W * (tw[key] - w[key]) - 2 * W * vv[key]
          vv[key] += a * dt; w[key] = Math.max(0, w[key] + vv[key] * dt)
        }
        if (tw.amt > 0.05) w.kind = tw.kind
        w.amt = w[w.kind === 'snow' ? 'snow' : w.kind === 'rain' ? 'rain' : w.kind === 'dry' ? 'dry' : 'fog']
      }
      const wx = s.wxs
      if (wx.quiet > 0.5 && s.quietWas <= 0.5) sfx.weather(wx.kind)
      s.quietWas = wx.quiet
      if (frame % 10 === 0) ambience(wx, palette(s.t).dusk)

      const W = c.clientWidth, H = c.clientHeight
      if (!W || !H) { raf = requestAnimationFrame(loop); return } // not laid out (hidden): nothing to paint
      // (opened at a highlight or the finale: from a link, or back from the share card)
      if (resume !== null && !s.resumed) {
        s.resumed = true; s.plant = 1; setPlanted(true)
        const q = resume === 'end' ? pc.length : pc.at[Math.max(0, Math.min(pc.at.length - 1, resume))] + DWELL / 2
        el.scrollTop = q * el.clientHeight; s.target = s.p = s.restAt = q; s.v = 0; s.glide = null
        s.t = Math.max(model.start, Math.min(model.end, pc.tOf(q)))
        if (resume === 'end') { s.endAt = now; s.fx.lanterns(W, H); s.finWas = true; s.wideWas = true; s.finAt = now - PULL_BACK * 1000; s.finSky = 1 }
        s.cam = null
      }
      // (once the finale is up, it stays until the scroll is well back into the year, or a step back sets off for it:
      // stepping back, the words go at once, as they do going forward)
      const headed = s.glide ? s.glide.to / Math.max(1, el.clientHeight) : s.target
      const wide = wideOf(W), fin = !!s.endAt && (s.finWas ? Math.min(s.p, headed) >= finOut : s.t >= model.end - 0.6 && headed >= finOut)
      // (the lanterns keep out of the finale's words)
      if (!fin) s.fx.keepOut = null
      else if (!s.fx.keepOut || (now | 0) % 500 < 20) {
        const fe = stg.querySelector('.hl.fin.top'), b = fe?.getBoundingClientRect(), r0 = stg.getBoundingClientRect()
        s.fx.keepOut = b && b.width ? { x0: b.left - r0.left - 24, y0: b.top - r0.top - 24, x1: b.right - r0.left + 24, y1: b.bottom - r0.top + 24 } : null
      }

      // which highlight is up, and how much of it shows (none of those passed on the way, in a jump)
      const within = (i: number, q: number) => q >= pc.at[i] - 0.03 && q <= pc.at[i] + DWELL + 0.03
      let ai = -1
      for (let i = 0; i < pc.at.length; i++) if (within(i, s.p)) { ai = i; break }
      if (fin || s.plant < 1 || (ai >= 0 && !isNaN(jumpTo) && !within(ai, jumpTo) && ai !== leave)) ai = -1
      // (nor one a glide only passes on its way to another: quick taps or swipes never flash the moments between)
      if (ai >= 0 && s.glide && ai !== leave && ai !== s.act && !within(ai, s.glide.to / Math.max(1, el.clientHeight))) ai = -1
      // (one the scroll has just left stays up until it has faded: a fast scroll never cuts it off)
      if (ai < 0 && s.act >= 0 && s.vis > 0.02 && (!fin || s.act === leave) && s.plant >= 1 && (isNaN(jumpTo) || s.act === leave)) ai = s.act
      // (a far jump: the words that were up fade on their own before the new place's words come)
      if (ai >= 0 && ai !== s.act && s.act >= 0 && s.act === leave && s.vis > 0.02) ai = s.act
      if (ai !== s.act) { s.act = ai; setAct(ai); s.halo = 0; s.vis = 0; stg.dataset.in = '0'; s.actAt = now }
      if (s.leave && !within(s.leave.i, s.p) && !(s.act === s.leave.i && s.vis > 0.02)) s.leave = null
      // (it fades in over a third of a second at least, and out over a fifth, however fast the scroll goes)
      const tu = s.tween ? (now - s.tween.at) / 1000 / s.tween.dur : 1
      const pulling = s.tween && !s.wideWas ? smooth(0.55, 0.9, tu) : ai === totalAt && !fin ? (!s.wideWas ? 0 : s.tween ? smooth(0.8, 1, tu) : 1) : 1
      const settled = ai === leave ? 1 : smooth(0.45, 0.75, (now - s.dissolveAt) / 1000)
      const finGone = s.finOff ? smooth(0.3, 0.55, (now - s.finOff) / 1000) : 1
      // (and for the camera: a subject that comes into place late, a bird landing, is not chased under words already up)
      const leaned = ai === leave || s.vis > 0.15 || now - s.actAt > 1300 ? 1 : 1 - smooth(10, 40, s.leanGap)
      const want = ai >= 0 && actShown.current === ai ? shown(s.p, pc.at[ai]) * (ai === leave ? leaveK : 1) * pulling * finGone * settled * leaned : 0
      s.vis = want < s.vis ? Math.max(want, s.vis - dt / 0.2) : Math.min(want, s.vis + dt / 0.35)
      const vis = s.vis
      const u = ai >= 0 ? s.p - pc.at[ai] : 0
      // (the number counts, and the bars grow, once the words can be read)
      const inNow = ai >= 0 && vis > (stg.dataset.in === '1' ? 0.1 : 0.2) ? '1' : '0'
      if (stg.dataset.in !== inNow) stg.dataset.in = inNow
      if (s.lowWait && vis < 0.05) { s.lowWait = false; setLowFx(gov.lowFx) }
      // (nor does the picture go softer, or sharper, while a highlight is up: its resolution is held)
      if (!s.hold && (vis > 0.05 || fin)) { s.holdQ = gov.quality; s.holdSky = gov.skyScale; s.holdLevel = gov.level }
      s.hold = vis > 0.05 || fin ? s.hold || gov.dpr : 0
      // (after a jump home, the opening's words wait for the words that were up to go)
      const open0 = s.plant < 0.25 ? 0 : (1 - smooth(0.04, 0.3, s.p)) * smooth(0.25, 0.6, s.plant) * smooth(0.3, 0.65, (now - s.dissolveAt) / 1000)
      // (going, they fade over a quarter second at least, never in one frame: a jump away from the opening included)
      s.ovs = open0 >= s.ovs ? open0 : Math.max(open0, s.ovs - dt / 0.25)
      const open = s.ovs
      setVar('--hv', vis.toFixed(3))
      setVar('--hy', (u < DWELL / 2 + 0.02 ? (1 - vis) ** 2 * 26 : -(1 - vis) * 18).toFixed(1))
      setVar('--ov', open.toFixed(3))
      setVar('--ovd', (s.plant < 1 ? 0 : smooth(0.04, 0.3, s.p)).toFixed(3))
      // (on a phone the key and the way in come up once the seed has landed, not where it is landing)
      setVar('--ov2', (s.plant < 0.7 ? 0 : (1 - smooth(0.04, 0.3, s.p)) * smooth(0.7, 0.95, s.plant)).toFixed(3))
      if (stg.dataset.open !== (open > 0.05 ? '1' : '0')) stg.dataset.open = open > 0.05 ? '1' : '0'
      // the date pill, between highlights only (not in the short step between two a few days apart)
      let close = false
      for (let i = 0; i + 1 < pc.at.length; i++) if (s.p > pc.at[i] + DWELL - 0.05 && s.p < pc.at[i + 1] + 0.05 && pc.at[i + 1] - pc.at[i] - DWELL < 0.35) close = true
      // (and it goes as a glide nears the moment it is going to, so it never shows a date past the moment's own)
      const gq = s.glide ? s.glide.to / Math.max(1, el.clientHeight) : NaN
      const nearing = !isNaN(gq) && pc.at.some((a) => gq >= a - 0.03 && gq <= a + DWELL + 0.03 && s.p > a - 0.5 && s.p < a + DWELL + 0.5)
      const pv = s.plant < 1 || fin || s.wideWas || close || nearing || !isNaN(jumpTo) || now - s.dissolveAt < 900 ? 0 : (1 - smooth(0, 0.4, vis)) * Math.max(0, 1 - open * 1.6)
      s.pv = pv < s.pv ? Math.max(pv, s.pv - dt / 0.22) : Math.min(pv, s.pv + dt / 0.3)
      setVar('--pv', s.pv.toFixed(3))
      // a gentle hint to keep going, once the scroll has rested a while (longer on a highlight, to read it)
      // (on a phone, while one of the first moments is up, it shows at the top, sooner: that is when a newcomer needs it)
      const early = !wide && vis > 0.5 && ai >= 0 && ai <= 1
      const nudge = s.plant >= 1 && !fin && !s.glide && open < 0.05 && (wide || vis < 0.05 || early) && now - s.lastInput > (vis > 0.5 ? (early ? 4000 : 6500) : 2400) && now - s.lastInput < 60000
      const nd = !nudge ? '0' : '1'
      if (stg.dataset.nudge !== nd) stg.dataset.nudge = nd

      // the camera is tight on the tree and climbs it with the newest growth through the year
      // (camera.ts); the finale is the one time it pulls back, to show the whole tree
      // (the year's total, its last highlight, is shown on the whole tree too: the pull-back starts there)
      const totStop = totalAt >= 0 ? pc.at[totalAt] + DWELL / 2 : NaN
      const whole = fin || (totalAt >= 0 && s.plant >= 1 && (s.p >= (s.wideWas ? wholeOut : wholeIn) || (!!s.glide && Math.abs(s.glide.to / H - totStop) < 0.01)))
      if (fin !== s.finWas) {
        s.finWas = fin; setEnded(fin); if (fin) { s.finAt = now; setQuick(s.jumped > 0 ? 1 : s.wideWas ? (wide ? 1 : 2) : 0) } else s.finOff = now
        // (from the total to the name, the tree only settles into the finale's place)
        if (s.cam && whole && s.wideWas) s.tween = { from: { ...s.cam }, at: now, dur: 1.4, ease: easeSine }
      }
      if (whole !== s.wideWas) {
        s.wideWas = whole; if (whole) sfx.whoosh()
        if (s.cam) s.tween = { from: { ...s.cam }, at: now, dur: whole ? PULL_BACK : PULL_IN, ease: easeSine }
      }
      const tc = s.plant < 1 ? model.start : s.t
      const target = fin ? finaleCam(model, W, H) : whole ? totalCam(model, W, H, s.keep) : climbView(model, tc, W, H, wide)
      // (while the seed is planted the ground is in view, where it was on the start screen; the camera rises with the sprout)
      const lowGy = H * (W < 600 && H < 760 ? 0.885 : 0.84)
      if (!fin && !whole && s.plant < 1 && target.gy > lowGy) target.gy = lowGy + (target.gy - lowGy) * smooth(0.4, 1, s.plant)
      // (on a phone the opening's words sit above and below the sapling: once it has sprouted, it is lifted so its top
      // stands in the clear band between them, not behind the key and the button)
      if (!wide && !fin && !whole) {
        const ok = (1 - smooth(0.04, 0.3, s.p)) * smooth(0.55, 1, s.plant)
        if (ok > 0.001) {
          if (!s.openBand || (now | 0) % 400 < 20) {
            const a = stg.querySelector('.hl.open.top')?.getBoundingClientRect(), b = stg.querySelector('.hl.open.bot')?.getBoundingClientRect(), r0 = stg.getBoundingClientRect()
            s.openBand = a && b && b.height ? { y0: a.bottom - r0.top, y1: b.top - r0.top } : null
          }
          const band = s.openBand
          if (band && band.y1 - band.y0 > 80) {
            // (the sapling's tip, as drawn: its height scaled by how grown the tree is)
            const topY = target.gy - model.tipAt(tc) * model.scale(tc) * target.s, want = band.y0 + (band.y1 - band.y0) * 0.2
            target.gy -= Math.max(0, Math.min(H * 0.5, topY - want)) * ok
          }
        }
      }
      // (and it follows the newest growth across gently: climbView's x hops from branch to branch)
      if (fin || whole || s.tween || s.plant < 1 || s.baseX === null || s.camW !== W) { s.baseX = target.x0; s.glideX = null }
      else if (s.glide && !s.glide.jump) {
        // (across a glide the camera moves sideways once, on the glide's own curve, to where it will rest: no swaying
        // as the newest growth hops from branch to branch, and no drift after the words are up)
        const gl = s.glide, tEnd = pc.tOf(gl.to / H), tFrom = pc.tOf(gl.from / H)
        if (!s.glideX || s.glideX.to !== gl.to) s.glideX = { from: s.baseX, to: gl.to }
        // (by the year, not the clock: it is across when the year reaches the moment, and the glide's last stretch,
        // in the moment's dwell where the year stands still and the words come up, moves nothing)
        const xEnd = climbView(model, tEnd, W, H, wide).x0
        const uu = Math.abs(tEnd - tFrom) > 0.05 ? Math.max(0, Math.min(1, (s.t - tFrom) / (tEnd - tFrom))) : Math.max(0, Math.min(1, (now - gl.at) / 1000 / gl.dur))
        const e = uu * uu * (3 - 2 * uu)
        s.baseX = s.glideX.from + (xEnd - s.glideX.from) * e; target.x0 = s.baseX
      } else { s.glideX = null; s.baseX += (target.x0 - s.baseX) * (1 - Math.exp(-dt * (Math.abs(s.v) > 0.05 ? 2.2 : 5))); target.x0 = s.baseX }
      // at a highlight the camera leans over so its subject is clear of the words: as the scroll comes
      // up to it, and back as the scroll leaves (by the scroll, so it never drifts while it is read)
      const h = ai >= 0 ? hs[ai] : null
      let li = -1
      for (let i = 0; i < pc.at.length; i++) if (s.p >= pc.at[i] - 0.3 && s.p <= pc.at[i] + DWELL + 0.05) { li = i; break }
      if (!isNaN(jumpTo) && li >= 0 && !within(li, jumpTo) && li !== leave) li = -1
      // (between two moments, on a glide to the next: its lean comes on with the glide, as the camera crosses over, so
      // the two moves are one and the camera never sets off one way to come back the other once the words are up)
      let lg = 0
      if (li < 0 && s.glide && !s.glide.jump && !whole) {
        const q = s.glide.to / Math.max(1, el.clientHeight), ti = pc.at.findIndex((a) => q >= a - 0.03 && q <= a + DWELL + 0.03)
        if (ti >= 0) {
          const tA = pc.tOf(s.glide.from / Math.max(1, el.clientHeight)), tB = pc.tOf(q), e = Math.abs(tB - tA) > 0.05 ? Math.max(0, Math.min(1, (s.t - tA) / (tB - tA))) : 0
          li = ti; lg = e * e * (3 - 2 * e)
        }
      }
      const lh = li >= 0 ? hs[li] : null, lu = li >= 0 ? s.p - pc.at[li] : 0
      let lx = 0, ly = 0, blendLeft = 0
      const lw = Math.max(lg, smooth(-0.35, 0, lu)) * (1 - smooth(DWELL - EDGE, DWELL, lu))
      if (lh?.anchor && !whole) {
        model.pose(s.t)
        const tv = treeView(model, s.t, target)
        // (where the subject was drawn last frame, moved to where the camera would put it without any lean;
        // else where the model puts it). The lean is then the whole way to clear it, not a share of it.
        // (the moment up, or the one a glide is on its way to: that one is drawn, and kept in the picture, from the start
        // of the glide, a bird at the seat it is flying to; so the lean heads for the right place from the first)
        const going = s.glide ? s.glide.to / Math.max(1, el.clientHeight) : NaN
        const dr = li === s.act || within(li, going) ? drawnAt(keysOf(model, lh.anchor)) : null
        const drs = dr && s.cam ? { x: dr.x + (target.x0 - s.cam.x0), y: dr.y + (target.gy - s.cam.gy), r: dr.r } : null
        const est = subjectAt(model, lh.anchor, s.t, tv, leafPx(model, s.t, target, nearSpec(model, W, H, wide)), true)
        // (from the model's guess to where it was really drawn over half a second, never in one frame: a lurch otherwise;
        // under the picture held over a far jump, at once: it lands at rest)
        s.subMix = drs ? (s.unveilJump ? 1 : Math.min(1, s.subMix + dt / 0.5)) : 0
        if (s.unveilJump) s.snapLean = true
        const mk = s.subMix * s.subMix * (3 - 2 * s.subMix)
        // (how far the lean still has to go as the blend finishes: the words wait for that too)
        if (drs && est) blendLeft = (1 - mk) * (Math.abs(drs.x - est.x) + Math.abs(drs.y - est.y))
        const sub = drs && est ? { x: est.x + (drs.x - est.x) * mk, y: est.y + (drs.y - est.y) * mk, r: est.r + (drs.r - est.r) * mk } : drs ?? est
        if (sub) {
          // (clear of the words and the month bar by the ring round it, and a little air)
          const k = s.keep, pad = Math.max(wide ? 52 : 42, Math.min(wide ? 88 : 68, sub.r * 1.2)) + (wide ? 28 : 16)
          const x0 = k.x1 > k.x0 ? k.x0 : W * 0.1, x1 = k.x1 > k.x0 ? k.x1 : W * 0.9, y0 = k.y1 > k.y0 ? k.y0 : H * 0.14, y1 = k.y1 > k.y0 ? k.y1 : H * 0.7
          const want = (v: number, a: number, b: number) => (a + pad > b - pad ? (a + b) / 2 : Math.max(a + pad, Math.min(b - pad, v)))
          const w = lw * (li === leave ? leaveK : 1)
          lx = Math.max(-W * 0.35, Math.min(W * 0.35, want(sub.x, x0, x1) - sub.x)) * w
          // (up as far as it takes to bring a low subject, a hive on the trunk, clear of the month bar)
          ly = Math.max(-H * (wide ? 0.6 : 0.85), Math.min(H * (wide ? 0.3 : 0.45), want(sub.y, y0, y1) - sub.y)) * w
        }
      }
      // (held still while the camera pulls in from the whole tree)
      if (s.tween && !s.wideWas) { lx = 0; ly = 0 }
      if ((s.cam && (s.camW !== W || s.camH !== H)) || s.snapLean) { s.lean.x = lx; s.lean.y = ly; s.leanV.x = 0; s.leanV.y = 0; s.snapLean = false }
      // (in steps of a sixtieth of a second at most: on a slow frame one big step would overshoot and shake)
      for (let n = Math.ceil(dt * 60), k = 0; k < n; k++) for (const ax of ['x', 'y'] as const) {
        const h = dt / n, want = ax === 'x' ? lx : ly, x = s.lean[ax], v = s.leanV[ax]
        const a = LEAN * LEAN * (want - x) - 2 * LEAN * v
        const nv = Math.max(-LEAN_MAX, Math.min(LEAN_MAX, v + a * h))
        s.leanV[ax] = nv; s.lean[ax] = x + nv * h
      }
      s.leanGap = Math.abs(lx - s.lean.x) + Math.abs(ly - s.lean.y) + blendLeft
      if (whole) { s.lean.x = 0; s.lean.y = 0; s.leanV.x = 0; s.leanV.y = 0 }
      target.x0 += s.lean.x; target.gy += s.lean.y
      if (!s.cam || s.camW !== W || s.camH !== H) { s.cam = { ...target }; s.camW = W; s.camH = H; s.tween = null; s.camV = [0, 0, 0] }
      else if (s.tween) {
        const uu = (now - s.tween.at) / 1000 / s.tween.dur
        s.camV = [0, 0, 0]
        if (uu >= 1) { s.cam = { ...target }; s.tween = null }
        else s.cam = zoomBetween(s.tween.from, target, s.tween.ease(uu), W, H)
      } else {
        // (the zoom eases toward the tree's size on screen, not the camera's own number: the tree grows
        // with the day at once, and a camera easing behind it made a busy day swell and settle back)
        // (on a spring that keeps its speed, not a one-step follow: a jump in where it is headed (the first commit, a
        // branch taking over the climb) bends its path instead of whipping it across in a frame)
        const g1 = model.scale(tc), g0 = camG || g1
        const cur = [s.cam.s * g0, s.cam.x0, s.cam.gy], want = [target.s * g1, target.x0, target.gy], cv = s.camV
        for (let n = Math.ceil(dt * 60), k = 0; k < n; k++) for (let j = 0; j < 3; j++) {
          const h = dt / n, a = FOLLOW * FOLLOW * (want[j] - cur[j]) - 2 * FOLLOW * cv[j]
          cv[j] += a * h; cur[j] += cv[j] * h
        }
        s.cam = { s: cur[0] / g1, x0: cur[1], gy: cur[2] }
        // (and the camera itself still on its way there: the words wait for it to be nearly in place)
        s.leanGap += 0.5 * (Math.abs(target.x0 - s.cam.x0) + Math.abs(target.gy - s.cam.gy))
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
      // the finale's sky turns to the hour the tree is named for, as the camera pulls back
      const skyT = skyOf(model.name.word)
      s.finSky = fin ? Math.max(s.finSky, easeSine(Math.min(1, (now - s.finAt) / 1000 / PULL_BACK))) : Math.max(0, s.finSky - dt / 0.8)
      const sceneT = s.finSky > 0 ? model.end + (skyT - model.end) * s.finSky : undefined
      // (the sun stays where the start screen had it while the seed goes in, then drifts to the tree's place)
      const cx = s.seedFrom ? W / 2 + (v.x0 - W / 2) * smooth(0.3, 1, s.plant) : v.x0
      const scene: SceneOpts = { t: sceneT ?? s.t, time, W, H, gy: v.gy, cx, wx, leaf }
      // the scenery: sky, sun, hills and ground
      meter.lap('logic')
      fitCanvas(sc, sg, W, H, s.hold ? s.holdSky : gov.skyScale)
      // far things barely move as the camera climbs: the hills and the sun sink a little, the ground drops away
      const rest = H * (wide ? 0.86 : 0.8)
      drawBack(sg, { ...scene, gy: rest + (v.gy - rest) * FAR })
      if (v.gy < H * 1.2) drawGround(sg, scene)
      meter.lap('sky')
      // the tree, then the light on a highlight's subject, then the grass and weather in front, then the effects
      fitCanvas(c, g, W, H, s.hold || gov.dpr)
      clear(g)
      // the year's peak: a burst of light behind the tree, round where the fruit hangs (last frame's place)
      const ha = h?.anchor ? smooth(-0.12, 0.16, u) * (1 - smooth(DWELL - 0.22, DWELL - 0.02, u)) * (ai === leave ? leaveK : 1) : 0
      s.halo += (ha - s.halo) * (1 - Math.exp(-dt * 8))
      if (h?.peak && s.sub && s.halo > 0.01) drawBurst(g, s.sub.x, s.sub.y, s.sub.r, s.halo, time, H)
      const opts: DrawOpts & { quality?: number } = { time, plant: s.plant, seedFrom: s.seedFrom, gust: Math.max(s.gust, s.shook), sceneT: whole ? CROWN_T : undefined, background: false, quality: s.hold ? s.holdQ : gov.quality, near, deep: sg, weather: whole ? false : wx }
      // the highlight's subject is kept in the picture (room.ts), and nothing else sits on its words
      // (and the one a glide is on its way to, from the start of the glide: a bird takes over a second to fly in and perch)
      const gi = s.glide ? pc.at.findIndex((a) => { const q = s.glide!.to / H; return q >= a - 0.03 && q <= a + DWELL + 0.03 }) : -1
      const pins = [...(lh?.anchor && !whole ? keysOf(model, lh.anchor) : []), ...(gi >= 0 && gi !== li && hs[gi].anchor && !whole ? keysOf(model, hs[gi].anchor!) : [])]
      pin(pins)
      // (landing from a far jump, from the first frame: what would be on the new words goes before they come, not after)
      roomKeep(ai >= 0 && (vis > 0.02 || now - s.dissolveAt < 1500) && s.text ? s.text : null)
      drawTree(g, model, s.t, W, H, v, opts)
      if (s.unveilJump) s.holdN++
      // (and a few frames drawn under it, so the camera's lean is on where the subject was really drawn, not the model's guess)
      if (s.unveilJump && now - s.unveilJump > 90 && s.holdN >= 3) {
        s.unveilJump = 0; s.dissolveAt = now
        const u = unveilRef.current
        if (u) { u.style.opacity = ''; u.style.animation = 'unveil .55s cubic-bezier(.35, 0, .25, 1) backwards' }
      }
      if (s.unveilWait) {
        s.unveilWait = false
        const u = unveilRef.current
        if (u && u.style.opacity !== '0') { u.style.opacity = ''; u.style.animation = 'unveil .9s cubic-bezier(.4, 0, .2, 1) backwards' }
        window.dispatchEvent(new Event('tree-drawn'))
      }
      meter.lap('tree')
      s.sub = null
      if (!h?.anchor || s.halo <= 0.01) { s.ringA = 0; s.subWas = null; s.still = 0 }
      if (h?.anchor && s.halo > 0.01 && !(ai === leave && now - s.dissolveAt < 500)) {
        const sub = drawnAt(keysOf(model, h.anchor))
        // (only round something at rest: a bird still flying in gets its ring once it has landed)
        // (still on the tree, not on the screen: the camera settling never counts as the subject moving)
        const ts = sub ? toTree(v, sub.x, sub.y) : null
        // (nor a click shaking the tree: the ring stays where it is, and a click inside it still finds the subject)
        if (ts && s.subWas) s.still = Math.hypot(ts[0] - s.subWas.x, ts[1] - s.subWas.y) * v.s / Math.max(dt, 1e-3) < 70 || (s.ringA > 0.5 && now - s.shookAt < 1500) ? s.still + dt : 0
        s.subWas = ts ? { x: ts[0], y: ts[1] } : null
        // (and not round a bird's seat while the bird is still in the air on its way to it)
        const landed = keysOf(model, h.anchor).every(atRest)
        s.ringA = sub && s.still > 0.12 && landed ? Math.min(1, s.ringA + dt * 4) : Math.max(0, s.ringA - dt * 8)
        if (sub && s.ringA > 0.01) {
          // (one size of ring for everything, near enough: never a pinprick, never a hoop round half the tree)
          const r = Math.max(wide ? 52 : 42, Math.min(wide ? 88 : 68, sub.r * 1.2))
          s.sub = { x: sub.x, y: sub.y, r }
          drawHalo(g, sub.x, sub.y, r, Math.min(s.halo, s.ringA, vis * 1.3), !!h.peak, 1 - palette(s.t).dusk)
        }
      }
      drawFront(g, scene)
      s.fx.draw(g, W, H)
      meter.lap('front')
      // the weather's veil (frost, rain haze, heat haze, fog) and the fog bank are CSS layers; only touch them when they change
      const clearK = h?.peak ? 1 : 0.45
      const va = Math.round(wx.amt * VEIL[wx.kind] * (1 - clearK * vis) * 100) / 100
      if (va > 0 && wx.kind !== shownKind) { shownKind = wx.kind; veil.current!.className = `veil ${wx.kind}` }
      if (va !== shownVeil) { shownVeil = va; veil.current!.style.opacity = String(va) }
      const fa = Math.round(wx.fog * (1 - (h?.peak ? vis : 0)) * 100) / 100
      if (fa !== shownFog) { shownFog = fa; const el = fogbank.current!; el.style.opacity = String(fa); el.style.display = fa > 0 ? 'block' : 'none' }
      // the month bar moves every frame without layout; the HUD date updates directly via refs (zero React re-renders while gliding)
      const bar = Math.round(((s.t - model.start) / span) * 2000) / 20
      if (bar !== shownBar) { shownBar = bar; barFill.current!.style.transform = `scaleX(${bar / 100})`; barSeed.current!.style.left = `${bar}%` }
      const day = Math.floor(s.t)
      if (day !== shownDay && (now - shownAt > 50 || Math.abs(s.target - s.p) < 0.02)) {
        const prevT = isNaN(shownDay) ? model.start : shownDay
        shownDay = day; shownAt = now
        const ttNow = s.t >= model.end - 0.6 ? model.end : s.t
        const dtStr = dateOf(data.year, ttNow)
        if (hudDate.current) hudDate.current.textContent = fmtDate(dtStr)
        if (hudSub.current) {
          const q = gapAt(model.gaps, ttNow), sp = q ? WEATHER[kindOf(ttNow)] : null
          if (q && sp) hudSub.current.textContent = `${sp.icon} ${q.len} quiet days`
          else { const cm = model.commitsBy(ttNow); hudSub.current.innerHTML = `${fmtNum(cm)}<i class="cm"> ${cm === 1 ? 'commit' : 'commits'}</i><i class="far"> so far</i>` }
        }
        el.classList.toggle('dark', palette(ttNow).dusk > 0.45)
        // only trigger a React re-render when month, highlight dot status, or opening state changes
        const prevMonth = dateOf(data.year, prevT).slice(5, 7), curMonth = dtStr.slice(5, 7)
        const dotCrossed = hs.some((hx) => (hx.t <= prevT + 0.01) !== (hx.t <= s.t + 0.01))
        const openCrossed = (prevT <= model.start + 0.5) !== (s.t <= model.start + 0.5)
        if (prevMonth !== curMonth || dotCrossed || openCrossed) setT(s.t)
      }
      meter.lap('hud')
      frame++
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); meter.dispose() }
  }, [model, data, maxDay, span, pc, hs])

  const onPointer = (e: React.PointerEvent) => {
    const s = st.current, v = s.view
    if (!v) return
    if (e.pointerType !== 'mouse') {
      // (a finger: a tap, never the start of a swipe, steps on through the year like a story, wherever it lands; a swipe
      // down goes back)
      if (e.type === 'pointerdown') { s.tap = { x: e.clientX, y: e.clientY, at: performance.now() }; return }
      if (e.type !== 'pointerup') return
      const tp = s.tap; s.tap = null
      if (!tp || Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 10 || performance.now() - tp.at > 600) return
      if (ended) { pokeCta(); return }
      // (while the seed is being planted, a tap hurries it along; the opening's words come first)
      if (s.plant < 1) { s.hurry = true; return }
      // (a quick double tap, a habit on phones, is one step, not two; and while Grow the tree carries the year to its
      // first moment, a tap or a swipe is a second press of the button, never a step past that moment)
      if (performance.now() - s.lastTap < 320 || performance.now() < s.goUntil) return
      s.lastTap = performance.now()
      stepRef.current(1)
      sfx.tick(660)
      return
    }
    // (a mouse: what is under it shows on a click, not as it passes over, and goes once the mouse moves on)
    // (and the pointer says so where there is something to see)
    if (e.type === 'pointermove') {
      const tp = s.tap; if (tp && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 40) { s.tap = null; hideTip() }
      const now = performance.now(), cv = canvas.current
      if (cv && now - s.hoverAt > 120) {
        s.hoverAt = now
        const r = cv.getBoundingClientRect(), tx = s.text, mx = e.clientX - r.left, my = e.clientY - r.top
        const ring = s.sub && s.act >= 0 && hs[s.act]?.anchor && Math.hypot(mx - s.sub.x, my - s.sub.y) < s.sub.r
        const over = !(tx && mx > tx.x0 && mx < tx.x1 && my > tx.y0 && my < tx.y1) && (!!ring || !!hitTest(model, s.t, ...toTree(v, mx, my), data.year, v.s, s.twig))
        const cur = over ? 'pointer' : ''
        if (cv.style.cursor !== cur) cv.style.cursor = cur
      }
      return
    }
    if (e.type !== 'pointerdown') return
    s.tap = { x: e.clientX, y: e.clientY, at: performance.now() }
    const r = canvas.current!.getBoundingClientRect()
    // (a click on the words is a click on the words, not on the branch behind them)
    { const tx = s.text, mx = e.clientX - r.left, my = e.clientY - r.top; if (tx && mx > tx.x0 && mx < tx.x1 && my > tx.y0 && my < tx.y1) { hideTip(); return } }
    const [x, y] = toTree(v, e.clientX - r.left, e.clientY - r.top)
    // (inside the ring of the moment that is up, a click is on its subject: the owl, not the leaf over its eye)
    const sa = s.act >= 0 ? hs[s.act]?.anchor : undefined, inRing = !!sa && !!s.sub && Math.hypot(e.clientX - r.left - s.sub.x, e.clientY - r.top - s.sub.y) < s.sub.r
    const h = (inRing && sa ? anchorTip(model, sa, s.t) : null) ?? hitTest(model, s.t, x, y, data.year, v.s, s.twig)
    showTip(h, e.clientX - r.left, e.clientY - r.top)
    if (inRing && h) { if (h.title.includes('arrives')) sfx.chirp(); if (h.title.startsWith('The golden')) sfx.fruit(); return }
    // (nor are leaves shaken loose over the subject from a click by its ring)
    const byRing = !!sa && !!s.sub && Math.hypot(e.clientX - r.left - s.sub.x, e.clientY - r.top - s.sub.y) < s.sub.r * 1.8
    // a tap on the tree shakes it, and a few leaves come loose
    if (!byRing && x > model.bounds.minX - 0.05 && x < model.bounds.maxX + 0.05 && y > 0 && y < model.bounds.maxY + 0.05) {
      s.shook = 1; s.shookAt = performance.now(); sfx.rustle()
      const fq = fallOf(model, s.t)
      const near = model.leaves.filter((l) => l.t <= s.t && !fallen(shedOf(fq, s.t, l), l.h1 * 31 + l.h2 * 17, 0.93)).sort((a, b) => (a.x - x) ** 2 + (a.y - y) ** 2 - ((b.x - x) ** 2 + (b.y - y) ** 2)).slice(0, 7)
      // (a leaf that would drift down through the moment's subject stays on the tree: they fall, and sway as they go)
      const sb = sa ? s.sub : null
      const overSub = (px: number, py: number) => !!sb && (Math.hypot(px - sb.x, py - sb.y) < sb.r * 2.4 || (py < sb.y + sb.r && Math.abs(px - sb.x) < sb.r * 1.5 + (sb.y - py) * 0.45))
      for (const l of near) { const [px, py] = toPx(v, l.x, l.y); if (!overSub(px, py)) s.fx.leaf(px, py, leafCss(model, l, s.t)) }
      if (h && h.petal !== undefined) s.fx.petals(e.clientX - r.left, e.clientY - r.top, 10, h.petal)
      if (h && h.title.includes('arrives')) sfx.chirp()
      if (h && h.title.startsWith('The golden')) { sfx.fruit(); s.fx.sparks(e.clientX - r.left, e.clientY - r.top, 24) }
    }
  }
  // (Grow the tree: the glide sets off at once, not easing out of rest for a beat that looks like nothing happened;
  // and a tap on the scene just after, a second press for good measure, is not a second step past the first moment)
  const onGo = () => {
    const el = scroller.current, s = st.current
    if (!el) return
    s.goUntil = performance.now() + 3000
    const to = pc.at.length ? pc.at[0] + DWELL / 2 : pc.length
    glideTo(to, false, 2.8, 0, 0.9)
    sfx.tick(660)
  }
  // (the finale's words and the bars fade first, a quarter second; the tree stays and the share screen dissolves up through it)
  const finish = () => {
    if (leaving) return
    sfx.flip(); setLeaving(true)
    // (and if it is not drawn yet, it starts now, once the words have begun to fade)
    requestAnimationFrame(() => window.setTimeout(() => void drawCardAhead(data), 0))
    window.setTimeout(() => startTransition(() => finishRun({ persona: model.name.title, line: model.name.why.join(' · ') })), 140)
  }
  // the words behind the camera's lean: where the type is, so the subject can be kept clear of it
  const keepOut = useCallback((b: DOMRect | null) => {
    const el = stage.current
    if (!el) return
    const W = el.clientWidth, H = el.clientHeight, k = st.current.keep
    st.current.text = b ? { x0: b.left - 28, y0: b.top - 28, x1: b.right + 28, y1: b.bottom + 28 } : null
    // (between two moments the box of the last one stays for the lean: the next one's words go in about the same place, so
    // on the glide to it the camera leans clear of them already, rather than once they are about to come up)
    if (!b) return
    if (wideOf(W)) { k.x0 = W * 0.08; k.x1 = Math.min(W * 0.62, b.left - 48); k.y0 = H * 0.16; k.y1 = H - 125 }
    else { k.x0 = W * 0.12; k.x1 = W * 0.88; k.y0 = H * 0.15; k.y1 = Math.max(H * 0.3, b.top - 30) }
  }, [])

  const tt = t >= model.end - 0.6 ? model.end : t
  const date = dateOf(data.year, tt)
  const dark = palette(tt).dusk > 0.45
  const h = act >= 0 ? hs[act] : null
  const shade = useMemo(() => skyShade(h ? h.t : ended ? skyOf(model.name.word) : model.start), [h, ended, model])
  return (
    <div className={`grow ${dark ? 'dark' : ''} ${ended ? 'ended' : ''} ${lowFx ? 'lowfx' : ''} ${h ? 'hl-on' : ''} ${leaving || gone ? 'leaving' : ''} ${homebound ? 'homebound' : ''}`} ref={scroller} tabIndex={-1}>
      <div className="stage" ref={stage} style={{ '--sc': shade.sc, '--sd': shade.sd, '--fa': shade.fa } as React.CSSProperties}>
        <canvas ref={sky} className="sky" aria-hidden />
        <canvas ref={canvas} className="tree" onPointerMove={onPointer} onPointerDown={onPointer} onPointerUp={onPointer} onPointerCancel={() => { st.current.tap = null; hideTip() }} onPointerLeave={hideTip} />
        <canvas className="unveil" ref={unveilRef} style={{ background: unveil }} aria-hidden />
        <div className="post" aria-hidden>
          <div className="vignette" />
          <div className="veil" ref={veil} />
          <div className="fogbank" ref={fogbank}><i /><i /></div>
          <div className="grain" style={{ backgroundImage: grainTile() }} />
        </div>
        {!ended && <Opening data={data} model={model} o={opening} onGo={onGo} />}
        {h && <HighlightView key={h.id} h={h} model={model} onPlace={keepOut} />}
        {finShown && <Finale model={model} f={fin} onCard={finish} out={!ended} quick={quick} held={held} />}
        <div className="nudge" aria-hidden><span className="w">Scroll, or press Space <i>↓</i></span><span className="n">Tap or swipe up <i>↑</i></span></div>
        <div className="hud3" aria-live="polite">
          <b ref={hudDate} />
          <span ref={hudSub} />
        </div>
        <div className="topbar" onMouseDown={(e) => e.preventDefault()}>
          <SoundToggle />
          <button className="glass pill" onClick={toHome} aria-label="Another repo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 11.2 12 4.5l8 6.7" /><path d="M6.5 9.6V19h11V9.6" /><path d="M10.2 19v-5h3.6v5" /></svg>
            <span className="label">Another repo</span>
          </button>
        </div>
        {tip && (
          <div className="tip" ref={tipEl} style={(() => { const p = tipAt(tip.x, tip.y); return { left: p.left, top: p.top, translate: p.tr } })()}>
            <small>{tip.kicker}</small><b>{tip.title}</b>{tip.quote && <code>{tip.quote}</code>}
          </div>
        )}
        <div className="progress" onMouseDown={(e) => e.preventDefault()} inert={ended || undefined}>
          <div className="bar" onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left
            let best = -1, bd = 24
            dots.forEach((d, n) => { const dd = Math.abs((d / 100) * r.width - x); if (dd < bd) { bd = dd; best = n } })
            // (a click with no place, from a keyboard or a script, is the dot's own)
            const own = (e.target as HTMLElement).dataset.n
            if (e.detail === 0 && own !== undefined) best = +own
            if (best >= 0) { glideTo(pc.at[best] + DWELL / 2, true); scroller.current?.focus({ preventScroll: true }) }
          }}>
            <i ref={barFill} />
            {MONTHS.map((m, i) => { const d = dayOfYear(`${data.year}-${String(i + 1).padStart(2, '0')}-01`); return d > model.start && d <= model.end ? <b key={m} className="tick" style={{ left: `${frac(d) * 100}%` }} /> : null })}
            {hs.map((x, n) => <s key={x.id} data-label={x.kicker} data-n={n} data-at={pc.at[n].toFixed(3)} className={`${x.t <= t + 0.01 ? 'past' : ''} ${n === act ? 'now' : ''}`} style={{ left: `${dots[n]}%` }} />)}
            <em ref={barSeed}><img alt="" src={iconURL('leaf', model)} /></em>
          </div>
          <div className="months">
            {MONTHS.map((m, i) => { const d = dayOfYear(`${data.year}-${String(i + 1).padStart(2, '0')}-01`); return d >= model.start - 15 && d <= model.end ? <button key={m} className={i === +date.slice(5, 7) - 1 ? 'now' : ''} style={{ left: `${Math.max(0, frac(d)) * 100}%` }} onClick={() => { glideTo(monthTo(pc.at, pc.posOf(Math.max(d, model.start)), (i === 11 ? pc.length : pc.posOf(dayOfYear(`${data.year}-${String(i + 2).padStart(2, '0')}-01`)))), true); scroller.current?.focus({ preventScroll: true }) }}><span className="long">{m.slice(0, 3)}</span><span className="short">{m[0]}</span></button> : null })}
          </div>
        </div>
      </div>

      <div className="track" style={{ height: `${(pc.length + 1) * 100}vh` }} aria-hidden={!planted} />
    </div>
  )
}

/** The whole tree beside the year's total: where the finale sets it on a wide screen; on a phone, above the words. */
function totalCam(m: TreeModel, W: number, H: number, k: { x0: number; x1: number; y0: number; y1: number }): View {
  if (wideOf(W)) return finaleCam(m, W, H)
  const ground = Math.max(0.42, Math.min(0.62, (k.y1 > k.y0 ? k.y1 + 10 : H * 0.56) / H))
  return fitBox(m.bounds, W, H, ground, 0.12)
}

/** The finished tree, large: on a wide screen beside its name, on a phone between the name and the numbers. */
function finaleCam(m: TreeModel, W: number, H: number): View {
  if (wideOf(W)) {
    // as big as the pull-back allows (camera.ts switches to the far view above this scale), set left
    const cap = fitBox(m.bounds, W, H, 0.86, 0.14).s
    const v = fitBox(m.bounds, W * 0.6, H, 0.88, 0.1)
    const s = Math.min(cap, v.s)
    const mid = (m.bounds.minX + m.bounds.maxX) / 2
    return { s, x0: W * 0.31 - s * mid, gy: H * 0.88 }
  }
  // (a short phone sets its words tighter, and the tree between them a little smaller)
  return H < 720 ? fitBox(m.bounds, W, H, 0.745, 0.43) : fitBox(m.bounds, W, H, 0.75, 0.37)
}

/** **bold** marks, as <b>. */
function Rich({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/g).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</>
}

/** A number that counts up from zero once it can be read (the stage says when); a small one is just shown. */
const counted = new Set<string>()
function Count({ n, dec = 0, id = '' }: { n: number; dec?: number; id?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const fmt = (x: number) => (dec ? x.toFixed(dec) : fmtNum(Math.round(x)))
  const from = n * 0.8, done = counted.has(`${id}:${n}`)
  useEffect(() => {
    const el = ref.current!
    if (n <= 12 || done || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(n); return }
    const stg = el.closest<HTMLElement>('.stage')
    let raf = 0, t0 = 0
    const dur = Math.min(900, 500 + n)
    const tick = (now: number) => {
      if (!t0) { if (stg && stg.dataset.in !== '1') { raf = requestAnimationFrame(tick); return } t0 = now; counted.add(`${id}:${n}`) }
      const u = Math.max(0, Math.min(1, (now - t0) / dur)), e = 1 - Math.pow(1 - u, 3)
      el.textContent = fmt(from + (n - from) * e)
      if (u < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, dec])
  return <span ref={ref}>{n <= 12 || done ? fmt(n) : fmt(from)}</span>
}

/** The fade behind a block of type: a soft patch of the sky's colour, the tree out of focus under it.
 *  On a wide screen an ellipse round the words; on a phone a band from the words to the edge. */
function useFade(block: React.RefObject<HTMLDivElement | null>, fade: React.RefObject<HTMLDivElement | null>, mode: 'normal' | 'soft', onPlace?: (b: DOMRect | null) => void) {
  useLayoutEffect(() => {
    const place = () => {
      const el = block.current, d = fade.current
      if (!el || !d) return
      // (measured where it comes to rest: less the offset it is rising or falling from just now)
      const dy = new DOMMatrixReadOnly(getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform).m42
      const S = el.parentElement!.getBoundingClientRect(), b0 = el.getBoundingClientRect(), b = new DOMRect(b0.x, b0.y - dy, b0.width, b0.height), W = S.width, H = S.height
      const wide = wideOf(W), top = el.classList.contains('top')
      const right = Math.max(...[...el.children].map((ch) => { const r = document.createRange(); r.selectNodeContents(ch); return r.getBoundingClientRect().right }))
      const tw = right - b.left, th = b.height
      const PX = wide ? Math.max(250, tw * 0.7) : 0, PY = wide ? Math.max(220, th * 0.75) : 0
      const L = wide ? b.left - S.left - PX : -40, R = wide ? right - S.left + PX : W + 40
      const T = top ? -40 : b.top - S.top - (wide ? PY : 76), B = top ? b.bottom - S.top + 90 : wide ? b.bottom - S.top + PY : H + 40
      d.style.cssText = `left:${L}px;top:${T}px;width:${R - L}px;height:${B - T}px`
      d.classList.toggle('soft', mode === 'soft')
      d.classList.toggle('wide', wide)
      d.classList.toggle('top', !wide && top)
      onPlace?.(b)
    }
    place()
    // once the type has its fonts, and whenever the screen changes size
    void document.fonts?.ready.then(place)
    window.addEventListener('resize', place)
    return () => { window.removeEventListener('resize', place); onPlace?.(null) }
  }, [block, fade, mode, onPlace])
}

/** Shrink a line until it fits its column (a long repo name), and the tree's name to two lines at most. */
function useFit(ref: React.RefObject<HTMLElement | null>, lines = 1) {
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current
      if (!el) return
      el.style.fontSize = ''
      let s = parseFloat(getComputedStyle(el).fontSize)
      const wd = () => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect() }
      const lh = () => parseFloat(getComputedStyle(el).lineHeight) || s
      const over = () => lines === 1 ? wd().width > el.parentElement!.clientWidth : Math.round(el.getBoundingClientRect().height / lh()) > lines
      while (over() && s > 30) { s -= 2; el.style.fontSize = s + 'px' }
    }
    fit()
    void document.fonts?.ready.then(fit)
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [ref, lines])
}

/** One highlight: the kicker with its painted icon, the big number, the unit, one sentence, and a list, a chart or a quote. */
const HighlightView = memo(function HighlightView({ h, model, onPlace }: { h: Highlight; model: TreeModel; onPlace: (b: DOMRect | null) => void }) {
  const block = useRef<HTMLDivElement>(null), fade = useRef<HTMLDivElement>(null)
  useFade(block, fade, 'normal', onPlace)
  return (
    <>
      <div className="hl-fade hv" ref={fade} aria-hidden />
      <div className={`hl hv ${h.cls ?? ''}`} ref={block} role="status">
        <p className="hl-kick"><img alt="" src={iconURL(h.icon, model)} />{h.kicker}</p>
        {h.hero && (
          <p className={`hl-hero ${h.hero.size ?? ''}`}>
            {h.hero.n !== undefined ? <Count n={h.hero.n} dec={h.hero.dec} id={h.id} /> : h.hero.text}
            {h.hero.small && <small className={h.hero.small === '%' ? `pct ${/7$/.test(String(h.hero.n)) ? 'after7' : ''}` : ''}>{h.hero.small}</small>}
          </p>
        )}
        {h.unit && <p className={`hl-unit ${h.list ? 'head' : ''}`}>{h.unit}</p>}
        {h.say && <p className="hl-say">{h.say}</p>}
        {h.list && (
          <ol className="hl-list">
            {h.list.map((x, i) => <li key={x.name}><i>{i + 1}</i><span>{x.name}</span><b>{Math.round(x.share * 100)}%</b><u style={{ '--v': x.share } as React.CSSProperties} /></li>)}
          </ol>
        )}
        {h.line && <p className={`hl-line ${h.opt ? 'opt' : ''}`}><Rich text={h.line} /></p>}
        {h.chart && <Chart c={h.chart} />}
      </div>
    </>
  )
})

/** The 24 hours of the day (or the 12 months) as bars, the top one lit. */
function Chart({ c }: { c: NonNullable<Highlight['chart']> }) {
  const mx = Math.max(1, ...c.values), n = c.values.length
  return (
    <div className={`hl-chart ${c.months ? 'm12' : ''}`} aria-hidden>
      {c.values.map((v, i) => <i key={i} className={i === c.top ? 'top' : ''} style={{ gridColumn: i + 1, '--v': (v / mx).toFixed(3) } as React.CSSProperties} />)}
      {c.months
        ? c.values.map((_, i) => <u key={i} className={i === c.top ? 'top' : ''} style={{ gridColumn: i + 1 }}>{MONTHS[i][0]}</u>)
        : <>{c.labels.map(([i, s]) => <u key={i} style={{ gridColumn: `${i + 1} / span 4` }}>{s}</u>)}<u className="top" style={{ gridColumn: `${Math.max(1, Math.min(n - 2, c.top))} / span 3` }}>{c.topLabel}</u></>}
    </div>
  )
}

/** The opening: whose year, in one line, what grows on the tree, and the way in. */
const Opening = memo(function Opening({ data, model, o, onGo }: { data: YearData; model: TreeModel; o: ReturnType<typeof openingOf>; onGo: () => void }) {
  const top = useRef<HTMLDivElement>(null), topFade = useRef<HTMLDivElement>(null)
  const bot = useRef<HTMLDivElement>(null), botFade = useRef<HTMLDivElement>(null)
  const name = useRef<HTMLParagraphElement>(null)
  useFade(top, topFade, 'soft')
  useFade(bot, botFade, 'normal')
  useFit(name)
  void data
  const key = (
    <div className="hl-key">
      <div><img alt="" src={iconURL('leaf', model)} /><span><b>Leaves</b><br />commits</span></div>
      <div><img alt="" src={iconURL('blossom', model)} /><span><b>Blossoms</b><br />releases</span></div>
      <div><img alt="" src={iconURL('bird:', model)} /><span><b>Birds</b><br />{o.birds}</span></div>
      <div><img alt="" src={iconURL('fruit', model)} /><span><b>Golden fruit</b><br />busiest day</span></div>
    </div>
  )
  return (
    <>
      <div className="hl-fade ov" ref={topFade} aria-hidden />
      <div className="hl-fade ov only-narrow" ref={botFade} aria-hidden />
      <div className="hl ov open top" ref={top}>
        <p className="hl-kick">{o.kick}</p>
        <p className="hl-hero mid" ref={name}>{o.name}</p>
        <p className="hl-unit sub">{o.sub}</p>
        <div className="only-wide">{key}<button className="hl-cta" onClick={onGo}>Grow the tree ↓</button><p className="hl-how"><span className="by-mouse">Then scroll, or press Space, for each moment of the year</span><span className="by-touch">Then tap, or swipe up, for each moment of the year</span></p></div>
      </div>
      <div className="hl ov open bot only-narrow" ref={bot}>
        {key}
        <button className="hl-cta" onClick={onGo}>Grow the tree</button>
        <p className="hl-how"><span className="by-mouse">Then scroll, or press Space, for each moment of the year</span><span className="by-touch">Then tap, or swipe up, for each moment of the year</span></p>
      </div>
    </>
  )
})

/** The finale: the whole tree, its name and why, the three numbers the card carries, and the card. */
/** quick: 1 after a jump (the picture is already there), 2 from the year's total (the words wait for the tree to settle). */
const Finale = memo(function Finale({ model, f, onCard, out, quick: qk, held }: { model: TreeModel; f: ReturnType<typeof finaleOf>; onCard: () => void; out: boolean; quick: 0 | 1 | 2; held: boolean }) {
  const quick = qk > 0, late = qk === 2
  const top = useRef<HTMLDivElement>(null), topFade = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { topFade.current?.classList.toggle('out', out); topFade.current?.classList.toggle('quick', quick); topFade.current?.classList.toggle('late', late); topFade.current?.classList.toggle('held', held) }, [out, quick, late, held])
  const name = useRef<HTMLParagraphElement>(null)
  useFade(top, topFade, 'normal')
  useFit(name, 2)
  const facts = <div className="hl-tot">{f.facts.map((x) => <div key={x.label}><b>{x.n}</b>{x.short ? <><span className="long">{x.label}</span><span className="short">{x.short}</span></> : x.label}</div>)}</div>
  const cta = <button className="hl-cta" onClick={onCard}>See the share card →</button>
  // a night name's moon, over the shade behind the words (the sky's own moon is under it, softened)
  const moon = Math.max(0, Math.min(1, (skyOf(model.name.word) - 335) / 25))
  return (
    <>
      {moon > 0 && <div className={`fin-moon ${out ? 'out' : ''} ${held && !out ? 'held' : ''}`} style={{ '--ma': moon } as React.CSSProperties} aria-hidden><i /></div>}
      <div className="hl-fade fv" ref={topFade} aria-hidden />
      <div className={`hl fin top ${out ? 'out' : ''} ${quick ? 'quick' : ''} ${late ? 'late' : ''} ${held ? 'held' : ''}`} ref={top}>
        <p className="hl-kick"><span>{f.kick.split(f.kickName).map((x, i) => <Fragment key={i}>{i > 0 && <span className="nw">{f.kickName}</span>}{x}</Fragment>)}</span></p>
        <h1 className="hl-hero mid" ref={name}>{f.title}</h1>
        <p className="hl-why">{f.why.map((w) => <span key={w.b}><b>{w.b}</b>{w.rest}</span>)}</p>
        <div className="only-wide">{facts}{cta}</div>
      </div>
      <div className={`hl fin bot only-narrow ${out ? 'out' : ''} ${quick ? 'quick' : ''} ${late ? 'late' : ''} ${held ? 'held' : ''}`}>{facts}{cta}</div>
    </>
  )
})
