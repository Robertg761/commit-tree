// The close view. Up close a crown of leaf clumps is a wall, so here a thinned set of them is drawn
// as what a clump really is: a twig off the wood with single leaves along it, each one stamped
// and moving on its own. Some of the rest make the blurred deep of the crown behind the wood.
import type { Leaf, TreeModel } from './model'
import { FAM } from './model'
import * as SP from './sprites'
import { arrive, arriving } from './clock'
import { nearFans, perched, pinned } from './room'
import { drawNearBoughs, drawNearTwig, drawSpruceTip } from './coniferNear'

/** What the close view needs to know of the camera (camera.ts nearSpec). */
export interface NearSpec {
  /** Screen pixels per tree unit on day t, where the climbing camera is that day. */
  px: (t: number) => number
  /** Changes when px does (another screen, another tree). */
  key: string
  /** A leaf's length on screen, in CSS pixels. */
  leaf: number
  /** The trunk's radius on screen where the camera looks, in CSS pixels (draw.ts girth). */
  trunk: number
  /** How high on the trunk the camera looks on day t (tree space). */
  eye: (t: number) => number
  /** The finale's scale as a share of the climbing camera's at the year's end: how far the pull-back goes. */
  fin?: number
}
/** The radius of a twig of leaves, in leaf lengths. */
export const SPRAY = 1.45
/** How far apart drawn twigs are, in twig radii: far enough that the wood shows between them. */
const GAP = 1.25
/** The longest a drawn twig reaches from its wood, in twig radii. */
const REACH = 1.9
/** How far a willow's twig hangs below where it leaves its wood, in twig radii (about). */
const WHIP = 1.9

const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

// Autumn comes down the tree as a front: the top turns first, and each twig goes through its
// colours in order (never a mix of them on one twig), so at any day the crown is two or three
// neighbouring colours, not confetti.
const TURNS: Record<string, number[]> = { cherry: [FAM.gold, FAM.orange, FAM.red], oak: [FAM.olive, FAM.gold, FAM.orange], willow: [FAM.olive, FAM.gold, FAM.gold], sapling: [FAM.gold, FAM.orange, FAM.red] }
/** How far through autumn day st is, 0..1 (nothing turns on an evergreen). */
export const turnOf = (m: TreeModel, st: number) => (m.style.autumn.length ? clamp01((st - 258) / 62) : 0)
/** How far into leaf fall day st is, 0..1: from late October to the start of December (an evergreen keeps its needles). */
export const fallOf = (m: TreeModel, st: number) => (m.style.autumn.length ? clamp01((st - 292) / 42) : 0)
/**
 * How bare the twig (or clump) of leaf l is on day t, 0..1, `q` into the fall. The leaves of the
 * last few weeks hold on: the newest growth is still in leaf when the old crown is thinning, so
 * late in the year the picture opens up and the wood shows, and the tree isn't a wall of red.
 */
export function shedOf(q: number, t: number, l: Leaf) {
  if (q <= 0) return 0
  return q * clamp01((t - l.t - 8) / 34)
}
/** Has this leaf (or clump) fallen? `h` is its own seed, `most`: the share of leaves that go when a twig is bare. */
export const fallen = (shed: number, h: number, most: number) => shed > 0 && hash(h * 7.13 + 0.5) < shed * most
/**
 * The colour family a twig at height `by` has turned to (-1: still green). h1 and h2 are the twig's
 * own two random numbers; `lag` holds a leaf a step behind its twig.
 */
export function turnFam(m: TreeModel, turn: number, by: number, h1: number, h2: number, lag = 0) {
  if (turn <= 0) return -1
  const key = 0.6 * (1 - clamp01(by / Math.max(0.2, m.bounds.maxY))) + 0.4 * h2
  const p = (turn - key * 0.7) / 0.3
  if (p <= 0) return -1
  const seq = m.style.turns ?? TURNS[m.style.kind] ?? TURNS.sapling
  // (where it ends: most twigs go all the way, some stop a colour short)
  const last = h1 < 0.36 ? 1 : 2
  const i = Math.min(last, Math.floor(Math.min(0.999, p) * 3)) - lag
  return i < 0 ? -1 : seq[i]
}

interface Near {
  key: string; leaf: number; host: Int32Array
  /** per flower: the nearest twig drawn that was there when it opened, however far (for the one the story shows). */ alt: Int32Array
  /** per branch: 1 if a drawn twig grows on it or on wood that grows from it */ keep: Uint8Array
  /** per branch: the last point along it that something drawn grows from or sits on. Past it the wood would be a bare stick. */ upto: Int16Array
}
const sets = new WeakMap<TreeModel, Near>()

/** Choose which clumps the close view draws (their nk), so that at every time of the year about
 *  the same number of twigs is on screen: each new clump is drawn only if no drawn one is near it,
 *  where "near" is measured in screen pixels on the day it appears. */
