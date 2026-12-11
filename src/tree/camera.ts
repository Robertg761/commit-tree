// The camera during the year: tight on the tree, like a climbing game. The tree is the same size on
// screen all year (a leaf is a leaf, a hand's breadth of trunk is a hand's breadth), so what changes
// is where the camera is: it climbs the trunk with the newest growth, the trunk's leading shoot
// running on up out of the picture. Only the finale pulls back to show the whole tree (Grow.tsx).
import type { TreeModel } from './model'
import { LEAF_EXP, clumpR, fitBox, type View } from './draw'
import { SPRAY, type NearSpec } from './paint'

/** Where the camera's eye sits, from the top of the screen; and how low it may be pushed to keep the highest new leaves in frame. */
const FRONT = 0.47, FRONT_LOW = 0.64, HEAD = 0.13
/** How far the camera's eye is drawn from the newest leaves down toward the join of their limb with the trunk. */
const JOIN = 0.55
/** How far above that join the eye may go, in tree units. */
const RISE = 0.05
/** How much closer the camera is on a sapling than on the grown tree. */
const CLOSER = 0.14
/** The story cards' column on a wide screen: the tree is centred in what's left. */
const CARDS = 470

/** What a tree does over its year, by day, whatever the screen: where it is growing, and how tall it stands. */
interface Track {
  n: number
  /** How grown the tree is (model.scale). */
  G: Float32Array
  /** The newest growth, in tree space: smoothed, and never lower than it has been. */
  fx: Float32Array; fy: Float32Array
  /** The trunk's x at that height, in tree space. */
  tx: Float32Array
  /** The highest of the newest leaves, in tree space: never lower than it has been. */
  top: Float32Array
}
const tracks = new WeakMap<TreeModel, Track>()

function trackOf(m: TreeModel): Track {
  let k = tracks.get(m)
  if (k) return k
  const n = Math.max(2, Math.ceil(m.end - m.start) + 3)
  const G = new Float32Array(n), fx = new Float32Array(n), fy = new Float32Array(n), tx = new Float32Array(n), top = new Float32Array(n)
  const trunk = m.branches[0]
  const trunkX = (y: number) => {
    for (let i = 1; i < trunk.ys.length; i++) if (trunk.ys[i] >= y) { const f = (y - trunk.ys[i - 1]) / Math.max(1e-6, trunk.ys[i] - trunk.ys[i - 1]); return trunk.xs[i - 1] + (trunk.xs[i] - trunk.xs[i - 1]) * f }
    return trunk.xs[trunk.xs.length - 1]
  }
  const span = m.end - m.start
  // the newest growth is the leaves that opened in the last few weeks (days, in a short year)
  const win = Math.max(1, Math.min(20, span * 0.06))
  const lam = new Float32Array(m.limbs.length)
  let have = false
  for (let d = 0; d < n; d++) {
    const t = m.start + d
    G[d] = m.scale(t)
    for (let i = 0; i < lam.length; i++) lam[i] = m.lam(i, t)
    let sx = 0, sy = 0, w = 0, hi = -1
    for (const l of m.leaves) {
      // (the leaves on the trunk's own leading shoot run ahead of the growth: the camera doesn't chase them)
      if (l.t > t || l.t < t - win || l.ab === 0) continue
      let x = l.bx, y = l.by
      if (l.limb >= 0) { const L = m.limbs[l.limb], q = lam[l.limb]; x = L.ax + (x - L.ax) * q; y = L.ay + (y - L.ay) * q }
      // the newest of them count for more
      const a = 1 - 0.6 * (t - l.t) / win
      sx += x * a; sy += y * a; w += a
      if (y > hi) hi = y
    }
    if (w) { fx[d] = sx / w; fy[d] = sy / w; top[d] = hi; have = true }
    // in a quiet stretch nothing grows: stay where the last growth was
    else if (have) { fx[d] = fx[d - 1]; fy[d] = fy[d - 1]; top[d] = top[d - 1] }
    // before the first leaf: the tip of the sapling
    else { const y = m.trunkAt(t); fx[d] = trunkX(y); fy[d] = y + m.leadAt(t) * 0.5; top[d] = m.tipAt(t) }
    // (while it is a sapling, its leading tip is the newest growth there is: it stays in frame, so the
    // climb starts at once rather than watching a pole leave the top of the screen)
    if (t - m.start < span * 0.3) top[d] = Math.max(top[d], m.tipAt(t))
  }
  // The wood is the picture: the camera looks between the newest leaves and the place where the
  // limb they grow on leaves the trunk, so the thick of the trunk is in frame below the new growth.
  {
    const joins = m.limbs.map((L) => ({ t: L.tb, y: L.ay })).sort((a, b) => a.t - b.t)
    let j = -1
    for (let d = 0; d < n; d++) {
      const t = m.start + d
      while (j + 1 < joins.length && joins[j + 1].t <= t) j++
      // (and never far above that join: high leaves are seen at the top of the picture, the trunk stays in it)
      if (j >= 0) fy[d] = Math.min(fy[d] + (Math.min(fy[d], joins[j].y) - fy[d]) * JOIN, joins[j].y + RISE)
    }
  }
  // smooth it, so the camera drifts between busy weeks instead of jumping
  const r = Math.max(1, Math.round(win * 0.6))
  const smooth = (a: Float32Array, r: number) => {
    const o = new Float32Array(n)
    for (let d = 0; d < n; d++) { let s = 0, c = 0; for (let j = Math.max(0, d - r); j <= Math.min(n - 1, d + r); j++) { s += a[j]; c++ } o[d] = s / c }
    return o
  }
  const sx = smooth(fx, r), sy = smooth(fy, r), st = smooth(top, r)
  // a climb only goes up
  for (let d = 1; d < n; d++) { if (sy[d] < sy[d - 1]) sy[d] = sy[d - 1]; if (st[d] < st[d - 1]) st[d] = st[d - 1] }
  for (let d = 0; d < n; d++) tx[d] = trunkX(sy[d])
  k = { n, G, fx: sx, fy: sy, tx, top: st }
  tracks.set(m, k)
  return k
}

