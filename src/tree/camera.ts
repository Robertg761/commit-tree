// The camera during the year: tight on the tree, like a climbing game. Leaf clumps stay the same
// size on screen all year, so the young tree is seen whole and close, and as it grows it outgrows
// the frame: the ground sinks away and the camera climbs with the newest growth, a little head room
// above it for whatever comes next. Only the finale pulls back to show the whole tree (Grow.tsx).
import type { TreeModel } from './model'
import { LEAF_EXP, boundsTimeline, clumpR, fitBox, type View } from './draw'
import { SPRAY, type NearSpec } from './paint'

const QP = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')
const qn = (k: string, d: number) => QP.has(k) ? +QP.get(k)! : d
/** Where the newest growth sits, from the top of the screen; and how low it may be pushed to keep the crown's top in frame. */
const FRONT = qn('front', 0.46), FRONT_LOW = 0.62, HEAD = 0.07
/** How far the camera's eye is drawn from the newest leaves down toward the join of their limb with the trunk. */
const JOIN = qn('join', 0.5)
/** How much closer the camera is on a young tree: the zoom goes with the tree's growth to minus this power. */
const CLOSER = qn('closer', 0.45)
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
  /** The top of the crown, in drawn units (tree space times G). */
  top: Float32Array
  /** How much closer the camera comes while the trunk is still thin, so the wood always fills its share of the screen. */
  boost: Float32Array
}
const tracks = new WeakMap<TreeModel, Track>()

function trackOf(m: TreeModel): Track {
  let k = tracks.get(m)
  if (k) return k
  const n = Math.max(2, Math.ceil(m.end - m.start) + 3)
  const G = new Float32Array(n), fx = new Float32Array(n), fy = new Float32Array(n), tx = new Float32Array(n), top = new Float32Array(n), boost = new Float32Array(n)
  const before = m.commitsBy(m.start - 1), sapR = m.style.trunkR * (0.14 + 0.5 * m.sapling.size)
  const trunk = m.branches[0]
  const trunkX = (y: number) => {
    for (let i = 1; i < trunk.ys.length; i++) if (trunk.ys[i] >= y) { const f = (y - trunk.ys[i - 1]) / Math.max(1e-6, trunk.ys[i] - trunk.ys[i - 1]); return trunk.xs[i - 1] + (trunk.xs[i] - trunk.xs[i - 1]) * f }
    return trunk.xs[trunk.xs.length - 1]
  }
  const span = m.end - m.start
  // the newest growth is the leaves that opened in the last few weeks (days, in a short year)
  const win = Math.max(1, Math.min(20, span * 0.06))
  const lam = new Float32Array(m.limbs.length)
  const boundsAt = boundsTimeline(m)
  let have = false
  for (let d = 0; d < n; d++) {
    const t = m.start + d
    G[d] = m.scale(t)
    // the trunk is as thick as the commits that have flowed through it (draw.ts)
    const tr = Math.max(sapR, m.style.trunkR * Math.sqrt(Math.max(0, Math.min(1, (m.commitsBy(t) - before) / m.total))))
    boost[d] = Math.max(1, Math.min(BOOST_MAX, Math.pow(m.style.trunkR / tr, BOOST)))
    top[d] = boundsAt(t).maxY
    for (let i = 0; i < lam.length; i++) lam[i] = m.lam(i, t)
    let sx = 0, sy = 0, w = 0
    for (const l of m.leaves) {
      if (l.t > t || l.t < t - win) continue
      let x = l.bx, y = l.by
      if (l.limb >= 0) { const L = m.limbs[l.limb], q = lam[l.limb]; x = L.ax + (x - L.ax) * q; y = L.ay + (y - L.ay) * q }
      // the newest of them count for more
      const a = 1 - 0.6 * (t - l.t) / win
      sx += x * a; sy += y * a; w += a
    }
    if (w) { fx[d] = sx / w; fy[d] = sy / w; have = true }
    // in a quiet stretch nothing grows: stay where the last growth was
    else if (have) { fx[d] = fx[d - 1]; fy[d] = fy[d - 1] }
    // before the first leaf: the tip of the sapling
    else { const y = m.trunkAt(t); fx[d] = trunkX(y); fy[d] = y }
  }
  // The wood is the picture: the camera looks between the newest leaves and the place where the
  // limb they grow on leaves the trunk, so the thick of the trunk is in frame below the new growth.
  {
    const joins = m.limbs.map((L) => ({ t: L.tb, y: L.ay })).sort((a, b) => a.t - b.t)
    let j = -1
    for (let d = 0; d < n; d++) {
      const t = m.start + d
      while (j + 1 < joins.length && joins[j + 1].t <= t) j++
      if (j >= 0) fy[d] = fy[d] + (Math.min(fy[d], joins[j].y) - fy[d]) * JOIN
    }
  }
  // smooth it, so the camera drifts between busy weeks instead of jumping
  const r = Math.max(1, Math.round(win * 0.6))
  const smooth = (a: Float32Array, r: number) => {
    const o = new Float32Array(n)
    for (let d = 0; d < n; d++) { let s = 0, c = 0; for (let j = Math.max(0, d - r); j <= Math.min(n - 1, d + r); j++) { s += a[j]; c++ } o[d] = s / c }
    return o
  }
  const sx = smooth(fx, r), sy = smooth(fy, r), st = smooth(top, Math.max(1, r >> 1)), sb = smooth(boost, Math.max(2, r))
  // a climb only goes up
  for (let d = 1; d < n; d++) { if (sy[d] < sy[d - 1]) sy[d] = sy[d - 1]; if (st[d] < st[d - 1]) st[d] = st[d - 1] }
  for (let d = 0; d < n; d++) tx[d] = trunkX(sy[d])
  k = { n, G, fx: sx, fy: sy, tx, top: st, boost: sb }
  tracks.set(m, k)
  return k
}