export function nearOf(m: TreeModel, spec: NearSpec): Near {
  let n = sets.get(m)
  if (n && n.key === spec.key && n.leaf === spec.leaf) return n
  const R = spec.leaf * SPRAY
  const byTime = m.leaves.map((_l, i) => i).sort((a, b) => m.leaves[a].t - m.leaves[b].t)
  const sx: number[] = [], sy: number[] = [], dx: number[] = [], dy: number[] = [], sharp: number[] = []
  for (const i of byTime) {
    const l = m.leaves[i]
    // screen pixels per tree unit on the day it opens
    const px = spec.px(l.t)
    // (a limb is short while it is young, and what grows on it is closer together on screen than
    // these places on the finished tree are: so twigs on a young limb are chosen further apart)
    const young = l.limb >= 0 ? 1 / Math.sqrt(Math.max(0.3, m.lam(l.limb, l.t))) : 1
    // (a willow's twigs are whips that hang straight down: they hang closer side by side, a curtain from every limb;
    // an evergreen's boughs carry their own needles up close, coniferNear.ts: fewer twigs off them)
    // (on a phone a willow's limbs fill more of the picture: its curtains closer still, or it was all grey wood)
    const D = ((R * (m.style.kind === 'willow' ? GAP * (spec.leaf < 50 ? 0.58 : 0.66) : GAP)) / px) * young * (m.style.kind === 'evergreen' ? 1.5 : 1), D2 = (R * 0.55) / px
    let ok = l.d > -0.75
    if (ok) for (let j = sx.length - 1; j >= 0; j--) if ((sx[j] - l.bx) ** 2 + (sy[j] - l.by) ** 2 < D * D) { ok = false; break }
    if (ok) { l.nk = 1; sx.push(l.bx); sy.push(l.by); sharp.push(i); continue }
    let deep = l.d < 0.35
    if (deep) for (let j = dx.length - 1; j >= 0; j--) if ((dx[j] - l.bx) ** 2 + (dy[j] - l.by) ** 2 < D2 * D2) { deep = false; break }
    if (deep) { l.nk = 2; dx.push(l.bx); dy.push(l.by) } else l.nk = 0
  }
  // a flower grows on the nearest twig that is drawn and was there when it opened
  const host = new Int32Array(m.flowers.length).fill(-1), alt = new Int32Array(m.flowers.length).fill(-1)
  m.flowers.forEach((f, k) => {
    let best = -1, bd = Infinity
    for (const i of sharp) { const l = m.leaves[i]; if (l.t > f.t + 2) continue; const d = (l.bx - f.bx) ** 2 + (l.by - f.by) ** 2; if (d < bd) { bd = d; best = i } }
    // (and one further from it than a spray reaches has no twig drawn under it: it would hang in the air,
    // with its hips after it, so it is not painted up close)
    host[k] = best >= 0 && Math.sqrt(bd) * spec.px(f.t) <= R * 1.1 ? best : -1
    alt[k] = best
  })
  const keep = new Uint8Array(m.branches.length), upto = new Int16Array(m.branches.length)
  const hold = (b0: number | undefined, i0?: number) => {
    let b = b0 ?? -1, i = i0 ?? (b >= 0 ? m.branches[b].xs.length - 1 : 0)
    while (b >= 0) {
      const had = keep[b] && upto[b] >= i
      keep[b] = 1
      if (upto[b] < i) upto[b] = i
      if (had) break
      i = m.branches[b].at; b = m.branches[b].parent
    }
  }
  for (const i of sharp) hold(m.leaves[i].ab, m.leaves[i].ai)
  // (and nothing that lives in the tree is left standing on air: the wood under it is drawn too)
  for (const b of m.birds) hold(b.ab, b.ai)
  if (m.fruit) hold(m.fruit.ab, m.fruit.ai)
  for (const c of m.critters) if (c.kind !== 'ladybug' && c.kind !== 'butterfly') hold(c.ab, c.ai)
  // (a ladybird or a butterfly doesn't keep a bare branch standing for itself: it moves back along
  // its branch to wood that is drawn anyway, by the twig that grows there)
  for (const c of m.critters) {
    if ((c.kind !== 'ladybug' && c.kind !== 'butterfly') || c.ab === undefined) continue
    let b = c.ab, i = c.ai ?? 0
    while (m.branches[b].kind >= 2 && !keep[b]) { i = m.branches[b].at; b = m.branches[b].parent }
    const br = m.branches[b]
    i = Math.max(1, Math.min(i, upto[b], br.xs.length - 1))
    const p = Math.max(0, i - 1), q = Math.min(br.xs.length - 1, i + 1)
    let sx = br.xs[q] - br.xs[p], sy = -(br.ys[q] - br.ys[p])
    if (sx < 0) { sx = -sx; sy = -sy }
    c.near = { bx: br.xs[i], by: br.ys[i], limb: br.limb, slope: Math.atan2(sy, sx || 1e-6) }
  }
  n = { key: spec.key, leaf: spec.leaf, host, alt, keep, upto }
  sets.set(m, n)
  return n
}

/**
 * After model.pose: move each flower onto the twig it grows on in the close view (where drawSprays
 * draws that twig: no further from its wood than a twig reaches). `w` 0..1: how far to move it
 * there from its place in the crown (the pull-back to the whole tree eases it back).
 */
export function poseFlowers(m: TreeModel, n: Near, t: number, leafUnits: number, w = 1, bare = 0) {
  if (w <= 0) return
  // (as the leaves fall the twigs are shorter (drawSprays): the blossoms stay on what is left of them)
  const reach = (leafUnits / 0.9) * SPRAY * REACH
  m.flowers.forEach((f, k) => {
    // (the one the story is showing is drawn even with no twig of its own: it goes to the nearest, not into thin air)
    const i = n.host[k] >= 0 ? n.host[k] : pinned(f) ? n.alt[k] : -1
    if (i < 0) return
    const l = m.leaves[i], a = hash(k * 7.31 + 3) * Math.PI * 2, r = leafUnits * (0.25 + 0.6 * hash(k * 3.17 + 1)) * (1 - 0.5 * bare)
    const b = m.branches[l.ab], lb = b.limb >= 0 ? m.limbs[b.limb] : null, q = lb ? m.lam(b.limb, t) : 1
    const wx = lb ? lb.ax + (b.xs[l.ai] - lb.ax) * q : b.xs[l.ai], wy = lb ? lb.ay + (b.ys[l.ai] - lb.ay) * q : b.ys[l.ai]
    let cx = l.x, cy = l.y
    const d = Math.hypot(cx - wx, cy - wy)
    if (d > reach) { cx = wx + ((cx - wx) / d) * reach; cy = wy + ((cy - wy) / d) * reach }
    // (a willow's twig hangs: the flower is part way down its whip, drawSprays)
    if (m.style.droop > 0.6 && d > 0) { const R = reach / REACH, f = (Math.min(d, reach) + R * 0.55) * 0.55 / d; cx = wx + (l.x - wx) * f; cy = Math.min(wy, wy + (l.y - wy) * f) - R * WHIP * 0.45 }
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.6
    f.x += (x - f.x) * w; f.y += (y - f.y) * w
  })
}