/** What sets the scale of the climb: the grown trunk's foot would be this many CSS pixels in radius.
 *  And a single leaf's length in the close view. */
const trunkPx = (Wv: number) => Math.max(75, Math.min(124, 0.125 * Wv))
const leafLen = (Wv: number, H: number) => Math.max(38, Math.min(88, 0.094 * Math.min(Wv, H)))
/** The trunk's radius where the camera looks, in CSS pixels: the trunk is about a seventh of the
 *  picture's width on a wide screen, a fifth on a phone (draw.ts keeps it so all year). */
const eyeTrunkPx = (Wv: number) => Math.max(40, Math.min(80, 0.075 * Wv))

interface Path { W: number; H: number; wide: boolean; s1: number; s: Float32Array; x0: Float32Array; gy: Float32Array }
const paths = new WeakMap<TreeModel, Path>()

/** The camera for every day of the year on this screen. */
function pathOf(m: TreeModel, W: number, H: number, wide: boolean): Path {
  let p = paths.get(m)
  if (p && p.W === W && p.H === H && p.wide === wide) return p
  const k = trackOf(m), n = k.n
  const Wv = wide ? W - CARDS : W
  const ground = wide ? 0.86 : 0.8
  const far = wide ? fitBox(m.bounds, Wv, H, 0.86, 0.14) : fitBox(m.bounds, W, H, 0.8, 0.2)
  // the zoom at the end of the year: set by the wood, so the grown trunk is its share of the screen wide
  // (the same for every tree: a trunk 0.05 of the tree's height through would be trunkPx in radius)
  const s1 = Math.max(far.s * 1.5, trunkPx(Wv) / 0.05)
  // a narrow screen leans further toward the side that's growing: there is less room beside the trunk
  // (but not much: swinging from side to side as the growth moves, the climb reads as a slide)
  const lean = wide ? 0.36 : 0.55
  const s = new Float32Array(n), x0 = new Float32Array(n), gy = new Float32Array(n)
  for (let d = 0; d < n; d++) {
    const G = k.G[d]
    // The model's tree grows by scaling up; the camera backs off as it does, so on screen it is
    // the same size all year (a sapling is seen a touch closer) and only lengthens.
    const z = (s1 / G) * (1 + CLOSER * (1 - G))
    s[d] = z
    const front = k.fy[d] * G * z, top = k.top[d] * G * z
    // the ground stays at the bottom until the newest growth climbs past its place on screen
    let g = Math.max(H * ground, H * FRONT + front)
    // keep the highest new leaves in frame too, as long as the eye stays well on screen
    g = Math.max(g, Math.min(H * HEAD + top, H * FRONT_LOW + front))
    // and it never stands still for long: a slow climb of its own, day by day, for as long as the
    // newest growth is well in frame (a climb that parks for weeks shows the same picture for weeks)
    if (d) g = Math.max(g, Math.min(gy[d - 1] + H * 0.0035, H * FRONT_LOW + front))
    gy[d] = d && g < gy[d - 1] ? gy[d - 1] : g
    // tight on the trunk, swaying toward the growth, the trunk never far from the middle
    const off = Math.max(-0.3 * Wv, Math.min(0.3 * Wv, lean * (k.fx[d] - k.tx[d]) * G * z))
    x0[d] = Wv / 2 - k.tx[d] * G * z - off
  }
  // That climb is a staircase: it waits at each limb while the limb fills out (for months, on a long
  // first stretch), then hurries up the trunk to the next. Even it out: from the start of each limb's
  // stretch to the next it climbs at one steady pace (the trunk is climbing too), as long as the newest
  // leaves stay well in the picture; so the picture is never the same for weeks, and never lurches.
  {
    const mid = new Float32Array(n), ok = (d: number) => k.G[d] * s[d]
    for (let d = 0; d < n; d++) mid[d] = (gy[d] - H * 0.5) / ok(d)
    const keys = [0, ...m.limbs.map((L) => Math.round(L.tb - m.start)).filter((d) => d > 4 && d < n - 5).sort((a, b) => a - b), n - 1]
    const even = new Float32Array(n)
    for (let j = 0; j + 1 < keys.length; j++) {
      const a = keys[j], b = keys[j + 1]
      for (let d = a; d <= b; d++) even[d] = b > a ? mid[a] + (mid[b] - mid[a]) * (d - a) / (b - a) : mid[a]
    }
    // (rounded at the joins, so the pace changes gently from one stretch to the next)
    const R = 8, sm = new Float32Array(n)
    for (let d = 0; d < n; d++) { let t = 0, c = 0; for (let j = Math.max(0, d - R); j <= Math.min(n - 1, d + R); j++) { t += even[j]; c++ } sm[d] = t / c }
    for (let d = 0; d < n; d++) {
      const z = ok(d), front = k.fy[d] * z
      let g = sm[d] * z + H * 0.5
      // the newest leaves no higher than a third of the way down, no lower than three quarters
      g = Math.max(H * 0.33 + front, Math.min(H * 0.74 + front, g))
      // (and a sapling's leading tip, the newest growth there is, stays in frame while the eye can)
      g = Math.max(g, Math.min(H * HEAD + k.top[d] * z, H * FRONT_LOW + front))
      g = Math.max(g, H * ground)
      gy[d] = d && g < gy[d - 1] ? gy[d - 1] : g
    }
  }
  // (the sapling's tip can push the climb ahead of that pace for a week or two: eased in and out of it)
  {
    const R = 6, sg = new Float32Array(n)
    for (let d = 0; d < n; d++) { let t = 0, c = 0; for (let j = Math.max(0, d - R); j <= Math.min(n - 1, d + R); j++) { const w = 1 - Math.abs(j - d) / (R + 1); t += Math.max(gy[j], gy[d] - 1e9) * w; c += w } sg[d] = t / c }
    for (let d = 0; d < n; d++) {
      const ceil = Math.max(H * ground, H * 0.56 + m.tipAt(m.start + d) * k.G[d] * s[d])
      gy[d] = Math.max(d ? gy[d - 1] : 0, Math.min(sg[d], ceil), H * ground)
    }
  }
  // the sideways sway eased over a few weeks of the year, so the camera drifts rather than swings
  {
    const R = 12, sx = new Float32Array(n)
    for (let d = 0; d < n; d++) { let t = 0, c = 0; for (let j = Math.max(0, d - R); j <= Math.min(n - 1, d + R); j++) { const w = 1 - Math.abs(j - d) / (R + 1); t += x0[j] * w; c += w } sx[d] = t / c }
    x0.set(sx)
  }
  p = { W, H, wide, s1, s, x0, gy }
  paths.set(m, p)
  return p
}

