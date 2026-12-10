// Paints the tree as it stands on day `t`, in its meadow. Pure canvas 2D, so it also draws the share card.
// The wood is a handful of batched path fills (shadow, body, highlight); the leaves and blossoms are
// pre-painted sprites (sprites.ts) stamped with drawImage, so a full crown stays cheap every frame.
import type { TreeModel, Branch, Leaf } from './model'
import { FAM } from './model'
import { drawBack, drawFront, drawGround, clamp01, hash, palette, mixc, rgb, type SceneOpts } from './scene'
import * as SP from './sprites'
import { drawCritters, setCritterDetail } from './critters'
import { CLEAR, seasonMix, weatherAt } from './weather'
import { SPRAY, drawDeep, drawSprays, nearOf, poseFlowers, type NearSpec, type SprayCtx } from './paint'

export interface View { s: number; x0: number; gy: number }

/** Fit the finished tree into a box, ground at `groundFrac` of the height. */
export function fit(m: TreeModel, W: number, H: number, groundFrac = 0.86, top = 0.06): View {
  const w = m.bounds.maxX - m.bounds.minX + 0.12
  const s = Math.min((W * 0.94) / w, (H * (groundFrac - top)) / (m.bounds.maxY + 0.04))
  return { s, x0: W / 2 - s * (m.bounds.minX + m.bounds.maxX) / 2, gy: H * groundFrac }
}
/** Fit a box of tree space (the tree as it stands now) into the screen box, ground fixed. */
export function fitBox(b: { minX: number; maxX: number; maxY: number }, W: number, H: number, groundFrac: number, top: number, xOff = 0): View {
  const w = b.maxX - b.minX + 0.12
  const s = Math.min((W * 0.94) / w, (H * (groundFrac - top)) / (b.maxY + 0.04))
  return { s, x0: xOff + W / 2 - s * (b.minX + b.maxX) / 2, gy: H * groundFrac }
}

// leaves and blossoms don't shrink with the tree as much as the wood does: a sapling's leaves are leaf-sized
export const LEAF_EXP = 0.3
const WOOD_EXP = 0.45
/** The wind was tuned at about this many pixels per tree unit: closer than that, it sways no further in pixels. */
const WIND_REF = 1100, FLUTTER_REF = 1700

/** The view to use for tree-space positions on day t (hit tests, effects): the camera, scaled by how grown the tree is. */
export function treeView(m: TreeModel, t: number, v: View): View {
  return { s: v.s * m.scale(t), x0: v.x0, gy: v.gy }
}

/** How big the tree is on each day, in drawn units, for a camera that follows it as it grows. */
export function boundsTimeline(m: TreeModel) {
  const n = Math.max(1, Math.ceil(m.end - m.start) + 3)
  const box = Array.from({ length: n }, () => ({ minX: -0.06, maxX: 0.06, maxY: 0 }))
  const lam = new Float32Array(m.limbs.length)
  let lr = 0
  for (const l of m.leaves) lr = Math.max(lr, l.r)
  for (let d = 0; d < n; d++) {
    const t = m.start + d, b = box[d]
    for (let i = 0; i < lam.length; i++) lam[i] = m.lam(i, t)
    const put = (limb: number, x: number, y: number) => {
      if (limb >= 0) { const L = m.limbs[limb], k = lam[limb]; x = L.ax + (x - L.ax) * k; y = L.ay + (y - L.ay) * k }
      if (x < b.minX) b.minX = x
      if (x > b.maxX) b.maxX = x
      if (y > b.maxY) b.maxY = y
    }
    for (const br of m.branches) for (let i = 0; i < br.xs.length; i += 2) if (br.ts[i] <= t) put(br.limb, br.xs[i], br.ys[i])
    for (const l of m.leaves) if (l.t <= t) put(l.limb, l.bx, l.by)
  }
  return (t: number) => {
    const b = box[Math.max(0, Math.min(n - 1, Math.floor(t - m.start)))]
    const G = m.scale(t), r = lr * Math.pow(G, LEAF_EXP)
    return { minX: b.minX * G - r, maxX: b.maxX * G + r, maxY: Math.max(b.maxY, m.trunkAt(t) + 0.03) * G + r }
  }
}

// The typical leaf clump radius of a tree, in tree units: what the camera and the sprite detail go by.
const clumpRs = new WeakMap<TreeModel, number>()
export function clumpR(m: TreeModel) {
  let r = clumpRs.get(m)
  if (r === undefined) {
    const rs = m.leaves.map((l) => l.r).sort((a, b) => a - b)
    r = rs.length ? rs[rs.length >> 1] : 0.05
    clumpRs.set(m, r)
  }
  return r
}
// Sprite detail (sprites.ts): 1 for far views; close up, one higher level picked for this screen
// and kept, so there are only ever two sets of atlases.
const KMAX = +(new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get('k') ?? 2.5)
let hiDetail = 0
function detailFor(clumpPx: number, dev: number) {
  const need = (clumpPx * dev) / SP.CLUMP_R
  if (need < (SP.detail() > 1 ? 1.05 : 1.3)) return 1
  if (!hiDetail) {
    // what the sharpest this screen gets would ask for (the governor caps the pixel ratio at 2)
    const best = (clumpPx * Math.min(2, Math.max(dev, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1))) / SP.CLUMP_R
    hiDetail = Math.min(KMAX, Math.max(1.5, Math.ceil(best * 0.85 * 2) / 2))
  }
  return hiDetail
}

// a bark texture, made once: streaks and knots
let barkPat: CanvasPattern | null | undefined
function bark(g: CanvasRenderingContext2D) {
  if (barkPat !== undefined) return barkPat
  try {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256
    const b = c.getContext('2d')!
    for (let i = 0; i < 70; i++) {
      const x = hash(i) * 64, w = 1 + hash(i + 1) * 3
      b.strokeStyle = `rgba(0,0,0,${0.15 + hash(i + 2) * 0.35})`; b.lineWidth = w
      b.beginPath(); b.moveTo(x, -10)
      for (let y = 0; y <= 266; y += 16) b.lineTo(x + Math.sin(y * 0.05 + i) * 3, y)
      b.stroke()
    }
    for (let i = 0; i < 30; i++) { b.strokeStyle = `rgba(255,235,200,${0.08 + hash(i + 9) * 0.12})`; b.lineWidth = 1; const x = hash(i + 5) * 64; b.beginPath(); b.moveTo(x, hash(i + 6) * 256); b.lineTo(x + 1, hash(i + 6) * 256 + 20 + hash(i + 7) * 40); b.stroke() }
    for (let i = 0; i < 5; i++) { b.strokeStyle = 'rgba(0,0,0,.4)'; b.lineWidth = 2; b.beginPath(); b.ellipse(hash(i + 20) * 64, hash(i + 21) * 256, 3, 7, 0, 0, Math.PI * 2); b.stroke() }
    barkPat = g.createPattern(c, 'repeat')
  } catch { barkPat = null }
  return barkPat
}

export const toPx = (v: View, x: number, y: number) => [v.x0 + x * v.s, v.gy - y * v.s] as const
export const toTree = (v: View, px: number, py: number) => [(px - v.x0) / v.s, (v.gy - py) / v.s] as const