export interface SprayCtx {
  m: TreeModel; t: number; st: number; time: number
  /** Drawn as it is on the calendar, not on the clock (a still picture, or a layer being stamped). */
  still?: boolean
  /** Tree space to screen. */
  X: (x: number, y: number) => number; Y: (y: number) => number
  lam: Float32Array
  /** Toward the sun, on screen. */
  lx: number; ly: number; sunR: number
  tint: SP.Tint; leaf: number; popDur: number; gust: number
  /** The colour of a twig. */
  wood: string; woodLit: string
  alpha: number
  W: number; H: number
  /** 1 on a machine that keeps up, down to 0: what is only garnish is left out as it falls. */
  quality: number
  /** 0..1: how much sun there is to fall through the leaves (less at dusk, none in rain or fog). */
  sun: number
  /** Where the tree's foot is on screen: what drifts past the camera is placed from it. */
  ox: number; oy: number
  /** Only the twigs that opened after `from` and by `to` (default: all that are out today). */
  from?: number; to?: number
  /** Only what touches this box (default: the screen). */
  box?: { x0: number; y0: number; x1: number; y1: number }
}

/** Draw the twigs of leaves whose depth passes `want`, back to front. */
export function drawSprays(g: CanvasRenderingContext2D, c: SprayCtx, want: (l: Leaf) => boolean) {
  const { m, t, st, time, X, Y } = c
  const style = m.style
  const form: SP.Form = style.kind === 'evergreen' ? 'needle' : style.kind === 'willow' ? 'weep' : 'broad'
  const turn = turnOf(m, st), near = sets.get(m)
  const tf = g.getTransform(), dev = Math.hypot(tf.a, tf.b) || 1
  // how sharp the leaf sprites need to be
  const k = Math.max(1, Math.min(2, Math.ceil(((c.leaf * 1.1 * dev) / SP.LEAF_L) * 2) / 2))
  const cw = Math.ceil(SP.LEAF_CW * k), ch = Math.ceil(SP.LEAF_CH * k)
  const atlases: (SP.Sprite | undefined)[] = []
  // snow lies on the leaves in a quiet winter
  const snowA = c.tint.snow > 0.05 ? c.tint.snow : 0, caps = snowA ? SP.singleCaps(form, c.tint, k, c.m.style.leaf) : null
  const R = c.leaf * SPRAY
  const flut = 0.05 + 0.09 * Math.min(1.5, c.gust)
  const droop = style.droop
  g.lineCap = 'round'; g.lineJoin = 'round'
  if (c.alpha < 1) g.globalAlpha = c.alpha
  const from = c.from ?? -Infinity, to = Math.min(t, c.to ?? t)
  const bx0 = c.box ? c.box.x0 : 0, by0 = c.box ? c.box.y0 : 0, bx1 = c.box ? c.box.x1 : c.W, by1 = c.box ? c.box.y1 : c.H
  const fall = fallOf(m, st)
  // (an evergreen's boughs are clothed in needles all along them: coniferNear.ts)
  if (form === 'needle') drawNearBoughs(g, c, want, from, to, bx0, by0, bx1, by1)
  for (const l of m.order) {
    if (l.nk !== 1 || l.t > to || l.t <= from || !want(l)) continue
    const age = t - l.t
    // (and on the clock: scrolled past fast during a glide, a twig still smoothly unfurls with zero-jerk easing)
    const raw = age / c.popDur
    const pop = raw < 12 || arriving(l) ? arrive(l, raw, c.time, 0.72, c.still, 12) : 1
    const grow = pop < 1 ? pop * pop * pop * (pop * (pop * 6 - 15) + 10) : 1
    if (grow < 0.02) continue
    const leafAlpha = pop < 0.4 ? c.alpha * (pop / 0.4) : c.alpha
    if (leafAlpha !== g.globalAlpha) g.globalAlpha = leafAlpha
    const cx = X(l.x, l.y), cy = Y(l.y)
    if (cx < bx0 - R * 3.5 || cx > bx1 + R * 3.5 || cy < by0 - R * (droop > 0.6 ? 3.5 + WHIP * 1.8 : 3.5) || cy > by1 + R * 3.5) continue
    // where it leaves the wood
    const b = m.branches[l.ab], lb = b.limb >= 0 ? m.limbs[b.limb] : null, q = lb ? c.lam[b.limb] : 1
    const wx = lb ? lb.ax + (b.xs[l.ai] - lb.ax) * q : b.xs[l.ai], wy = lb ? lb.ay + (b.ys[l.ai] - lb.ay) * q : b.ys[l.ai]
    let ax = X(wx, wy), ay = Y(wy)
    let ux = cx - ax, uy = cy - ay, d = Math.hypot(ux, uy)
    const h0 = l.h1 * 53.7 + l.h2 * 17.3 + l.v
    if (d < R * 0.35) { const a = droop > 0.6 ? Math.PI / 2 + (hash(h0) - 0.5) : -Math.PI / 2 + (hash(h0) - 0.5) * 2.6; ux = Math.cos(a); uy = Math.sin(a); d = 0 } else { ux /= d; uy /= d }
    // It leaves its wood going the way the wood goes, or off to one side: never doubling back (a V,
    // a hairpin). Where the wood stops at it (the end of what is drawn of it), the twig is the wood
    // going on, so it may only bend a little.
    {
      const p0 = Math.max(0, l.ai - 1), p1 = Math.min(b.xs.length - 1, l.ai + 1)
      const lx0 = lb ? lb.ax + (b.xs[p0] - lb.ax) * q : b.xs[p0], ly0 = lb ? lb.ay + (b.ys[p0] - lb.ay) * q : b.ys[p0]
      const lx1 = lb ? lb.ax + (b.xs[p1] - lb.ax) * q : b.xs[p1], ly1 = lb ? lb.ay + (b.ys[p1] - lb.ay) * q : b.ys[p1]
      let fx = X(lx1, ly1) - X(lx0, ly0), fy = Y(ly1) - Y(ly0)
      const fl = Math.hypot(fx, fy)
      if (fl > 0.5) {
        fx /= fl; fy /= fl
        const up = near?.upto[l.ab] ?? b.xs.length - 1, end = l.ai >= Math.min(up, b.xs.length - 1)
        const lim = end ? 0.6 : 1.25, ang = Math.atan2(fx * uy - fy * ux, fx * ux + fy * uy)
        if (Math.abs(ang) > lim) { const a2 = Math.sign(ang) * lim, co = Math.cos(a2), si = Math.sin(a2); ux = fx * co - fy * si; uy = fx * si + fy * co }
      }
    }
    // a twig is never longer than a few leaves: a clump that sits further out than that is drawn
    // nearer the wood it grows from (never hung from a point in the air, leaving its stalk bare)
    const reach = R * REACH
    if (d > reach) d = reach
    // (late in autumn older leaves gently thin out, while the twig itself stays intact so branches never shrink back)
    const shed = shedOf(fall, t, l), most = 0.42 + 0.3 * hash(h0 + 21)
    const len = (d + R * 0.55) * grow
    let tx = ax + ux * len, ty = ay + uy * len
    // it bows a little, and sags under its leaves
    const bow = (hash(h0 + 1) - 0.5) * 0.36 * len, sag = (0.06 + 0.1 * droop) * len
    let mx = (ax + tx) / 2 - uy * bow, my = (ay + ty) / 2 + ux * bow + sag
    // (a willow's twig is a whip: out from its wood a little way, then hanging straight down, in leaf all along)
    if (droop > 0.6) { const out = len * 0.5; mx = ax + ux * out; my = ay + uy * out; tx = mx + ux * out * 0.3; ty = Math.max(my, ay) + R * WHIP * (0.95 + 0.6 * hash(h0 + 3)) * grow }
    const at = (u: number) => { const v = 1 - u; return [v * v * ax + 2 * v * u * mx + u * u * tx, v * v * ay + 2 * v * u * my + u * u * ty, Math.atan2(2 * v * (my - ay) + 2 * u * (ty - my), 2 * v * (mx - ax) + 2 * u * (tx - mx))] as const }
    // colour: fresh growth is lime, it darkens as it matures, and turns in autumn
    // (a leaf at a time, each on its own day: a whole twig changing colour at once is a flicker)
    const green = style.greens[Math.floor(l.h1 * style.greens.length)]
    const young = age < 12 && style.kind !== 'evergreen'
    const shade = l.sl + (l.sr - l.sl) * c.sunR
    const row0 = Math.min(SP.SHADES - 1, Math.floor((0.25 + shade * 0.75) * SP.SHADES))
    // (an evergreen's twig is a spray of its boughs' own needles: coniferNear.ts)
    if (style.kind === 'evergreen') { drawNearTwig(g, c, ax, ay, tx, ty, green, row0, h0, grow); continue }
    // (a conifer's twig is clothed along its length)
    const n = form === 'needle' ? 13 : droop > 0.6 ? 8 + Math.floor(hash(h0 + 2) * 3) : 5 + Math.floor(hash(h0 + 2) * 3)
    // (a willow's whip is in leaf from where it leaves its wood: not a length of bare wire with leaves at its end)
    const u0 = droop > 0.6 ? 0.06 : Math.max(0.12, 1 - (R * 1.75) / Math.max(1, len))
    const stamp = (i: number, back: boolean) => {
      const hi = h0 + i * 9.13
      if ((hash(hi + 4) < 0.42) !== back) return
      let shedA = 1
      if (shed > 0) {
        const thr = hash((hi + 13) * 7.13 + 0.5)
        const drop = clamp01((shed * most - thr) / 0.18)
        if (drop >= 0.99) return
        shedA = 1 - drop
      }
      const last = i === n
      const u = last ? 1 : u0 + (1 - u0) * ((i + 0.5) / n), f = (u - u0) / (1 - u0 || 1)
      const [px, py, ta] = at(u)
      const side = i % 2 ? 1 : -1
      let ang = last ? ta + (hash(hi) - 0.5) * 0.5 : ta + side * (0.5 + 0.5 * hash(hi)) * (1.08 - 0.5 * f)
      if (droop > 0.6) ang = ang * 0.35 + (Math.PI / 2) * 0.65
      ang += flut * Math.sin(time * (2 + hash(hi + 1) * 1.4) + hi * 3)
      const ll = c.leaf * (0.72 + 0.4 * hash(hi + 2)) * (last ? 1.05 : 0.74 + 0.36 * Math.sin(f * 3)) * grow * (0.75 + 0.25 * shedA) * (form === 'needle' ? 0.62 : 1)
      let fm = young && (age < 4 + 2.5 * hash(hi + 11) || (l.h1 < 0.5 && age < 9 + 3 * hash(hi + 12))) ? FAM.lime : green
      // a turning twig is not all one day's colour: each leaf turns on a day of its own, and a leaf
      // here and there is a step behind the rest
      if (turn > 0) {
        const tn = turn + (hash(hi + 14) - 0.5) * 0.07
        const tf2 = turnFam(m, tn, l.by, l.h1, l.h2, hash(hi + 5) < 0.22 ? 1 : 0)
        if (tf2 >= 0) fm = tf2
      }
      const row = Math.max(0, Math.min(SP.SHADES - 1, row0 + (back ? -1 : hash(hi + 7) < 0.3 ? 1 : 0)))
      const atlas = atlases[fm] ?? (atlases[fm] = SP.singles(fm, form, c.tint, k, m.style.leaf))
      const co = Math.cos(ang), si = Math.sin(ang)
      // the lit half of the leaf turns to the sun
      const fl = si * c.lx - co * c.ly < 0 ? -1 : 1
      const sc = ll / SP.LEAF_L
      const aNow = leafAlpha * shedA
      if (aNow !== g.globalAlpha) g.globalAlpha = aNow
      g.setTransform(tf.a * co + tf.c * si, tf.b * co + tf.d * si, (-tf.a * si + tf.c * co) * fl, (-tf.b * si + tf.d * co) * fl, tf.a * px + tf.c * py + tf.e, tf.b * px + tf.d * py + tf.f)
      const vx = (Math.floor(hash(hi + 8) * SP.LEAF_VARIANTS) % SP.LEAF_VARIANTS) * cw
      g.drawImage(atlas, vx, row * ch, cw, ch, -SP.LEAF_STEM * sc, (-SP.LEAF_CH / 2) * sc, SP.LEAF_CW * sc, SP.LEAF_CH * sc)
      if (caps && !back) { g.globalAlpha = aNow * snowA; g.drawImage(caps, vx, 0, cw, ch, -SP.LEAF_STEM * sc, (-SP.LEAF_CH / 2) * sc, SP.LEAF_CW * sc, SP.LEAF_CH * sc); g.globalAlpha = aNow }
    }
    for (let i = 0; i <= n; i++) stamp(i, true)
    g.setTransform(tf)
    if (leafAlpha !== g.globalAlpha) g.globalAlpha = leafAlpha
    // the twig itself
    // (narrowing as it goes, in three lengths: a rod of one width reads as a stick laid on the tree)
    const tw = Math.max(1.2, c.leaf * 0.06) * Math.min(1, grow)
    g.strokeStyle = c.wood
    let [qx, qy] = at(0)
    for (let j = 1; j <= 3; j++) {
      const [px, py] = at(j / 3), [hx, hy] = at((j - 0.5) / 3)
      g.lineWidth = Math.max(0.8, tw * (1.12 - 0.22 * j))
      g.beginPath(); g.moveTo(qx, qy); g.quadraticCurveTo(2 * hx - (qx + px) / 2, 2 * hy - (qy + py) / 2, px, py); g.stroke()
      qx = px; qy = py
    }
    if (tw > 2) { g.strokeStyle = c.woodLit; g.lineWidth = tw * 0.32; g.beginPath(); g.moveTo(ax + c.lx * tw * 0.25, ay + c.ly * tw * 0.25); const [hx, hy] = at(0.5), [ex, ey] = at(0.66); g.quadraticCurveTo(hx + c.lx * tw * 0.2, hy + c.ly * tw * 0.2, ex, ey); g.stroke() }
    for (let i = 0; i <= n; i++) stamp(i, false)
    g.setTransform(tf)
  }
  g.globalAlpha = 1
}

