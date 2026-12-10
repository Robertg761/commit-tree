// The close view. Up close a crown of leaf clumps is a wall, so here a thinned set of them is drawn
// as what a clump really is: a twig off the wood with single leaves along it, each one stamped
// and moving on its own. Some of the rest make the blurred deep of the crown behind the wood.
import type { Leaf, TreeModel } from './model'
import { FAM } from './model'
import * as SP from './sprites'

/** What the close view needs to know of the camera (camera.ts nearSpec). */
export interface NearSpec {
  /** Screen pixels per tree unit on day t, where the climbing camera is that day. */
  px: (t: number) => number
  /** Changes when px does (another screen, another tree). */
  key: string
  /** A leaf's length on screen, in CSS pixels. */
  leaf: number
}
/** The radius of a twig of leaves, in leaf lengths. */
export const SPRAY = 1.45
/** How far apart drawn twigs are, in twig radii: far enough that the wood shows between them. */
const GAP = +(new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get('gap') ?? 1.25)

const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

interface Near { key: string; leaf: number; host: Int32Array }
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
    const D = (R * GAP) / px, D2 = (R * 0.55) / px
    let ok = l.d > -0.75
    if (ok) for (let j = sx.length - 1; j >= 0; j--) if ((sx[j] - l.bx) ** 2 + (sy[j] - l.by) ** 2 < D * D) { ok = false; break }
    if (ok) { l.nk = 1; sx.push(l.bx); sy.push(l.by); sharp.push(i); continue }
    let deep = l.d < 0.35
    if (deep) for (let j = dx.length - 1; j >= 0; j--) if ((dx[j] - l.bx) ** 2 + (dy[j] - l.by) ** 2 < D2 * D2) { deep = false; break }
    if (deep) { l.nk = 2; dx.push(l.bx); dy.push(l.by) } else l.nk = 0
  }
  // a flower grows on the nearest twig that is drawn and was there when it opened
  const host = new Int32Array(m.flowers.length).fill(-1)
  m.flowers.forEach((f, k) => {
    let best = -1, bd = Infinity
    for (const i of sharp) { const l = m.leaves[i]; if (l.t > f.t + 2) continue; const d = (l.bx - f.bx) ** 2 + (l.by - f.by) ** 2; if (d < bd) { bd = d; best = i } }
    host[k] = best
  })
  n = { key: spec.key, leaf: spec.leaf, host }
  sets.set(m, n)
  return n
}

/** After model.pose: move each flower onto the twig it grows on in the close view. */
export function poseFlowers(m: TreeModel, n: Near, leafUnits: number) {
  m.flowers.forEach((f, k) => {
    const i = n.host[k]
    if (i < 0) return
    const l = m.leaves[i], a = hash(k * 7.31 + 3) * Math.PI * 2, r = leafUnits * (0.25 + 0.6 * hash(k * 3.17 + 1))
    f.x = l.x + Math.cos(a) * r; f.y = l.y + Math.sin(a) * r * 0.6
  })
}

export interface SprayCtx {
  m: TreeModel; t: number; st: number; time: number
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
}