export interface DrawOpts {
  /** false: no weather, whatever the day (the share card). */
  weather?: boolean; time?: number; hover?: { x: number; y: number } | null; background?: boolean
  /** 0..1: the seed falls, lands, then sprouts */ plant?: number
  /** Freeze the wind and the weather (for the share card). */ still?: boolean
  /** Paint the sky and seasons as if it were this day (the card uses a golden evening). */ sceneT?: number
  /** Extra wind, from scrolling fast or a tap on the tree. */ gust?: number
  /** 0..1, default 1: lower skips some hidden detail (back leaves, bark grain) when frames run long. */ quality?: number
  /** The climbing camera's scale: with it, a view about that close is drawn as the close view (paint.ts). */ near?: NearSpec
}

// scratch buffers for one branch's points, reused every frame
let PX = new Float32Array(64), PY = new Float32Array(64), PR = new Float32Array(64), trunkR = new Float32Array(64), lamNow = new Float32Array(16)
// the trunk's on-screen centre line and radius, for branches to find their way out of it
let TX = new Float32Array(64), TY = new Float32Array(64), TW = new Float32Array(64)
type RGBc = [number, number, number]
const smooth = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)

export function drawTree(g: CanvasRenderingContext2D, m: TreeModel, t: number, W: number, H: number, v: View, o: DrawOpts = {}) {
  const time = o.time ?? 0
  const st = o.sceneT ?? t
  const still = o.still || o.time === undefined
  const quality = o.quality ?? 1
  // The weather of a quiet stretch (weather.ts). Only snow lies on the tree itself: rain, fog and a
  // dry spell are in the air, the light and the bark. Snow comes on in three steps, so the leaf
  // sprites and the cached crown are re-tinted three times and not on every frame of the fade.
  const wth = o.weather === false ? CLEAR : weatherAt(m, t)
  const snow = Math.round(wth.snow * 3) / 3
  // a thin line of frost on the limbs in any winter, deep snow when the winter is quiet too
  const frost = Math.max(wth.snow, seasonMix(st).winter * 0.3)
  const pal = palette(st)
  const scene: SceneOpts = { t: st, time, W, H, gy: v.gy, cx: v.x0, wx: wth, still }
  if (o.background !== false) { drawBack(g, scene); drawGround(g, scene) }

  const plant = o.plant ?? 1
  const LAND = 0.28
  const sprout = clamp01((plant - 0.4) / 0.6)
  const ease = 1 - Math.pow(1 - sprout, 3)
  const [bx0, by0] = toPx(v, 0, 0)

  // the planting: a seed falls, lands in a puff of soil, and a sprout pushes up
  if (plant < 1) {
    if (plant < LAND) {
      const k = plant / LAND, y = -30 + (by0 - 6 + 30) * k * k
      const trail = g.createLinearGradient(bx0, y - 120 * k, bx0, y)
      trail.addColorStop(0, 'rgba(255,236,170,0)'); trail.addColorStop(1, 'rgba(255,236,170,.7)')
      g.strokeStyle = trail; g.lineWidth = 4; g.lineCap = 'round'
      g.beginPath(); g.moveTo(bx0, y - 120 * k); g.lineTo(bx0, y); g.stroke()
      seed(g, bx0, y, plant * 20)
    } else {
      const k = clamp01((plant - LAND) / 0.35)
      // soil mound
      g.fillStyle = `rgba(92,62,38,${1 - clamp01((plant - 0.85) / 0.15)})`
      g.beginPath(); g.ellipse(bx0, by0 + 2, 18 * Math.min(1, k * 3), 6, 0, Math.PI, 0); g.fill()
      if (plant < 0.5) seed(g, bx0, by0 - 5, 0.3)
      // dust
      for (let i = 0; i < 14; i++) {
        const a = Math.PI * (1.05 + 0.9 * hash(i + 1)), sp = 30 + 50 * hash(i + 2)
        const x = bx0 + Math.cos(a) * sp * k, y = by0 + Math.sin(a) * sp * k * 0.8 + 60 * k * k
        g.fillStyle = `rgba(120,86,52,${(1 - k) * 0.9})`; g.beginPath(); g.arc(x, y, 2 + 2 * hash(i + 3), 0, Math.PI * 2); g.fill()
      }
      // a ring of light
      const r = clamp01((plant - LAND) / 0.4)
      g.strokeStyle = `rgba(255,240,190,${(1 - r) * 0.8})`; g.lineWidth = 3
      g.beginPath(); g.ellipse(bx0, by0, 20 + r * 160, (20 + r * 160) * 0.3, 0, 0, Math.PI * 2); g.stroke()
    }
  }
  if (sprout <= 0) { if (o.background !== false) drawFront(g, scene); return }

  // everything on a limb moves out with it as it lengthens through the year
  m.pose(t)
  if (lamNow.length < m.limbs.length) lamNow = new Float32Array(m.limbs.length)
  for (let i = 0; i < m.limbs.length; i++) lamNow[i] = m.lam(i, t)
  // scale: the whole tree grows; wood thickens a little slower, leaves stay leaf-sized
  const G = m.scale(t) * (0.3 + 0.7 * ease)
  const S = v.s * G
  const thick = v.s * Math.pow(G, WOOD_EXP) * (0.4 + 0.6 * ease)
  const leafK = v.s * Math.pow(G, LEAF_EXP)
  // how sharp the sprites need to be for this zoom (sprites.ts): close up, bigger cells
  const tf = g.getTransform(), dev = Math.hypot(tf.a, tf.b) || 1
  const detail = detailFor(clumpR(m) * leafK, dev)
  SP.setDetail(detail)
  setCritterDetail(detail > 1 ? 2 : 1)
  // Close to the climbing camera's own zoom the crown is drawn as twigs of single leaves (paint.ts);
  // pulled back (the finale) as clumps. Between the two, one fades into the other.
  const nearSet = o.near && !still ? nearOf(m, o.near) : null
  const ratio = nearSet ? (v.s * m.scale(t)) / o.near!.px(t) : 0
  const farA = nearSet ? 1 - smooth((ratio - 0.55) / 0.3) : 1, nearA = 1 - farA
  const sprayR = nearSet ? o.near!.leaf * SPRAY : 0
  if (nearSet && nearA > 0.5) poseFlowers(m, nearSet, (o.near!.leaf * 0.9) / S)
  // what sits in the tree (flowers, birds, the fruit, the critters) is sized by the leaves around it
  const lifeK = leafK * farA + (sprayR / clumpR(m)) * nearA
  // wind: the higher up, the more it moves
  // (a dry spell is dead still: only a tap or the scroll stirs the tree)
  const gust = (0.6 + 0.4 * Math.sin(time * 0.45) + 0.25 * Math.sin(time * 1.3)) * (1 - wth.dry) + (o.gust ?? 0) * 3
  const windA = still ? 0 : 0.0055 * gust * Math.min(1, WIND_REF / S)
  const wph = time * 1.5
  const wx = (y: number) => windA * y * y * Math.sin(wph + y * 3.1)
  const X = (x: number, y: number) => v.x0 + (x + wx(y)) * S
  const Y = (y: number) => v.gy - y * S

  // light: the sun crosses the sky over the year, so the lit side swings from left to right
  const f = clamp01(st / 366)
  const sunR = smooth((f - 0.3) / 0.4)
  const [lx, ly] = (() => { const x = -0.8 + 1.6 * sunR, y = -1, l = Math.hypot(x, y); return [x / l, y / l] })()
  const dim = pal.dusk * 0.4
  const tint: SP.Tint = { dim: dim * 0.75, snow }

  // The leaves are cached in two layers (the back of the crown and the lit front). A full repaint
  // happens only when the tree has really changed (scrolling back, a step in the light or season,
  // a big zoom, limbs lengthening) and at most every third frame. Otherwise leaves that have
  // finished opening are stamped onto the layer as they arrive, leaves still opening are drawn
  // live on top, and each layer is drawn with one call, swayed as a whole.
  frameNo++
  const X0 = (x: number, _y: number) => v.x0 + x * S
  const popDur = popDurOf(m)
  let visible = 0
  for (const l of m.leaves) if (l.t <= t) visible++
  // (close up a clump is big, and a few hundred stamped every frame is a lot of pixels: cache early)
  const cache = !still && visible >= 80 && farA > 0.01
  const deepOn = !still && nearA > 0.01
  const turnQ = m.style.autumn.length ? Math.round(8.6 * clamp01((st - 258) / 62)) : 0
  const key = `${Math.round(dim / 0.04)}|${Math.round(snow * 3)}|${Math.round(sunR / 0.1)}|${turnQ}|${quality.toFixed(2)}|${detail}`
  // the back of the crown is cached at half the screen's resolution on a dense screen, and at no
  // more than three quarters once the governor has stepped down (it is shade behind the lit leaves)
  // (the deep of the crown, in the close view, is painted small on purpose: stretched to the screen it is out of focus)
  const kWant = [dev > 1.3 ? dev * 0.5 : quality < 0.99 ? Math.min(dev, 0.75) : dev, dev, 0.3]
  const need = [0, 1, 2].map((i) => {
    const L = layers[i]
    if (i < 2 ? !cache : !deepOn) return 0
    if (!L || L.m !== m || L.k !== kWant[i]) return 2
    if (L.key !== key && time - L.when > 0.5) return 1
    // scrolled back: at once. Leaves ageing: within a few days of the year, but a fast scroll
    // doesn't repaint for that more than three times a second
    if (t < L.settled - 0.02 || (t - L.t > 6 && time - L.when > 0.3)) return 1
    if (Math.abs(S / L.S - 1) > 0.15 || L.overflow) return 1
    if (L.open && !covers(L, S, v, W, H)) return 1
    for (let j = 0; j < m.limbs.length; j++) if (Math.abs(lamNow[j] - L.lam[j]) > 0.03) return 1
    return 0
  })
  const full = [need[0] === 2, need[1] === 2, need[2] === 2]
  // one repaint at a time, and no more often than every third frame (every sixth when frames run long)
  if (!full[0] && !full[1] && !full[2] && frameNo - lastFull >= (quality >= 0.99 ? 3 : 6)) {
    let pick = -1
    for (let i = 0; i < 3; i++) if (need[i] && (pick < 0 || layers[i]!.frame < layers[pick]!.frame)) pick = i
    if (pick >= 0) full[pick] = true
  }
  if (full[0] || full[1] || full[2]) lastFull = frameNo

  // wood colours for today
  const warm = mixc([255, 190, 130], [255, 255, 255], 1 - pal.dusk * 0.6)
  let body = mixc([112, 80, 56], [42, 32, 50], dim)
  let shadow = mixc([50, 34, 28], [22, 18, 34], dim)
  let light = mixc(mixc([182, 140, 98], warm, 0.25), [74, 60, 84], dim * 0.7)
  body = mixc(body, pal.horizon, 0.07); shadow = mixc(shadow, pal.top, 0.08)
  if (wth.snow > 0) { body = mixc(body, [196, 202, 214], wth.snow * 0.18); light = mixc(light, [236, 240, 248], wth.snow * 0.3) }
  // wet bark is dark with a cool sheen; in fog it fades; in a dry spell it bakes pale
  if (wth.rain > 0) { body = mixc(body, [44, 38, 44], wth.rain * 0.5); shadow = mixc(shadow, [14, 14, 24], wth.rain * 0.4); light = mixc(light, [150, 164, 184], wth.rain * 0.45) }
  if (wth.fog > 0) { body = mixc(body, [150, 150, 152], wth.fog * 0.42); shadow = mixc(shadow, [112, 114, 120], wth.fog * 0.42); light = mixc(light, [198, 198, 198], wth.fog * 0.42) }
  if (wth.dry > 0) { body = mixc(body, [156, 126, 88], wth.dry * 0.32); light = mixc(light, [236, 206, 150], wth.dry * 0.4) }
  const inner = mixc(body, shadow, 0.35)

  // how much of each week has grown in, as commits: that flow is what thickens the wood below it
  const U = m.units, flow = new Float32Array(U.length)
  let all = 0
  for (let i = 0; i < U.length; i++) { const u = U[i]; flow[i] = u.commits * smooth((t - u.t0) / u.grow); all += flow[i] }
  const k = m.style.trunkR / Math.sqrt(m.total)
  const RMIN = 0.0016
  const base = new Float32Array(m.branches.length)
  const bs = m.branches
  // the trunk carries everything that grows above each point of it, plus a little for its own leader
  const trunk = bs[0], NT = trunk.xs.length
  const above = new Float32Array(NT)
  for (let bi = 1; bi < bs.length; bi++) {
    const b = bs[bi]
    if (b.kind !== 1 || b.parent !== 0) continue
    let fl = 0
    for (let i = b.u0; i < b.u1; i++) fl += flow[i]
    above[b.at] += fl
  }
  if (trunkR.length < NT) trunkR = new Float32Array(NT)
  const TR = trunkR
  const sapR = m.style.trunkR * (0.14 + 0.5 * m.sapling.size)
  {
    let acc = all * 0.06
    for (let i = NT - 1; i >= 0; i--) { acc += above[i]; TR[i] = Math.max(sapR * (1 - 0.5 * i / NT), k * Math.sqrt(acc)) }
    // smooth the steps where limbs leave
    for (let pass = 0; pass < 3; pass++) for (let i = 1; i < NT - 1; i++) TR[i] = Math.max(TR[i + 1], (TR[i - 1] + TR[i] * 2 + TR[i + 1]) / 4)
    for (let i = 0; i < NT; i++) TR[i] *= trunk.taper[i]
  }

  // the trunk's contact with the ground
  {
    const r0 = TR[0] * thick
    const sx = bx0, sy = by0
    const sh = g.createRadialGradient(sx, sy, 0, sx, sy, r0 * 4 + 6)
    sh.addColorStop(0, `rgba(25,20,18,${0.35 * (1 - snow * 0.5)})`); sh.addColorStop(1, 'rgba(25,20,18,0)')
    g.save(); g.translate(sx, sy); g.scale(1, 0.3); g.translate(-sx, -sy)
    g.fillStyle = sh; g.beginPath(); g.arc(sx, sy, r0 * 4 + 6, 0, Math.PI * 2); g.fill()
    g.restore()
  }

  // the wood, as three batched layers: a dark silhouette, the body, and the lit edge
  // limbs reaching away from us go behind the trunk, the rest in front of it
  const back = woodSet(frost), front = woodSet(frost), pTrunk = new Path2D()
  let trunkTopX = bx0, trunkTopY = by0, nT = 0
  for (let bi = 0; bi < bs.length; bi++) {
    const b = bs[bi]
    // base radius from the commits flowing through it
    let r: number
    if (b.kind === 0) r = TR[0]
    else if (b.kind === 4) r = TR[0] * 0.5 * Math.sqrt(b.share / 0.2)
    else {
      let fl = 0
      for (let i = b.u0; i < b.u1; i++) fl += flow[i]
      r = Math.max(RMIN, k * Math.sqrt(fl * b.share))
      r = Math.min(r, (b.parent === 0 ? TR[b.at] : base[b.parent] * bs[b.parent].taper[b.at]) * 0.85)
    }
    base[bi] = r
    const isBack = b.z < -0.2
    // how far it has grown
    const n = b.xs.length
    if (t < b.ts[0]) continue
    let end = 0
    while (end < n - 1 && b.ts[end + 1] <= t) end++
    let fr = 0
    if (end < n - 1) { const d = b.ts[end + 1] - b.ts[end]; fr = d > 0 ? clamp01((t - b.ts[end]) / d) : 1 }
    let cnt = 0
    if (PX.length < n + 2) { PX = new Float32Array(n + 8); PY = new Float32Array(n + 8); PR = new Float32Array(n + 8) }
    const lb = b.limb >= 0 ? m.limbs[b.limb] : null, lk = lb ? lamNow[b.limb] : 1
    const ax = lb ? lb.ax : 0, ay = lb ? lb.ay : 0
    for (let i = 0; i <= end; i++) {
      const x = ax + (b.xs[i] - ax) * lk, y = ay + (b.ys[i] - ay) * lk
      PX[cnt] = X(x, y); PY[cnt] = Y(y); PR[cnt] = (b.kind === 0 ? TR[i] : r * b.taper[i]) * thick; cnt++
    }
    if (end < n - 1 && fr > 0) {
      const x0 = b.xs[end] + (b.xs[end + 1] - b.xs[end]) * fr, y0 = b.ys[end] + (b.ys[end + 1] - b.ys[end]) * fr
      const x = ax + (x0 - ax) * lk, y = ay + (y0 - ay) * lk
      PX[cnt] = X(x, y); PY[cnt] = Y(y); PR[cnt] = (b.kind === 0 ? TR[end] : r * b.taper[end]) * thick * 0.3; cnt++
    } else if (end < n - 1) PR[cnt - 1] *= 0.3
    // a growing branch ends in a bud, not a cut: carry it on to a point
    if (end < n - 1 && cnt >= 2 && b.kind !== 0) {
      const dx = PX[cnt - 1] - PX[cnt - 2], dy = PY[cnt - 1] - PY[cnt - 2], l = Math.hypot(dx, dy) || 1, e = PR[cnt - 1] * 2.2
      PX[cnt] = PX[cnt - 1] + (dx / l) * e; PY[cnt] = PY[cnt - 1] + (dy / l) * e; PR[cnt] = PR[cnt - 1] * 0.08; cnt++
    }
    if (cnt < 2) continue
    if (b.kind === 0) {
      trunkTopX = PX[cnt - 1]; trunkTopY = PY[cnt - 1]
      if (TX.length < cnt) { TX = new Float32Array(cnt + 8); TY = new Float32Array(cnt + 8); TW = new Float32Array(cnt + 8) }
      for (let i = 0; i < cnt; i++) { TX[i] = PX[i]; TY[i] = PY[i]; TW[i] = PR[i] }
      nT = cnt
    }
    // the trunk and its roots are painted as one shaded column (below); branches are tubes
    if (b.kind === 0 || b.kind === 4) { tubeOutline(pTrunk, cnt, 1); continue }
    // a branch flares a little where it leaves its parent
    // (a limb starts narrow at the trunk's heart, hidden by the trunk, and flares as it leaves)
    if (b.parent === 0) { PR[1] *= 1.15; PR[0] *= 0.45 } else PR[0] *= 1.25
    // the part of a branch inside its parent gets no shading of its own
    let skip = 0
    if (b.parent === 0) {
      while (skip < cnt - 2 && nT > 1 && PY[skip] > TY[nT - 1]) {
        let j = 0
        while (j < nT - 1 && TY[j + 1] > PY[skip]) j++
        if (Math.abs(PX[skip] - TX[j]) > TW[j] * 0.92) break
        skip++
      }
    } else {
      const pr = base[b.parent] * bs[b.parent].taper[b.at] * thick
      while (skip < cnt - 2 && Math.hypot(PX[skip] - PX[0], PY[skip] - PY[0]) < pr * 1.05) skip++
    }
    const w = isBack ? back : front
    // a limb in front of the trunk comes out of its bark rather than being drawn across it
    addTube(b, cnt, w.shadow, b.kind >= 2 ? w.inner : w.body, w.light, w.snow, lx, ly, skip)
  }
  const paintWood = (g: CanvasRenderingContext2D, w: WoodSet, rim = true) => {
    if (rim) { g.fillStyle = rgb(shadow); g.fill(w.shadow) }
    g.fillStyle = rgb(inner); g.fill(w.inner)
    g.fillStyle = rgb(body); g.fill(w.body)
    g.fillStyle = rgb(light, 0.85); g.fill(w.light)
    if (w.snow) { g.fillStyle = `rgba(246,249,255,${0.92 * frost})`; g.fill(w.snow) }
  }

  // back to front: the far side of the crown, the limbs behind the trunk, the shaded leaves,
  // the trunk, the limbs in front of it, then the lit leaves
  const screen = { x0: 0, y0: 0, x1: W, y1: H, mark: false, over: false }
  const leavesOf = (lg: CanvasRenderingContext2D, layer: 0 | 1 | 2, XX: typeof X, YY: typeof Y, lk: number, tm: number, from: number, to: number, box: Box) =>
    drawLeaves(lg, m, t, st, lk, XX, YY, tint, sunR, tm, still, quality, snow, layer, from, to, box, popDur)
  const sway = { S, x0: v.x0, gy: v.gy, wx }
  /** Bring layer i up to date: repaint it whole, or stamp on the leaves that have finished opening. */
  const layer = (i: 0 | 1 | 2) => {
    const kinds: (0 | 1 | 2)[] = i === 0 ? [0, 1] : [2]
    const settle = t - popDur
    // (the deep layer holds clumps a twig's size and more: its "leafK" is that radius in pixels)
    const lk = i === 2 ? sprayR * 1.3 : leafK
    const into = (lg: CanvasRenderingContext2D, XX: typeof X, YY: typeof Y, k: number, from: number, box: Box) => {
      if (i === 2) drawDeep(lg, m, t, st, k, XX, YY, tint, sunR, from, settle, box)
      else for (const kd of kinds) leavesOf(lg, kd, XX, YY, k, 0, from, settle, box)
    }
    if (full[i]) {
      const L = layerFor(i, m, t, key, S, v, kWant[i], X0, Y, i === 2 ? (lk / clumpR(m)) * 1.2 : leafK, W, H, Math.max(2, (m.end - m.start) * 0.05))
      if (!L) return null
      Object.assign(L, { settled: settle, when: time, frame: frameNo, leafK: lk, overflow: false })
      if (L.lam.length < lamNow.length) L.lam = new Float32Array(lamNow.length)
      L.lam.set(lamNow.subarray(0, m.limbs.length))
      into(L.g, X0, Y, lk, -Infinity, L.box())
      return L
    }
    const L = layers[i]
    if (!L || L.m !== m) return null
    if (settle > L.settled) {
      const Xc = (x: number, _y: number) => L.vx + x * L.S, Yc = (y: number) => L.gy - y * L.S
      const box = L.box()
      into(L.g, Xc, Yc, L.leafK, L.settled, box)
      if (box.over && i < 2) L.overflow = true
      L.settled = settle
    }
    return L
  }
  // the close view's twigs of leaves, drawn live so every leaf moves on its own
  const sprays: SprayCtx | null = nearSet && nearA > 0.01 ? {
    m, t, st, time, X, Y, lam: lamNow, lx, ly, sunR, tint, leaf: o.near!.leaf, popDur, gust,
    wood: rgb(mixc(body, shadow, 0.3)), woodLit: rgb(light, 0.7), alpha: nearA, W, H,
  } : null
  // A twig is in front of the wood if it's on our side of the crown, grows from thin wood (one off
  // the trunk or a limb comes out from behind it), and doesn't hang across the trunk.
  const inFront = (l: Leaf) => {
    if (l.d < 0.12 || bs[l.ab].kind < 2) return false
    const py = Y(l.y)
    if (nT > 1 && py < TY[0] && py > TY[nT - 1]) {
      let j = 0
      while (j < nT - 2 && TY[j + 1] > py) j++
      if (Math.abs(X(l.x, l.y) - TX[j]) < TW[j] + sprayR * 0.45) return false
    }
    return true
  }
  const now = visible
  // the close view: the soft deep of the crown is behind everything
  if (deepOn) { const L = layer(2); if (L) { g.globalAlpha = nearA; composite(g, soften(L), sway); g.globalAlpha = 1 } }
  if (farA > 0.01) g.globalAlpha = farA
  if (cache) {
    // the limbs behind the trunk, then the back of the crown, then the leaves there still opening
    g.globalAlpha = 1; paintWood(g, back); g.globalAlpha = farA
    const L = layer(0)
    if (L) composite(g, L, sway)
    const from = L ? L.settled : -Infinity
    leavesOf(g, 0, X, Y, leafK, time, from, t, screen)
    leavesOf(g, 1, X, Y, leafK, time, from, t, screen)
  } else if (farA > 0.01) {
    leavesOf(g, 0, X, Y, leafK, time, -Infinity, t, screen)
    g.globalAlpha = 1; paintWood(g, back); g.globalAlpha = farA
    leavesOf(g, 1, X, Y, leafK, time, -Infinity, t, screen)
  } else paintWood(g, back)
  g.globalAlpha = 1
  // the twigs that hang behind the trunk and the limbs in front
  if (sprays) drawSprays(g, sprays, (l) => !inFront(l))
  // the dark rim of the limbs in front goes under the trunk, so they grow out of its bark
  g.fillStyle = rgb(shadow); g.fill(front.shadow)
  // the trunk: lit on the sun's side, with bark grain and the crown's shade near the top
  if (nT > 1) {
    const j = Math.min(nT - 1, Math.floor(nT * 0.25))
    const cx = TX[j], w = Math.max(2, TW[j] * 1.05)
    const gr = g.createLinearGradient(cx - w, 0, cx + w, 0)
    const sunLeft = lx < 0
    const stops: [number, RGBc][] = [[0, mixc(light, body, 0.35)], [0.22, light], [0.5, body], [0.8, mixc(body, shadow, 0.55)], [1, shadow]]
    for (const [u, c] of stops) gr.addColorStop(sunLeft ? u : 1 - u, rgb(c))
    g.fillStyle = gr; g.fill(pTrunk)
    if (quality > 0.4 && TW[0] > 3) {
      g.save(); g.clip(pTrunk)
      const pat = bark(g)
      const tw = TW[j]
      if (pat) { pat.setTransform(new DOMMatrix().translate(bx0, by0).scale(Math.max(0.4, tw / 26), Math.max(0.5, tw / 20))); g.globalAlpha = 0.45; g.fillStyle = pat; g.fillRect(bx0 - tw * 8, trunkTopY - tw * 2, tw * 16 + Math.abs(trunkTopX - bx0), by0 - trunkTopY + tw * 4); g.globalAlpha = 1 }
      const sh = g.createLinearGradient(0, trunkTopY, 0, by0)
      sh.addColorStop(0, rgb(shadow, 0.6)); sh.addColorStop(0.45, rgb(shadow, 0.15)); sh.addColorStop(0.85, rgb(shadow, 0)); sh.addColorStop(1, rgb(shadow, 0.4))
      g.fillStyle = sh; g.fillRect(Math.min(bx0, trunkTopX) - tw * 8, trunkTopY - 2, tw * 16 + Math.abs(trunkTopX - bx0), by0 - trunkTopY + 6)
      g.restore()
    }
  }
  // the squirrel's knothole and the things at the foot of the tree sit on the trunk, under the limbs in front
  const unit = lifeK * 0.035
  const tintC = (c: HTMLCanvasElement) => SP.tinted(c, `critters|${detail > 1 ? 2 : 1}`, tint)
  const air = { cold: seasonMix(st).winter, wet: wth.rain }
  drawCritters(g, m, t, X, Y, unit, time, still, tintC, 'trunk', air)
  paintWood(g, front, false)

  // two baby leaves at the tip, until the first real ones arrive
  if (now === 0) {
    const r = Math.max(5, 0.02 * leafK) * ease
    const c = `hsl(100, 56%, ${44 * (1 - dim)}%)`
    babyLeaf(g, trunkTopX - r * 0.85, trunkTopY - r * 0.3, r, -0.45 - (1 - ease) * 0.8, c)
    babyLeaf(g, trunkTopX + r * 0.85, trunkTopY - r * 0.4, r, Math.PI + 0.55 + (1 - ease) * 0.8, c)
  }
  if (farA > 0.01) g.globalAlpha = farA
  if (cache) {
    const L = layer(1)
    if (L) composite(g, L, sway)
    leavesOf(g, 2, X, Y, leafK, time, L ? L.settled : -Infinity, t, screen)
  } else if (farA > 0.01) leavesOf(g, 2, X, Y, leafK, time, -Infinity, t, screen)
  g.globalAlpha = 1
  if (sprays) drawSprays(g, sprays, inFront)

  drawCritters(g, m, t, X, Y, unit, time, still, tintC, 'front', air)

  // flowers: releases, each in the colours of the season it shipped in
  {
    const atlas = SP.blossoms(tint), glow = SP.glow(), C = SP.blossomCell()
    for (const fl of m.flowers) {
      if (t < fl.t) continue
      const age = t - fl.t
      const pop = Math.min(1, age / Math.max(0.2, Math.min(2, (m.end - m.start) / 30)))
      const kk = pop < 1 ? Math.sin(pop * Math.PI * 0.6) / Math.sin(Math.PI * 0.6) : 1
      const r = Math.max(4, 0.014 * lifeK * (1 - 0.45 * nearA)) * kk
      if (r < 0.5) continue
      const px = X(fl.x, fl.y), py = Y(fl.y)
      if (age < 1.5 && !still) { g.globalAlpha = 0.8 * (1 - age / 1.5); g.drawImage(glow, px - r * 4, py - r * 4, r * 8, r * 8); g.globalAlpha = 1 }
      const d = (r * 2) / 0.8
      g.drawImage(atlas, fl.v * C, fl.s * C, C, C, px - d / 2, py - d / 2, d, d)
    }
  }

  // the golden fruit: the busiest day
  if (m.fruit && t >= m.fruit.t) {
    const px = X(m.fruit.x, m.fruit.y), py = Y(m.fruit.y)
    const pulse = still ? 1 : 1 + 0.12 * Math.sin(time * 2.4)
    const r = Math.max(7, 0.024 * lifeK * (1 - 0.3 * nearA)) * Math.min(1, (t - m.fruit.t) / 2 + 0.2)
    g.globalAlpha = 0.85; g.drawImage(SP.glow(), px - r * 3.4 * pulse, py - r * 3.4 * pulse, r * 6.8 * pulse, r * 6.8 * pulse); g.globalAlpha = 1
    g.strokeStyle = '#5a3d22'; g.lineWidth = Math.max(1.5, r * 0.18); g.lineCap = 'round'
    g.beginPath(); g.moveTo(px, py - r * 0.8); g.quadraticCurveTo(px + r * 0.1, py - r * 1.3, px + r * 0.25, py - r * 1.6); g.stroke()
    babyLeaf(g, px + r * 0.75, py - r * 1.3, r * 0.6, -0.4, '#58a63c')
    const bodyG = g.createRadialGradient(px - r * 0.35, py - r * 0.35, r * 0.1, px, py, r)
    bodyG.addColorStop(0, '#fff3a8'); bodyG.addColorStop(0.35, '#ffcc2e'); bodyG.addColorStop(1, '#e08a0c')
    g.fillStyle = bodyG; g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill()
    if (!still) sparkle(g, px + r * 0.9 * Math.cos(time), py - r * 0.9 * Math.abs(Math.sin(time * 0.7)), 0.6 + 0.4 * Math.sin(time * 3), r * 0.9)
  }

  // birds: arrivals. They fly in, flapping, then settle and bob.
  for (const b of m.birds) {
    if (t < b.t) continue
    const fly = Math.min(1, (t - b.t) / 3)
    const e = 1 - Math.pow(1 - fly, 2)
    const tx = X(b.x, b.y), ty = Y(b.y)
    const sx = tx + (1 - e) * (b.flip ? -1 : 1) * W * 0.3, sy = ty - (1 - e) * H * 0.25 - Math.sin(e * Math.PI) * H * 0.05
    const r = Math.max(5.5, 0.017 * lifeK * (1 - 0.45 * nearA))
    const flap = fly < 1 ? Math.sin(time * 22 + b.t) : 0
    const bob = !still && fly >= 1 ? Math.abs(Math.sin(time * 1.3 + b.t)) * r * 0.12 : 0
    g.save(); g.translate(sx, sy - bob); if (b.flip) g.scale(-1, 1)
    const c = mixc(hexRGB(b.color), [40, 35, 60], dim)
    g.fillStyle = rgb(c)
    g.beginPath(); g.moveTo(-r * 0.8, -r * 0.8); g.lineTo(-r * 1.8, -r * 1.1); g.lineTo(-r * 1.5, -r * 0.45); g.fill()
    g.beginPath(); g.ellipse(0, -r * 0.7, r, r * 0.72, -0.1, 0, Math.PI * 2); g.fill()
    g.beginPath(); g.arc(r * 0.8, -r * 1.3, r * 0.52, 0, Math.PI * 2); g.fill()
    g.fillStyle = rgb(mixc(c, [255, 255, 255], 0.45))
    g.beginPath(); g.ellipse(r * 0.25, -r * 0.45, r * 0.55, r * 0.38, 0.2, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#f2a33a'; g.beginPath(); g.moveTo(r * 1.25, -r * 1.42); g.lineTo(r * 1.8, -r * 1.25); g.lineTo(r * 1.25, -r * 1.1); g.fill()
    g.fillStyle = '#fff'; g.beginPath(); g.arc(r * 0.98, -r * 1.4, r * 0.17, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#1b1722'; g.beginPath(); g.arc(r * 1.02, -r * 1.4, r * 0.1, 0, Math.PI * 2); g.fill()
    // wing
    g.fillStyle = rgb(mixc(c, [0, 0, 0], 0.25))
    g.save(); g.translate(-r * 0.1, -r * 0.85); g.rotate(-0.3 - flap * 0.9)
    g.beginPath(); g.ellipse(-r * 0.2, -r * 0.1 - Math.max(0, flap) * r * 0.5, r * 0.65, r * 0.32, -0.3, 0, Math.PI * 2); g.fill()
    g.restore()
    if (fly >= 1) { g.strokeStyle = '#5a3d22'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-r * 0.1, -r * 0.05); g.lineTo(-r * 0.1, r * 0.15); g.moveTo(r * 0.25, -r * 0.05); g.lineTo(r * 0.25, r * 0.15); g.stroke() }
    g.restore()
  }

  if (o.background !== false) drawFront(g, scene)
}

/** Add one branch (its points are in PX/PY/PR) to the batched wood paths. */
function addTube(b: Branch, n: number, pShadow: Path2D, pBody: Path2D, pLight: Path2D, pSnow: Path2D | null, lx: number, ly: number, skip: number, from = 0) {
  tubeOutline(pShadow, n, 1, from)
  // too thin to shade: a dark line is all a twig needs
  let maxR = 0
  for (let i = 0; i < n; i++) maxR = Math.max(maxR, PR[i])
  if (maxR < 1.1) return
  // the body sits toward the light, leaving a dark rim on the shaded side
  // a limb's shading eases in where it leaves the trunk, so it grows out of the bark
  const ramp = b.parent === 0
  band(pBody, n, lx, ly, 0.92, -0.45, false, Math.max(0, skip - 1), ramp)
  if (maxR > 1.6) band(pLight, n, lx, ly, 0.78, 0.3, false, skip, ramp)
  if (pSnow && b.kind !== 4 && maxR > 1.2) band(pSnow, n, 0, -1, 1.12, 0.45, true, skip)
}

function tubeOutline(p: Path2D, n: number, w: number, from = 0) {
  for (let i = from; i < n; i++) {
    const [nx, ny] = normal(i, n)
    const x = PX[i] + nx * PR[i] * w, y = PY[i] + ny * PR[i] * w
    if (i > from) p.lineTo(x, y); else p.moveTo(x, y)
  }
  for (let i = n - 1; i >= from; i--) {
    const [nx, ny] = normal(i, n)
    p.lineTo(PX[i] - nx * PR[i] * w, PY[i] - ny * PR[i] * w)
  }
  p.closePath()
}

/** A strip along the branch between two offsets (in radii) on the side facing (lx, ly). */
function band(p: Path2D, n: number, lx: number, ly: number, a: number, b: number, flatOnly = false, from = 0, ramp = false) {
  let started = false
  const outer: number[] = []
  const rq = (i: number) => (ramp ? (i === from ? 0.15 : i === from + 1 ? 0.65 : 1) : 1)
  for (let i = from; i < n; i++) {
    let [nx, ny] = normal(i, n)
    if (nx * lx + ny * ly < 0) { nx = -nx; ny = -ny }
    if (flatOnly && Math.abs(nx) > 0.75) { if (started) break; continue }
    const r = PR[i] * rq(i)
    const x = PX[i] + nx * r * a, y = PY[i] + ny * r * a
    if (started) p.lineTo(x, y); else { p.moveTo(x, y); started = true }
    outer.push(i, nx, ny)
  }
  if (!started) return
  for (let j = outer.length - 3; j >= 0; j -= 3) {
    const i = outer[j], nx = outer[j + 1], ny = outer[j + 2], r = PR[i] * rq(i)
    p.lineTo(PX[i] + nx * r * b, PY[i] + ny * r * b)
  }
  p.closePath()
}

function normal(i: number, n: number): [number, number] {
  const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
  let tx = PX[b] - PX[a], ty = PY[b] - PY[a]
  const l = Math.hypot(tx, ty) || 1
  tx /= l; ty /= l
  return [-ty, tx]
}

/** Where leaves may go: off it they're skipped, and with mark set, one that doesn't fit sets over,
 *  unless it's off a side that was cut at the screen's edge on purpose (open: 1 left, 2 top, 4 right, 8 bottom). */
interface Box { x0: number; y0: number; x1: number; y1: number; mark: boolean; over: boolean; open?: number }

/** A cached layer of the crown: painted windless in screen pixels at one moment, drawn later. */
interface Layer {
  cv: HTMLCanvasElement; g: CanvasRenderingContext2D; m: TreeModel | null; key: string
  t: number; S: number; vx: number; gy: number; ox: number; oy: number; cw: number; ch: number; k: number
  /** Leaves that opened up to this time are in it. */
  settled: number
  leafK: number; lam: Float32Array; when: number; frame: number; overflow: boolean
  /** The sides where the crown runs on past the layer (close up, the layer only holds what's near the screen). */
  open: number
  box: () => Box
}
const layers: (Layer | null)[] = [null, null, null]
let frameNo = 0, lastFull = -99

/** A leaf takes a day and a half to open, less in a year of only a few days. */
const popDurOf = (m: TreeModel) => Math.max(0.15, Math.min(1.5, (m.end - m.start) / 40))

/** Get layer i ready to repaint over the crown's extent now and a little ahead, at k device pixels per CSS pixel. */
function layerFor(i: number, m: TreeModel, t: number, key: string, S: number, v: View, k: number, X: (x: number, y: number) => number, Y: (y: number) => number, leafK: number, W: number, H: number, ahead: number) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const l of m.leaves) {
    if (l.t > t + ahead) continue
    const px = X(l.x, l.y), py = Y(l.y), r = l.r * leafK * 1.5 + 2
    if (px - r < x0) x0 = px - r
    if (px + r > x1) x1 = px + r
    if (py - r < y0) y0 = py - r
    if (py + r > y1) y1 = py + r
  }
  // close up, only what's on screen or near it
  const cx0 = -W * MARGIN_X, cy0 = -H * MARGIN_UP, cx1 = W * (1 + MARGIN_X), cy1 = H * (1 + MARGIN_DOWN)
  const open = (x0 < cx0 ? 1 : 0) | (y0 < cy0 ? 2 : 0) | (x1 > cx1 ? 4 : 0) | (y1 > cy1 ? 8 : 0)
  x0 = Math.max(cx0, Math.floor(x0)); y0 = Math.max(cy0, Math.floor(y0)); x1 = Math.min(cx1, Math.ceil(x1)); y1 = Math.min(cy1, Math.ceil(y1))
  if (!(x1 > x0 && y1 > y0)) return null
  const cw = Math.ceil((x1 - x0) * k) + 1, ch = Math.ceil((y1 - y0) * k) + 1
  let L = layers[i]
  if (!L) {
    const cv = document.createElement('canvas')
    const nl: Layer = {
      cv, g: cv.getContext('2d')!, m: null, key: '', t: 0, S: 1, vx: 0, gy: 0, ox: 0, oy: 0, cw: 0, ch: 0, k: 1,
      settled: -Infinity, leafK: 1, lam: new Float32Array(16), when: 0, frame: 0, overflow: false, open: 0,
      box: () => ({ x0: nl.ox, y0: nl.oy, x1: nl.ox + nl.cw / nl.k, y1: nl.oy + nl.ch / nl.k, mark: true, over: false, open: nl.open }),
    }
    L = layers[i] = nl
  }
  // grow only, so the canvas isn't reallocated every repaint
  if (L.cv.width < cw || L.cv.height < ch) { L.cv.width = Math.max(L.cv.width, cw + 64); L.cv.height = Math.max(L.cv.height, ch + 64) }
  const g = L.g
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.clearRect(0, 0, Math.max(cw, L.cw) + 1, Math.max(ch, L.ch) + 1)
  g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
  Object.assign(L, { m, key, t, S, vx: v.x0, gy: v.gy, ox: x0, oy: y0, cw, ch, k, open })
  return L
}
/** How far past the screen a layer reaches when the crown is bigger than that (in screens): most
 *  above, where the climb is headed. And how much must be left on a cut side before it is painted again. */