/**
 * A growing tip: the leaves just unfurling at it. A shoot has two; the trunk's leader (`lead` 2)
 * ends in a spray of its own, the top of the tree, each leaf a different size and set to one side
 * or the other the way young leaves are. They are
 * this season's colour: spring green while the tree is growing, turning with it in autumn.
 */
export function drawTuft(g: CanvasRenderingContext2D, c: SprayCtx, x: number, y: number, ang: number, size: number, lead = 1, seed = 0, alphaK = 1) {
  const pad = c.leaf * 2.2
  if (x < -pad || x > c.W + pad || y < -pad || y > c.H + pad || size <= 0.02 || alphaK <= 0.02) return
  const style = c.m.style
  const form: SP.Form = style.kind === 'evergreen' ? 'needle' : style.kind === 'willow' ? 'weep' : 'broad'
  const tf = g.getTransform(), dev = Math.hypot(tf.a, tf.b) || 1
  const k = Math.max(1, Math.min(2, Math.ceil(((c.leaf * 1.1 * dev) / SP.LEAF_L) * 2) / 2))
  const cw = Math.ceil(SP.LEAF_CW * k), ch = Math.ceil(SP.LEAF_CH * k)
  const flut = 0.05 + 0.09 * Math.min(1.5, c.gust)
  const fresh = style.kind === 'evergreen' ? style.greens[0] : FAM.lime
  // one colour for the tip: the tree's own autumn once the front has reached it (the tips are the top)
  const tfam = turnFam(c.m, turnOf(c.m, c.st), c.m.bounds.maxY * 0.9, 0.5, hash(seed * 1.7 + 2))
  const fam = tfam >= 0 ? tfam : fresh
  // (an evergreen's leader ends in a little spruce of its own: coniferNear.ts; a bough's tip is in its own needles)
  if (form === 'needle' && lead === 2) { drawSpruceTip(g, c, x, y, ang, size, fam, 3); return }
  if (form === 'needle' && lead === 0) return
  const atlas = SP.singles(fam, form, c.tint, k, c.m.style.leaf)
  const aTuft = c.alpha * alphaK
  if (aTuft < 1) g.globalAlpha = aTuft
  // [angle off the shoot, length, how far back from the tip]: the smallest and newest leads
  const side = hash(seed * 3.3 + 1) < 0.5 ? -1 : 1
  const set = lead === 2 ? [[1.05 * side, 0.74, 0.7], [-1.0 * side, 0.7, 0.56], [0.82 * side, 0.84, 0.4], [-0.74 * side, 0.8, 0.26], [0.46 * side, 0.72, 0.13], [-0.34 * side, 0.62, 0.05], [0.04 * side, 0.86, 0]]
    : lead ? [[0.95 * side, 0.6, 0.2], [-0.7 * side, 0.46, 0.08], [0.12 * side, 0.3, 0]] : [[0.8 * side, 0.44, 0.12], [-0.5 * side, 0.3, 0]]
  const co0 = Math.cos(ang), si0 = Math.sin(ang)
  set.forEach(([da, len, backK], i) => {
    const a = ang + da + flut * Math.sin(c.time * (2 + hash(i + 3 + seed) * 1.3) + i * 2.1 + seed)
    const ll = c.leaf * len * size * (0.9 + 0.2 * hash(seed + i * 7.7))
    const px = x - co0 * c.leaf * backK * size, py = y - si0 * c.leaf * backK * size
    const co = Math.cos(a), si = Math.sin(a), fl = si * c.lx - co * c.ly < 0 ? -1 : 1, sc = ll / SP.LEAF_L
    g.setTransform(tf.a * co + tf.c * si, tf.b * co + tf.d * si, (-tf.a * si + tf.c * co) * fl, (-tf.b * si + tf.d * co) * fl, tf.a * px + tf.c * py + tf.e, tf.b * px + tf.d * py + tf.f)
    g.drawImage(atlas, ((i + Math.floor(seed)) % SP.LEAF_VARIANTS) * cw, (lead === 2 ? (i % 3 === 0 ? 2 : 3) : i === 0 ? 2 : 3) * ch, cw, ch, -SP.LEAF_STEM * sc, (-SP.LEAF_CH / 2) * sc, SP.LEAF_CW * sc, SP.LEAF_CH * sc)
  })
  g.setTransform(tf)
  g.globalAlpha = 1
}