/** Catmull-Rom cubic interpolation along a sampled day track (eliminates velocity kinks at integer days). */
function catmull(a: Float32Array, i: number, u: number) {
  const n = a.length - 1
  const p0 = a[Math.max(0, i - 1)], p1 = a[i], p2 = a[Math.min(n, i + 1)], p3 = a[Math.min(n, i + 2)]
  const u2 = u * u, u3 = u2 * u
  return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
}

/** Where the camera wants to be on day t of the climb. */
export function climbView(m: TreeModel, t: number, W: number, H: number, wide: boolean): View {
  const p = pathOf(m, W, H, wide), n = p.s.length
  const q = Math.max(0, Math.min(n - 1.001, t - m.start)), i = Math.floor(q), u = q - i
  // (the zoom from how grown the tree is at this very moment, not from the day's two ends: in a short
  // year the tree grows a good deal within a day, and the picture would swell and shrink with it)
  const G = m.scale(Math.max(m.start, Math.min(m.start + n - 1.001, t)))
  return { s: (p.s1 / G) * (1 + CLOSER * (1 - G)), x0: catmull(p.x0, i, u), gy: catmull(p.gy, i, u) }
}

/** The whole tree, centred under the title: the view the finale pulls back to. */
export function finaleView(m: TreeModel, W: number, H: number, wide: boolean): View {
  return fitBox(m.bounds, W, H, wide ? 0.86 : 0.8, wide ? 0.34 : 0.36)
}