const MARGIN_UP = 0.3, MARGIN_DOWN = 0.12, MARGIN_X = 0.14, MARGIN_MIN = 0.06

/** Does a cut layer still reach past the screen's edges, where the camera is now? */
function covers(L: Layer, S: number, v: View, W: number, H: number) {
  const r = S / L.S
  const x0 = v.x0 + (L.ox - L.vx) * r, y0 = v.gy + (L.oy - L.gy) * r
  const x1 = x0 + (L.cw / L.k) * r, y1 = y0 + (L.ch / L.k) * r
  const mx = W * MARGIN_MIN, my = H * MARGIN_MIN
  return !((L.open & 1 && x0 > -mx) || (L.open & 2 && y0 > -my) || (L.open & 4 && x1 < W + mx) || (L.open & 8 && y1 < H + my))
}

/** Draw a cached layer where the tree is now (moved and scaled with the camera), leaning with the wind. */
function composite(g: CanvasRenderingContext2D, L: Layer, now: { S: number; x0: number; gy: number; wx: (y: number) => number }) {
  const r = now.S / L.S
  const dx = now.x0 + (L.ox - L.vx) * r, dy = now.gy + (L.oy - L.gy) * r
  const dw = (L.cw / L.k) * r, dh = (L.ch / L.k) * r
  // the wind bends the crown more the higher it is: a shear through the layer's top and bottom
  const y1 = dy, y2 = dy + dh
  const o1 = now.wx((now.gy - y1) / now.S) * now.S, o2 = now.wx((now.gy - y2) / now.S) * now.S
  // (close up the layer spans little of the tree's height and the lean across it is a pixel or
  // two: then it just slides, which is far cheaper to draw than a shear)
  if (Math.abs(o2 - o1) < 2.5) { g.drawImage(L.cv, 0, 0, L.cw, L.ch, dx + (o1 + o2) / 2, dy, dw, dh); return }
  const c = (o2 - o1) / (y2 - y1 || 1)
  g.save()
  g.transform(1, 0, c, 1, o1 - c * y1, 0)
  g.drawImage(L.cv, 0, 0, L.cw, L.ch, dx, dy, dw, dh)
  g.restore()
}