/** The deep of the crown: the clumps behind, darker, stamped big into a small canvas so they come out soft. */
export function drawDeep(g: CanvasRenderingContext2D, m: TreeModel, _t: number, st: number, R: number, X: (x: number, y: number) => number, Y: (y: number) => number, tint: SP.Tint, sunR: number, from: number, to: number, box: { x0: number; y0: number; x1: number; y1: number }) {
  const style = m.style
  const form: SP.Form = style.kind === 'evergreen' ? 'needle' : style.kind === 'willow' ? 'weep' : 'broad'
  const turn = turnOf(m, st)
  const C = SP.cell(), span = SP.CELL / SP.CLUMP_R
  // (darker than the leaves in front, as shade is)
  const deep: SP.Tint = { dim: Math.min(0.8, tint.dim + 0.3 - 0.08 * Math.min(1, turn * 1.4)), snow: tint.snow }
  const atlases: (SP.Sprite | undefined)[] = []
  const fall = fallOf(m, st)
  for (const l of m.order) {
    if (l.nk !== 2 || l.t > to || l.t <= from) continue
    if (fallen(shedOf(fall, _t, l), l.h1 * 31 + l.h2 * 17, 0.75)) continue
    const px = X(l.x, l.y), py = Y(l.y), rr = R * (0.85 + 0.5 * l.h2), d = rr * span, h = d / 2
    if (px + h < box.x0 || px - h > box.x1 || py + h < box.y0 || py - h > box.y1) continue
    let fam = style.greens[Math.floor(l.h1 * style.greens.length)]
    const tfam = turnFam(m, turn, l.by, l.h1, l.h2)
    if (tfam >= 0) fam = tfam
    const shade = l.sl + (l.sr - l.sl) * sunR
    const row = Math.min(2, Math.floor(shade * SP.SHADES))
    const atlas = atlases[fam] ?? (atlases[fam] = SP.leaves(fam, form, deep))
    g.drawImage(atlas, l.v * C, row * C, C, C, px - h, py - h, d, d)
  }
}