/** The trunk's radius on screen once the tree is grown, in CSS pixels: the trunk is about a sixth
 *  of a wide screen, a quarter of a phone's. And a single leaf's length in the close view. */
const trunkPx = (Wv: number) => Math.max(46, Math.min(124, 0.125 * Wv)) * qn('trunk', 1)
const leafLen = (Wv: number, H: number) => Math.max(40, Math.min(98, 0.105 * Math.min(Wv, H))) * qn('leaf', 1)
/** While the trunk is thin the camera is closer by (finished radius / radius now) to this power, up to a limit. */
const BOOST = 0.6, BOOST_MAX = 2.2

interface Path { W: number; H: number; wide: boolean; s: Float32Array; x0: Float32Array; gy: Float32Array }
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
  const s1 = Math.max(far.s * 1.5, trunkPx(Wv) / m.style.trunkR)
  // a narrow screen leans further toward the side that's growing: there is less room beside the trunk
  const lean = wide ? 0.5 : 0.8
  const s = new Float32Array(n), x0 = new Float32Array(n), gy = new Float32Array(n)
  for (let d = 0; d < n; d++) {
    const G = k.G[d]
    // A young tree is seen closer. Leaves are drawn at G^LEAF_EXP of their size, so this much
    // keeps them nearly the same on screen all year (a little bigger on the sapling), while the
    // wood and the distances between things grow through the frame.
    const z = s1 * Math.pow(G, -CLOSER) * k.boost[d]
    s[d] = z
    const front = k.fy[d] * G * z, top = k.top[d] * z
    // the ground stays at the bottom until the newest growth climbs past its place on screen
    let g = Math.max(H * ground, H * FRONT + front)
    // keep the crown's top in frame too, as long as the newest growth stays well on screen
    g = Math.max(g, Math.min(H * HEAD + top, H * FRONT_LOW + front))
    gy[d] = d && g < gy[d - 1] ? gy[d - 1] : g
    // tight on the trunk, swaying toward the growth, the trunk never far from the middle
    const off = Math.max(-0.3 * Wv, Math.min(0.3 * Wv, lean * (k.fx[d] - k.tx[d]) * G * z))
    x0[d] = Wv / 2 - k.tx[d] * G * z - off
  }
  p = { W, H, wide, s, x0, gy }
  paths.set(m, p)
  return p
}

/** Where the camera wants to be on day t of the climb. */
export function climbView(m: TreeModel, t: number, W: number, H: number, wide: boolean): View {
  const p = pathOf(m, W, H, wide), n = p.s.length
  const q = Math.max(0, Math.min(n - 1.001, t - m.start)), i = Math.floor(q), u = q - i
  return { s: p.s[i] + (p.s[i + 1] - p.s[i]) * u, x0: p.x0[i] + (p.x0[i + 1] - p.x0[i]) * u, gy: p.gy[i] + (p.gy[i + 1] - p.gy[i]) * u }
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
  return { px: (t) => climbView(m, t, W, H, wide).s * m.scale(t), key: `${W}x${H}`, leaf: leafLen(Wv, H) }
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