// The deep of the crown is painted small; this makes it properly soft (down to a quarter and back
// up, each step smoothed), once whenever it changes.
const soft: { a: HTMLCanvasElement; b: HTMLCanvasElement; o: HTMLCanvasElement; stamp: string } | null = typeof document === 'undefined' ? null : { a: document.createElement('canvas'), b: document.createElement('canvas'), o: document.createElement('canvas'), stamp: '' }
function soften(L: Layer): Layer {
  if (!soft) return L
  const w = L.cw, h = L.ch, aw = Math.ceil(w / 2), ah = Math.ceil(h / 2), bw = Math.ceil(w / 4), bh = Math.ceil(h / 4)
  const stamp = `${L.frame}|${L.settled}|${w}|${h}`
  if (soft.stamp !== stamp) {
    soft.stamp = stamp
    const fit = (c: HTMLCanvasElement, cw: number, ch: number) => { if (c.width < cw || c.height < ch) { c.width = Math.max(c.width, cw + 16); c.height = Math.max(c.height, ch + 16) } const x = c.getContext('2d')!; x.clearRect(0, 0, c.width, c.height); return x }
    const ga = fit(soft.a, aw, ah); ga.drawImage(L.cv, 0, 0, w, h, 0, 0, aw, ah)
    const gb = fit(soft.b, bw, bh); gb.drawImage(soft.a, 0, 0, aw, ah, 0, 0, bw, bh)
    ga.clearRect(0, 0, soft.a.width, soft.a.height); ga.drawImage(soft.b, 0, 0, bw, bh, 0, 0, aw, ah)
    const go = fit(soft.o, w, h); go.drawImage(soft.a, 0, 0, aw, ah, 0, 0, w, h)
  }
  return { ...L, cv: soft.o }
}