// ---------- light ----------
let dapple: HTMLCanvasElement | null = null
function dappleSprite() {
  if (dapple) return dapple
  const c = (dapple = document.createElement('canvas'))
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,226,170,1)'); gr.addColorStop(0.45, 'rgba(255,214,150,.62)'); gr.addColorStop(1, 'rgba(255,200,130,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  return c
}

/** Sunlight through the crown: soft warm patches on the wood (`wood` is its outline), drifting as the leaves above them move. */
export function drawDapples(g: CanvasRenderingContext2D, c: SprayCtx, wood: Path2D) {
  if (c.quality < 0.25) return
  if (c.sun * c.alpha < 0.05) return
  const R = c.leaf * SPRAY, D = R * 1.5, sp = dappleSprite()
  const ix0 = Math.floor((0 - c.ox) / D) - 1, ix1 = Math.ceil((c.W - c.ox) / D) + 1, iy0 = Math.floor((0 - c.oy) / D) - 1, iy1 = Math.ceil((c.H - c.oy) / D) + 1
  const a = Math.atan2(-c.ly, -c.lx)
  g.save(); g.clip(wood)
  g.globalCompositeOperation = 'lighter'
  for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
    const h = ix * 12.9898 + iy * 78.233
    if (hash(h) > 0.62) continue
    const ph = hash(h + 1) * 6.3
    const x = c.ox + (ix + hash(h + 2)) * D + Math.sin(c.time * 0.5 + ph) * R * 0.05
    const y = c.oy + (iy + hash(h + 3)) * D + Math.cos(c.time * 0.37 + ph) * R * 0.04
    const rx = R * (0.2 + 0.26 * hash(h + 4)), ry = rx * (0.45 + 0.3 * hash(h + 5))
    g.globalAlpha = c.alpha * c.sun * 0.3 * (0.65 + 0.35 * Math.sin(c.time * 0.8 + ph * 2))
    g.save(); g.translate(x, y); g.rotate(a + (hash(h + 6) - 0.5) * 0.7)
    g.drawImage(sp, -rx, -ry, rx * 2, ry * 2)
    g.restore()
  }
  g.restore()
}