/** Draw the twigs of leaves whose depth passes `want`, back to front. */
export function drawSprays(g: CanvasRenderingContext2D, c: SprayCtx, want: (l: Leaf) => boolean) {
  const { m, t, st, time, X, Y } = c
  const style = m.style
  const form: SP.Form = style.kind === 'evergreen' ? 'needle' : style.kind === 'willow' ? 'weep' : 'broad'
  const turn = style.autumn.length ? 0.86 * clamp01((st - 258) / 62) : 0
  const tf = g.getTransform(), dev = Math.hypot(tf.a, tf.b) || 1
  // how sharp the leaf sprites need to be
  const k = Math.max(1, Math.min(2.5, Math.ceil(((c.leaf * 1.1 * dev) / SP.LEAF_L) * 2) / 2))
  const cw = Math.ceil(SP.LEAF_CW * k), ch = Math.ceil(SP.LEAF_CH * k)
  const atlases: (SP.Sprite | undefined)[] = []
  const R = c.leaf * SPRAY
  const flut = 0.05 + 0.09 * Math.min(1.5, c.gust)
  const droop = style.droop
  g.lineCap = 'round'; g.lineJoin = 'round'
  if (c.alpha < 1) g.globalAlpha = c.alpha
  for (const l of m.order) {
    if (l.nk !== 1 || l.t > t || !want(l)) continue
    const age = t - l.t
    const pop = Math.min(1, age / c.popDur)
    const grow = pop < 1 ? 1 + 2.7 * Math.pow(pop - 1, 3) + 1.7 * Math.pow(pop - 1, 2) : 1
    if (grow < 0.05) continue
    const cx = X(l.x, l.y), cy = Y(l.y)
    if (cx < -R * 2.2 || cx > c.W + R * 2.2 || cy < -R * 2.2 || cy > c.H + R * 2.2) continue
    // where it leaves the wood
    const b = m.branches[l.ab], lb = b.limb >= 0 ? m.limbs[b.limb] : null, q = lb ? c.lam[b.limb] : 1
    const wx = lb ? lb.ax + (b.xs[l.ai] - lb.ax) * q : b.xs[l.ai], wy = lb ? lb.ay + (b.ys[l.ai] - lb.ay) * q : b.ys[l.ai]
    let ax = X(wx, wy), ay = Y(wy)
    let ux = cx - ax, uy = cy - ay, d = Math.hypot(ux, uy)
    const h0 = l.h1 * 53.7 + l.h2 * 17.3 + l.v
    if (d < R * 0.35) { const a = droop > 0.6 ? Math.PI / 2 + (hash(h0) - 0.5) : -Math.PI / 2 + (hash(h0) - 0.5) * 2.6; ux = Math.cos(a); uy = Math.sin(a); d = 0 } else { ux /= d; uy /= d }
    // a twig never longer than a few leaves: a far clump hangs from a point nearer to it
    const reach = R * 1.9
    if (d > reach) { ax = cx - ux * reach; ay = cy - uy * reach; d = reach }
    const len = (d + R * 0.55) * grow
    const tx = ax + ux * len, ty = ay + uy * len
    // it bows a little, and sags under its leaves
    const bow = (hash(h0 + 1) - 0.5) * 0.36 * len, sag = (0.06 + 0.1 * droop) * len
    const mx = (ax + tx) / 2 - uy * bow, my = (ay + ty) / 2 + ux * bow + sag
    const at = (u: number) => { const v = 1 - u; return [v * v * ax + 2 * v * u * mx + u * u * tx, v * v * ay + 2 * v * u * my + u * u * ty, Math.atan2(2 * v * (my - ay) + 2 * u * (ty - my), 2 * v * (mx - ax) + 2 * u * (tx - mx))] as const }
    // colour: fresh growth is lime, it darkens as it matures, and turns in autumn
    let fam = style.greens[Math.floor(l.h1 * style.greens.length)]
    if (age < 9 && style.kind !== 'evergreen') fam = age < 4 ? FAM.lime : (l.h1 < 0.5 ? FAM.lime : fam)
    const turned = l.h2 < turn
    if (turned) fam = style.autumn[Math.floor(l.h1 * 7) % style.autumn.length]
    const shade = l.sl + (l.sr - l.sl) * c.sunR
    const row0 = Math.min(SP.SHADES - 1, Math.floor((0.25 + shade * 0.75) * SP.SHADES))
    const n = form === 'needle' ? 9 : 5 + Math.floor(hash(h0 + 2) * 3)
    const u0 = Math.max(0.12, 1 - (R * 1.75) / Math.max(1, len))
    const stamp = (i: number, back: boolean) => {
      const hi = h0 + i * 9.13
      if ((hash(hi + 4) < 0.42) !== back) return
      const last = i === n
      const u = last ? 1 : u0 + (1 - u0) * ((i + 0.5) / n), f = (u - u0) / (1 - u0 || 1)
      const [px, py, ta] = at(u)
      const side = i % 2 ? 1 : -1
      let ang = last ? ta + (hash(hi) - 0.5) * 0.5 : ta + side * (0.5 + 0.5 * hash(hi)) * (1.08 - 0.5 * f)
      if (droop > 0.6) ang = ang * 0.35 + (Math.PI / 2) * 0.65
      ang += flut * Math.sin(time * (2 + hash(hi + 1) * 1.4) + hi * 3)
      const ll = c.leaf * (0.72 + 0.4 * hash(hi + 2)) * (last ? 1.05 : 0.74 + 0.36 * Math.sin(f * 3)) * grow * (form === 'needle' ? 0.8 : 1)
      // a turning tree is mottled: some leaves a step ahead of their twig, some behind
      let fm = fam
      if (style.autumn.length && turn > 0.05 && hash(hi + 5) < 0.3) fm = l.h2 < turn + 0.2 ? style.autumn[Math.floor(hash(hi + 6) * style.autumn.length)] : fm
      const row = Math.max(0, Math.min(SP.SHADES - 1, row0 + (back ? -1 : hash(hi + 7) < 0.3 ? 1 : 0)))
      const atlas = atlases[fm] ?? (atlases[fm] = SP.singles(fm, form, c.tint, k))
      const co = Math.cos(ang), si = Math.sin(ang)
      // the lit half of the leaf turns to the sun
      const fl = si * c.lx - co * c.ly < 0 ? -1 : 1
      const sc = ll / SP.LEAF_L
      g.setTransform(tf.a * co + tf.c * si, tf.b * co + tf.d * si, (-tf.a * si + tf.c * co) * fl, (-tf.b * si + tf.d * co) * fl, tf.a * px + tf.c * py + tf.e, tf.b * px + tf.d * py + tf.f)
      g.drawImage(atlas, (Math.floor(hash(hi + 8) * SP.LEAF_VARIANTS) % SP.LEAF_VARIANTS) * cw, row * ch, cw, ch, -SP.LEAF_STEM * sc, (-SP.LEAF_CH / 2) * sc, SP.LEAF_CW * sc, SP.LEAF_CH * sc)
    }
    for (let i = 0; i <= n; i++) stamp(i, true)
    g.setTransform(tf)
    // the twig itself
    const tw = Math.max(1.2, c.leaf * 0.06) * Math.min(1, grow)
    g.strokeStyle = c.wood; g.lineWidth = tw
    g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(mx, my, tx, ty); g.stroke()
    if (tw > 2) { g.strokeStyle = c.woodLit; g.lineWidth = tw * 0.35; g.beginPath(); g.moveTo(ax + c.lx * tw * 0.25, ay + c.ly * tw * 0.25); g.quadraticCurveTo(mx + c.lx * tw * 0.25, my + c.ly * tw * 0.25, tx, ty); g.stroke() }
    for (let i = 0; i <= n; i++) stamp(i, false)
    g.setTransform(tf)
  }
  g.globalAlpha = 1
}