interface WoodSet { shadow: Path2D; body: Path2D; inner: Path2D; light: Path2D; snow: Path2D | null }
function woodSet(snow: number): WoodSet {
  return { shadow: new Path2D(), body: new Path2D(), inner: new Path2D(), light: new Path2D(), snow: snow > 0.02 ? new Path2D() : null }
}

/** Stamp the leaf clumps of one layer (0 the far side of the crown, 1 the shaded ones in the
 *  middle, 2 the lit ones in front) that opened after `from` and by `to`. */
function drawLeaves(g: CanvasRenderingContext2D, m: TreeModel, t: number, st: number, leafK: number, X: (x: number, y: number) => number, Y: (y: number) => number, tint: SP.Tint, sunR: number, time: number, still: boolean, quality: number, snow: number, layer: 0 | 1 | 2, from: number, to: number, box: Box, popDur: number) {
  const style = m.style
  const form: SP.Form = style.kind === 'evergreen' ? 'needle' : style.kind === 'willow' ? 'weep' : 'broad'
  const turn = style.autumn.length ? 0.86 * clamp01((st - 258) / 62) : 0
  // C is a cell in the atlas (bigger at higher detail); a clump of radius rr is drawn rr * span wide
  const C = SP.cell(), span = SP.CELL / SP.CLUMP_R
  const atlases: (SP.Sprite | undefined)[] = []
  const caps = snow > 0.05 ? SP.snowCaps(tint) : null
  const fl = still ? 0 : 0.0028 * Math.min(1, FLUTTER_REF / leafK)
  const spark = Math.min(0.9, popDur * 0.6)
  for (const l of m.order) {
    if (l.t > to || l.t <= from) continue
    const shade = l.sl + (l.sr - l.sl) * sunR
    const row = Math.min(SP.SHADES - 1, Math.floor(shade * SP.SHADES))
    if ((l.d < -0.3 ? 0 : row <= 1 ? 1 : 2) !== layer) continue
    if (layer === 0 && quality < 1 && l.h1 > 0.65 + 0.35 * quality) continue
    const age = t - l.t
    const pop = Math.min(1, age / popDur)
    const k = pop < 1 ? 1 + 2.7 * Math.pow(pop - 1, 3) + 1.7 * Math.pow(pop - 1, 2) : 1 // ease out, with a little overshoot
    const rr = l.r * leafK * Math.max(0, k)
    if (rr < 0.6) continue
    const flutter = fl * Math.sin(time * 2.3 + l.h1 * 40) * l.y
    const px = X(l.x + flutter, l.y), py = Y(l.y)
    const d = rr * span, h = d / 2
    if (box.mark) {
      // a leaf that doesn't fit asks for a bigger layer, except past a side that's cut at the screen's edge
      const o = box.open ?? 0
      if ((px - h < box.x0 && !(o & 1)) || (py - h < box.y0 && !(o & 2)) || (px + h > box.x1 && !(o & 4)) || (py + h > box.y1 && !(o & 8))) box.over = true
    }
    if (px + h < box.x0 || px - h > box.x1 || py + h < box.y0 || py - h > box.y1) continue
    // fresh growth is lime, it darkens as it matures, and turns in autumn
    let fam = style.greens[Math.floor(l.h1 * style.greens.length)]
    if (age < 9 && style.kind !== 'evergreen') fam = age < 4 ? FAM.lime : (l.h1 < 0.5 ? FAM.lime : fam)
    if (l.h2 < turn) fam = style.autumn[Math.floor(l.h1 * 7) % style.autumn.length]
    const atlas = atlases[fam] ?? (atlases[fam] = SP.leaves(fam, form, tint))
    g.drawImage(atlas, l.v * C, row * C, C, C, px - h, py - h, d, d)
    if (caps && row >= 2) { g.globalAlpha = snow; g.drawImage(caps, l.v * C, 0, C, C, px - h, py - h, d, d); g.globalAlpha = 1 }
    if (!still && age < spark && l.h1 < 0.3) sparkle(g, px, py - rr, (1 - age / spark) * 0.9, rr * 0.8)
  }
}