/** Shafts of sun slanting through the picture, from the sun's side. */
export function drawShafts(g: CanvasRenderingContext2D, c: SprayCtx) {
  if (c.quality < 0.5) return
  const s = c.sun * c.alpha
  if (s < 0.05) return
  const { W, H } = c, len = Math.hypot(W, H) * 1.2, a = Math.atan2(-c.ly, -c.lx)
  // (they are far off: they drift a third as fast as the tree does)
  const P = W * 0.42, off = c.ox * 0.3 + c.oy * 0.1, lean = H * Math.abs(c.lx / (c.ly || -1))
  const n0 = Math.floor((-lean - off) / P) - 1, n1 = Math.ceil((W + lean - off) / P)
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (let n = n0; n <= n1; n++) {
    const h = n * 7.77
    if (hash(h) > 0.7) continue
    const w = W * (0.03 + 0.06 * hash(h + 1))
    // where it crosses the top of the screen
    const x = off + (n + hash(h + 2) * 0.6) * P
    const al = s * (0.05 + 0.06 * hash(h + 3)) * (0.75 + 0.25 * Math.sin(c.time * 0.4 + h))
    g.save(); g.translate(x - Math.cos(a) * len * 0.15, -Math.sin(a) * len * 0.15); g.rotate(a)
    const gr = g.createLinearGradient(0, -w, 0, w)
    gr.addColorStop(0, 'rgba(255,232,180,0)'); gr.addColorStop(0.5, `rgba(255,232,180,${al.toFixed(3)})`); gr.addColorStop(1, 'rgba(255,232,180,0)')
    g.fillStyle = gr; g.fillRect(0, -w, len, w * 2)
    g.restore()
  }
  g.restore()
}

// ---------- the leaves nearest the eye ----------
const NEAR_C = 200
const nears = new Map<string, HTMLCanvasElement>()
/** A fan of big leaves, out of focus and in shade: what hangs between the eye and the tree. */
function nearSprite(fam: number, form: SP.Form, tint: SP.Tint, leaf?: SP.LeafShape) {
  const key = `${fam}|${form}|${Math.round(tint.dim / 0.08)}|${Math.round(tint.snow * 3)}|${leaf ?? ''}`
  let out = nears.get(key)
  if (out) return out
  if (nears.size > 16) nears.clear()
  const atlas = SP.singles(fam, form, { dim: Math.min(0.85, tint.dim + 0.42), snow: tint.snow }, 1, leaf)
  const a = document.createElement('canvas'); a.width = a.height = NEAR_C
  const g = a.getContext('2d')!
  // five leaves from the lower left corner, reaching up and across
  for (let i = 0; i < 5; i++) {
    const ang = -0.12 - i * 0.33 + (hash(i * 3.1 + fam) - 0.5) * 0.2, L = NEAR_C * (0.62 + 0.22 * hash(i + 7 + fam)), sc = L / SP.LEAF_L
    g.save(); g.translate(NEAR_C * 0.1, NEAR_C * 0.9); g.rotate(ang); if (i % 2) g.scale(1, -1)
    g.drawImage(atlas, (i % SP.LEAF_VARIANTS) * SP.LEAF_CW, (i % 2) * SP.LEAF_CH, SP.LEAF_CW, SP.LEAF_CH, NEAR_C * 0.06, (-SP.LEAF_CH / 2) * sc, SP.LEAF_CW * sc, SP.LEAF_CH * sc)
    g.restore()
  }
  // out of focus: down to a quarter, blurred there, and back
  const q = NEAR_C / 4
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = q; return c }
  const b = mk(), d = mk()
  b.getContext('2d')!.drawImage(a, 0, 0, q, q)
  const tap = (to: HTMLCanvasElement, from: HTMLCanvasElement, o: number, e: number) => {
    const x = to.getContext('2d')!
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, q, q)
    x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.2
    x.drawImage(from, 0, 0); x.drawImage(from, -o, -e); x.drawImage(from, o, e); x.drawImage(from, e, -o); x.drawImage(from, -e, o)
  }
  tap(d, b, 1.2, 0); tap(b, d, 1, 1)
  out = document.createElement('canvas'); out.width = out.height = NEAR_C
  out.getContext('2d')!.drawImage(b, 0, 0, NEAR_C, NEAR_C)
  // (a spruce's sprays fan wider than leaves, out past the sprite's edges: there they fade, never a cut line)
  if (form === 'needle') {
    const o = out.getContext('2d')!, f = NEAR_C * 0.16
    o.globalCompositeOperation = 'destination-out'
    for (const [x0, y0, x1, y1] of [[0, 0, f, 0], [NEAR_C, 0, NEAR_C - f, 0], [0, 0, 0, f], [0, NEAR_C, 0, NEAR_C - f]]) {
      const gr = o.createLinearGradient(x0, y0, x1, y1)
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
      o.fillStyle = gr; o.fillRect(0, 0, NEAR_C, NEAR_C)
    }
    o.globalCompositeOperation = 'source-over'
  }
  nears.set(key, out)
  return out
}