/** A view part of the way (e, 0..1) from a to b, as one zoom about a fixed point of the screen. */
export function zoomBetween(a: View, b: View, e: number, W: number, H: number): View {
  const s = a.s * Math.pow(b.s / a.s, e)
  // the middle of the screen, in drawn units, for each view
  const ax = (W / 2 - a.x0) / a.s, ay = (a.gy - H / 2) / a.s, bx = (W / 2 - b.x0) / b.s, by = (b.gy - H / 2) / b.s
  const d = 1 / b.s - 1 / a.s
  const w = Math.abs(d) < 1e-9 ? e : (1 / s - 1 / a.s) / d
  const cx = ax + (bx - ax) * w, cy = ay + (by - ay) * w
  return { s, x0: W / 2 - cx * s, gy: H / 2 + cy * s }
}

/** What the close view (paint.ts) needs to know of this camera. */
export function nearSpec(m: TreeModel, W: number, H: number, wide: boolean): NearSpec {
  const Wv = wide ? W - CARDS : W
  const k = trackOf(m)
  const eye = (t: number) => { const q = Math.max(0, Math.min(k.n - 1.001, t - m.start)), i = Math.floor(q); return k.fy[i] + (k.fy[i + 1] - k.fy[i]) * (q - i) }
  const fin = finaleView(m, W, H, wide).s / climbView(m, m.end, W, H, wide).s
  return { px: (t) => climbView(m, t, W, H, wide).s * m.scale(t), key: `${W}x${H}`, leaf: leafLen(Wv, H), trunk: eyeTrunkPx(Wv), eye, fin }
}

/** How big a clump of leaves is on screen on day t, as a radius in CSS pixels: a twig of single
 *  leaves in the close view, a leaf clump when pulled back. `cam` is the camera's view (before
 *  treeView). Effects and weather size themselves by it. */
export function leafPx(m: TreeModel, t: number, cam: View, near?: NearSpec) {
  const far = clumpR(m) * cam.s * Math.pow(m.scale(t), LEAF_EXP)
  if (!near) return far
  const a = Math.max(0, Math.min(1, ((cam.s * m.scale(t)) / near.px(t) - 0.55) / 0.3))
  return far + (near.leaf * SPRAY - far) * a
}