function hexRGB(c: string): [number, number, number] { return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number] }

/** A single pointed leaf. */
function babyLeaf(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, fill: string) {
  const c = Math.cos(a), s = Math.sin(a)
  const p = (u: number, w: number) => [x + u * c - w * s, y + u * s + w * c] as const
  const [x0, y0] = p(-r, 0), [x1, y1] = p(r, 0), [ua, va] = p(0, -r * 0.62), [ub, vb] = p(0, r * 0.62)
  g.fillStyle = fill
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(ua, va, x1, y1); g.quadraticCurveTo(ub, vb, x0, y0); g.fill()
}

function sparkle(g: CanvasRenderingContext2D, x: number, y: number, a: number, s: number) {
  if (a <= 0) return
  g.fillStyle = `rgba(255,252,220,${a})`
  g.beginPath()
  g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s * 0.35, y); g.quadraticCurveTo(x, y, x, y + s)
  g.quadraticCurveTo(x, y, x - s * 0.35, y); g.quadraticCurveTo(x, y, x, y - s); g.fill()
}

function seed(g: CanvasRenderingContext2D, x: number, y: number, spin: number) {
  const gl = g.createRadialGradient(x, y, 0, x, y, 26)
  gl.addColorStop(0, 'rgba(255,230,150,.75)'); gl.addColorStop(1, 'rgba(255,230,150,0)')
  g.fillStyle = gl; g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.fill()
  g.save(); g.translate(x, y); g.rotate(Math.sin(spin) * 0.6)
  const b = g.createLinearGradient(-7, -10, 7, 10)
  b.addColorStop(0, '#c08a55'); b.addColorStop(1, '#6e4524')
  g.fillStyle = b; g.beginPath(); g.ellipse(0, 0, 7, 10, 0.3, 0, Math.PI * 2); g.fill()
  g.fillStyle = 'rgba(255,240,210,.6)'; g.beginPath(); g.ellipse(-2, -4, 2, 4, 0.3, 0, Math.PI * 2); g.fill()
  g.restore()
}