/** Leaves close to the eye, at the edges of the picture. They pass faster than the tree does, so the climb is felt. */
/** How far each near fan is thinned for a bird under it (by its number), and when that was last eased. */
const fanA = new Map<number, number>()
let fanAt = -1
export function drawNear(g: CanvasRenderingContext2D, c: SprayCtx) {
  nearFans.length = 0
  if (c.alpha < 0.05) return
  const { W, H, m } = c, style = m.style
  const form: SP.Form = style.kind === 'evergreen' ? 'needle' : style.kind === 'willow' ? 'weep' : 'broad'
  const turn = turnOf(m, c.st)
  const PAR = 1.7, P = H * 0.9, y0 = c.oy * PAR
  const size = Math.min(W, H) * 0.44
  // (a young tree has no crown to look out through yet)
  let leaves = 0
  for (const l of m.leaves) if (l.t <= c.t && ++leaves >= 160) break
  const leafy = clamp01((leaves - 40) / 120) * (1 - 0.75 * fallOf(m, c.st))
  if (leafy <= 0) return
  const k0 = Math.floor((-size - y0) / P), k1 = Math.ceil((H + size - y0) / P)
  // (in autumn they are fainter: a big blur of red at the screen's edge reads as a stain, not a leaf)
  const A0 = c.alpha * 0.9 * leafy * (1 - 0.45 * turn)
  g.globalAlpha = A0
  for (let k = k0; k <= k1; k++) {
    const h = k * 5.39 + 2
    // (none on the ground: they hang in the crown)
    if (k >= 0) continue
    const left = hash(h) < 0.5
    const y = y0 + (k + 0.25 + 0.5 * hash(h + 1)) * P
    const s = size * (0.8 + 0.45 * hash(h + 2))
    // (they hang in the top of the crown, where the camera is: the first to turn)
    const famAt = (tn: number) => { const tf = turnFam(m, tn, m.bounds.maxY * 0.85, hash(h + 4), hash(h + 3)); return tf >= 0 ? tf : style.greens[Math.floor(hash(h + 4) * style.greens.length)] }
    const fam = famAt(turn)
    // (the dusk deepens over the fan in steps of its picture: the next step is laid over it as it comes, so
    // it darkens smoothly, not in jumps)
    const dq = c.tint.dim / 0.08, dlo = Math.floor(dq), df = dq - dlo
    const sp = nearSprite(fam, form, { dim: dlo * 0.08, snow: c.tint.snow }, c.m.style.leaf), sp2 = df > 0.02 ? nearSprite(fam, form, { dim: (dlo + 1) * 0.08, snow: c.tint.snow }, c.m.style.leaf) : null
    // (turning, the last colour fades off it over a few days of the year: a whole fan the size of a
    // third of the screen changing colour in one frame is a flicker)
    const D = 0.05, was = famAt(turn - D)
    let wasA = 0
    if (was !== fam) { let lo = turn - D, hi = turn; for (let j = 0; j < 6; j++) { const mid = (lo + hi) / 2; if (famAt(mid) === fam) hi = mid; else lo = mid } wasA = 1 - (turn - hi) / D }
    const sway = Math.sin(c.time * 0.7 + h) * 0.035 * (0.6 + c.gust)
    g.save()
    const ox = left ? -s * 0.3 : W + s * 0.3, th = (left ? 0 : Math.PI) + (hash(h + 5) - 0.5) * 0.9 + sway + 0.5
    g.translate(ox, y)
    // the sprite's leaves reach up and to the right from its lower left corner
    g.rotate(th)
    // (where the thick of it is, for what perches in the tree: room.ts)
    const fx = ox + (Math.cos(th) + Math.sin(th)) * s * 0.35, fy = y + (Math.sin(th) - Math.cos(th)) * s * 0.35, fr = s * 0.38
    if (A0 > 0.2) nearFans.push({ x: fx, y: fy, r: fr })
    // (where a bird perches under it, it thins, as leaves nearer the eye part: a robin seen through a
    // blur of leaf is a ghost of itself)
    const want = perched.some((p) => (p.x - fx) ** 2 + (p.y - fy) ** 2 < (fr + p.r) ** 2) ? 0.28 : 1
    const was0 = fanA.get(k) ?? want, step = c.time >= fanAt && c.time - fanAt < 0.25 ? (c.time - fanAt) * 2.2 : 1
    const fa = was0 + Math.max(-step, Math.min(step, want - was0))
    fanA.set(k, fa)
    g.globalAlpha = A0 * fa
    g.drawImage(sp, -s * 0.1, -s * 0.9, s, s)
    if (sp2) { g.globalAlpha = A0 * fa * df; g.drawImage(sp2, -s * 0.1, -s * 0.9, s, s); g.globalAlpha = A0 * fa }
    if (wasA > 0.01) { g.globalAlpha = A0 * fa * Math.min(1, wasA); g.drawImage(nearSprite(was, form, c.tint, c.m.style.leaf), -s * 0.1, -s * 0.9, s, s) }
    g.globalAlpha = A0
    g.restore()
  }
  fanAt = c.time
  g.globalAlpha = 1
}