/** The deep of the crown: the clumps behind, darker, stamped big into a small canvas so they come out soft. */
export function drawDeep(g: CanvasRenderingContext2D, m: TreeModel, _t: number, st: number, R: number, X: (x: number, y: number) => number, Y: (y: number) => number, tint: SP.Tint, sunR: number, from: number, to: number, box: { x0: number; y0: number; x1: number; y1: number }) {
  const style = m.style
  const form: SP.Form = style.kind === 'evergreen' ? 'needle' : style.kind === 'willow' ? 'weep' : 'broad'
  const turn = style.autumn.length ? 0.86 * clamp01((st - 258) / 62) : 0
  const C = SP.cell(), span = SP.CELL / SP.CLUMP_R
  const deep: SP.Tint = { dim: Math.min(0.8, tint.dim + 0.3), snow: tint.snow }
  const atlases: (SP.Sprite | undefined)[] = []
  for (const l of m.order) {
    if (l.nk !== 2 || l.t > to || l.t <= from) continue
    const px = X(l.x, l.y), py = Y(l.y), rr = R * (0.85 + 0.5 * l.h2), d = rr * span, h = d / 2
    if (px + h < box.x0 || px - h > box.x1 || py + h < box.y0 || py - h > box.y1) continue
    let fam = style.greens[Math.floor(l.h1 * style.greens.length)]
    if (l.h2 < turn) fam = style.autumn[Math.floor(l.h1 * 7) % style.autumn.length]
    const shade = l.sl + (l.sr - l.sl) * sunR
    const row = Math.min(2, Math.floor(shade * SP.SHADES))
    const atlas = atlases[fam] ?? (atlases[fam] = SP.leaves(fam, form, deep))
    g.drawImage(atlas, l.v * C, row * C, C, C, px - h, py - h, d, d)
  }
}
