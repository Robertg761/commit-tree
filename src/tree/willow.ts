// The weeping willow's far crown (draw.ts drawLeaves, form 'weep'). Pulled back, a willow is not a
// mass of leaf clumps: it is a dome of arching limbs with curtains of fine hanging strands falling
// from them nearly to the ground all round. So each leaf clump of the model is a bundle of strands
// hanging from where it grows (its x, y) toward the hem of the curtain: the curtains are the
// year's own leaves, and a limb that carried more of the work hangs a wider, fuller curtain.
//
// The strands are painted once into an atlas per colour (a few lengths, four variants, five shades
// of light) and stamped, stretched a little to the length each bundle hangs. Back curtains are
// stamped deeper and cooler, the ones in front of the trunk lit; where they hang in front of the
// trunk they stop short and thin out, so the trunk and the feet of the limbs show through.
import type { TreeModel } from './model'
import { FAM } from './model'
import * as SP from './sprites'
import { fallOf, fallen, shedOf, turnFam, turnOf } from './paint'
import { seen } from './room'
import { critterAt } from './critters'

interface Box { x0: number; y0: number; x1: number; y1: number; mark: boolean; over: boolean; open?: number }
type RGB = [number, number, number]

/** A cell of the strand atlas is CW wide (detail-1 pixels); its height is CW times one of LENGTHS. */
const CW = 48
const LENGTHS = [2.4, 4.4, 8]
const CH_MAX = CW * LENGTHS[LENGTHS.length - 1]
const VARIANTS = 4, SHADES = 5
/** How wide a bundle of strands is drawn, in tree units (about the same for every willow, so a
 *  leaf is a leaf: a busier year's curtain is fuller, not finer). */
const BUNDLE = 0.092
/** How far the curtain flares out toward its hem, as a share of how far it hangs (the fountain). */
const FLARE = 0.09

// The willow's colours: hue, saturation, lightness (its own, finer than the leaf families: a
// willow turns through lime-yellow and lemon to gold, and its shade is amber, never olive).
const GREEN = 0, LIME = 1, LIME_YELLOW = 2, LEMON = 3, GOLD = 4, AMBER = 5
const TONES: [number, number, number][] = [
  [88, 40, 41], // summer: a soft, slightly silvery green
  [80, 56, 49], // fresh growth
  [57, 72, 54], // the first of the turn, lime-yellow
  [51, 80, 59], // lemon and butter
  [45, 80, 55], // gold
  [38, 76, 49], // deep gold, amber
]
/** Which of its colours a leaf family is on a willow (`turned`: it is the autumn's, not the summer's). */
function toneOf(fam: number, turned: boolean) {
  switch (fam) {
    case FAM.lime: return turned ? LIME_YELLOW : LIME
    case FAM.olive: return turned ? LIME_YELLOW : GREEN
    case FAM.green: case FAM.deep: case FAM.pine: return GREEN
    case FAM.butter: return LEMON
    case FAM.gold: return GOLD
    default: return AMBER
  }
}

/** A tone of the turned crown in one willow's own gold (pal 0 lemon, 1 gold, 2 amber, 3 green-tipped). */
function paletteTone(pal: number, tone: number, h: number, high: number) {
  if (pal === 0) return tone === GOLD ? (h < 0.7 ? LEMON : GOLD) : tone === AMBER ? GOLD : tone
  if (pal === 2) return tone === LIME_YELLOW ? LEMON : tone === LEMON ? GOLD : tone === GOLD && h < 0.5 ? AMBER : tone
  if (pal === 3 && high < 0.55 && h < 0.45) return h < 0.16 ? LIME : LIME_YELLOW
  return tone
}

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822507); s = Math.imul(s ^ (s >>> 13), 3266489909); s ^= s >>> 16; return (s >>> 0) / 4294967296 }
}
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
function hueToward(a: number, b: number, f: number) { const d = ((b - a + 540) % 360) - 180; return (a + d * f + 360) % 360 }
function hslRgb(h: number, s: number, l: number): RGB {
  s = Math.max(0, Math.min(100, s)) / 100; l = Math.max(0, Math.min(100, l)) / 100
  const a = s * Math.min(l, 1 - l), hh = ((h % 360) + 360) % 360
  const f = (n: number) => { const k = (n + hh / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }
  return [f(0), f(8), f(4)]
}
const mixRgb = (c: RGB, d: RGB, f: number): RGB => [c[0] + (d[0] - c[0]) * f, c[1] + (d[1] - c[1]) * f, c[2] + (d[2] - c[2]) * f]
const rgba = (c: RGB, a = 1) => `rgba(${Math.round(Math.max(0, Math.min(255, c[0])))},${Math.round(Math.max(0, Math.min(255, c[1])))},${Math.round(Math.max(0, Math.min(255, c[2])))},${a})`
const VIOLET: RGB = [46, 28, 76]

/** A colour of the willow in one shade (k 0 the deepest, 1 full sun), one of four tones of leaf (c 0 darkest). */
function colourOf(tone: number, k: number, c: number): RGB {
  const [H, S, L] = TONES[tone]
  const warm = H < 70
  // (a yellow in shade goes amber, not olive; a green goes a little blue)
  // (yellow darkened is olive: in shade it goes toward amber instead, and never as dark)
  // (deep in the curtain an olive-gold, a little darker: depth behind the lit strands, never brown)
  // (the back of the curtain an olive-gold, deeper and cooler, the front lit: two planes, not one flat tone)
  const h = warm ? hueToward(H, 44, 0.6 * Math.pow(1 - k, 1.1) * (0.6 + 0.4 * (3 - c) / 3)) + (c - 1.5) * 2.4 : hueToward(H, 150, 0.22 * (1 - k)) + (c - 1.5) * 2.5
  const s = S * (warm ? 0.76 + 0.26 * k : 0.72 + 0.3 * k)
  const l = L * (warm ? 0.62 + 0.5 * k : 0.6 + 0.52 * k) * (0.76 + 0.16 * c)
  return mixRgb(hslRgb(h, s, Math.min(90, l)), VIOLET, (warm ? 0.22 : 0.2) * Math.max(0, 1 - k * 2.2))
}

/**
 * One bundle of strands, CH tall, in the cell at (ox, oy): five strands that leave a twig at its top,
 * arch a little outward, then hang, swaying, each ending at its own length so the hem is stringy.
 * Along each, narrow leaves alternate, hanging; smaller to the tip. Painted in four tones (one fill
 * each), the lighter ones nearer the top where the sun reaches.
 */
function paintBundle(g: CanvasRenderingContext2D, ox: number, oy: number, CH: number, tone: number, shade: number, variant: number, len: number) {
  const r = rng(911 + variant * 7717 + len * 131)
  const k = shade / (SHADES - 1)
  const n = 9
  const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()]
  const stems = new Path2D()
  const long = Math.floor(r() * n)
  // (the strands hang in two or three locks, with a little air between them)
  const locks = 2 + (variant & 1), lockOf = (i: number) => Math.min(locks - 1, Math.floor((i / n) * locks))
  const lockX = Array.from({ length: locks }, (_, j) => 0.16 + 0.68 * ((j + 0.5) / locks) + (r() - 0.5) * 0.08)
  for (let i = 0; i < n; i++) {
    const j = lockOf(i), inLock = i - Math.ceil((j * n) / locks), perLock = Math.ceil(((j + 1) * n) / locks) - Math.ceil((j * n) / locks)
    const x0 = ox + CW * (lockX[j] + (inLock - (perLock - 1) / 2) * 0.072 + (r() - 0.5) * 0.035)
    // (each strand its own light: some catch the sun, some hang back in the shade of the others)
    const lit = r() * 1.6 - 0.55
    const ys = oy + 3 + r() * Math.min(CH * 0.16, 22)
    const xs = ox + CW * 0.5 + (x0 - ox - CW * 0.5) * 0.25
    const ye = oy + CH * (i === long ? 0.97 : 0.42 + 0.53 * Math.pow(r(), 0.65))
    const arc = Math.min(CH * 0.08, 12)
    const amp = 0.5 + r() * 1.1, wave = 26 + r() * 30, ph = r() * 6.3, drift = (r() - 0.5) * 0.03
    const xAt = (y: number) => {
      const u = (y - ys) / arc
      if (u < 1) { const e = 1 - (1 - u) * (1 - u); return xs + (x0 - xs) * e }
      return x0 + amp * Math.sin((y - ys) / wave * 6.28 + ph) * Math.min(1, (y - ys - arc) / 18) + drift * (y - ys - arc)
    }
    stems.moveTo(xs, ys)
    for (let y = ys + 2; y <= ye; y += 2) stems.lineTo(xAt(y), y)
    let side = r() < 0.5 ? 1 : -1
    for (let y = ys + 1.5; y < ye; y += 2.1 + r() * 0.8) {
      const x = xAt(y)
      const tip = clamp01((ye - y) / Math.max(10, CH * 0.14))
      const ll = (3.9 + 2.2 * r()) * (0.3 + 0.7 * tip)
      // (near the twig they point out along the arch; below, they hang)
      const out = clamp01(1 - (y - ys) / (arc * 1.5))
      // (hanging close along the strand, not splayed both ways: splayed, a curtain of them read as braid)
      const a = Math.PI / 2 - side * (0.07 + 0.22 * r() + 0.35 * out)
      const w = ll * (0.18 + 0.06 * r()) * (0.65 + 0.35 * tip)
      // (lighter near the top, where the dome is in the sun; deeper down the curtain, under it)
      const top = 1 - (y - oy) / CH
      const c = Math.max(0, Math.min(3, Math.floor(r() * 2.2 + top * 1.5 + lit - 0.2)))
      leaf(paths[c], x + side * 0.35, y, ll, w, a)
      side = -side
    }
    leaf(paths[1], xAt(ye), ye, 2.4 + r() * 1.4, 0.45, Math.PI / 2 + (r() - 0.5) * 0.3)
  }
  g.lineCap = 'round'; g.lineJoin = 'round'
  g.strokeStyle = rgba(mixRgb(colourOf(tone, k, 0), [40, 26, 30], 0.35), 0.45); g.lineWidth = 0.5
  g.stroke(stems)
  for (let c = 0; c < 4; c++) { g.fillStyle = rgba(colourOf(tone, k, c)); g.fill(paths[c]) }
}
/** A narrow pointed leaf from its stalk (x, y) along angle a, into path p. */
function leaf(p: Path2D, x: number, y: number, len: number, wid: number, a: number) {
  const c = Math.cos(a), s = Math.sin(a)
  const P = (u: number, w: number) => [x + u * c - w * s, y + u * s + w * c] as const
  const [x1, y1] = P(len, 0), [ua, va] = P(len * 0.42, -wid), [ub, vb] = P(len * 0.42, wid)
  p.moveTo(x, y); p.quadraticCurveTo(ua, va, x1, y1); p.quadraticCurveTo(ub, vb, x, y); p.closePath()
}

const atlases = new Map<string, HTMLCanvasElement>()
/** The strand atlas of a tone at the current detail: columns are LENGTHS x VARIANTS, rows are shades. */
function atlasOf(tone: number, K: number) {
  const key = `willow|${tone}|${K}`
  let c = atlases.get(key)
  if (c) return { c, key }
  c = document.createElement('canvas')
  c.width = Math.ceil(CW * LENGTHS.length * VARIANTS * K); c.height = Math.ceil(CH_MAX * SHADES * K)
  const g = c.getContext('2d')!
  g.scale(K, K)
  for (let s = 0; s < SHADES; s++) for (let li = 0; li < LENGTHS.length; li++) for (let v = 0; v < VARIANTS; v++) {
    const ox = (li * VARIANTS + v) * CW, oy = s * CH_MAX, CH = CW * LENGTHS[li]
    g.save(); g.beginPath(); g.rect(ox, oy, CW, CH); g.clip()
    paintBundle(g, ox, oy, CH, tone, s, v, li)
    g.restore()
  }
  atlases.set(key, c)
  return { c, key }
}

const NO_TINT: SP.Tint = { dim: 0, snow: 0 }
/** The details an atlas is painted at. */
const KS = [1, 1.5, 2]
const queued = new Set<string>()
/** Make an atlas when the page is next idle (one at a time: each is a tenth of a second or so on a slow machine). */
function later(tone: number, K: number) {
  const key = `${tone}|${K}`
  if (queued.has(key) || atlases.has(`willow|${tone}|${K}`) || typeof window === 'undefined') return
  queued.add(key)
  chain.push(() => { atlasOf(tone, K); queued.delete(key) })
  if (chain.length === 1) setTimeout(next, 400)
}
const chain: (() => void)[] = []
function next() {
  const run = chain[0]
  if (!run) return
  const go = () => { run(); chain.shift(); if (chain.length) setTimeout(next, 250) }
  // (when the page is idle, or within a second and a half if it never is: the climb animates all the time)
  if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 1500 })
  else go()
}
/** The detail to stamp a tone at, wanting K: K if its atlas is made, else the nearest that is (and
 *  K is made when the page is idle), so a pull-back never stops to paint one; K now if there is none. */
function readyK(tone: number, K: number) {
  if (atlases.has(`willow|${tone}|${K}`)) return K
  let best = 0
  for (const k of KS) if (atlases.has(`willow|${tone}|${k}`) && (!best || Math.abs(k - K) < Math.abs(best - K))) best = k
  // (none yet: the plainest now, the one it wants when idle)
  if (!best) { if (K > 1) later(tone, K); return 1 }
  later(tone, K)
  return best
}
/** Small copies of single cells, for what is stamped live every frame. */
const cells = new Map<string, HTMLCanvasElement>()
function cellOf(sp: CanvasImageSource, key: string, sx: number, sy: number, w: number, h: number) {
  let c = cells.get(key)
  if (c) return c
  if (cells.size >= 48) { for (const o of cells.values()) o.width = o.height = 0; cells.clear() }
  c = document.createElement('canvas')
  c.width = Math.ceil(w); c.height = Math.ceil(h)
  c.getContext('2d')!.drawImage(sp, sx, sy, w, h, 0, 0, w, h)
  cells.set(key, c)
  return c
}

/** What the painter needs of a tree, worked out once: per leaf of m.order, how far its strands
 *  hang on the finished tree (tree units) and which layer of the crown it is in. */
interface Curtain { deep: number; hang: Float32Array; layer: Uint8Array; lit: Uint8Array; part: Float32Array; rMed: number; lo: number; hi: number; x0: number; x1: number; pal: number }
const curtains = new WeakMap<TreeModel, Curtain>()
function curtainOf(m: TreeModel): Curtain {
  let c = curtains.get(m)
  if (c) return c
  const n = m.order.length, hang = new Float32Array(n), layer = new Uint8Array(n), lit = new Uint8Array(n), part = new Float32Array(n)
  // Each willow its own (model.ts seed): its gold (lemon, gold, amber, or still green-tipped), how
  // far down its curtains fall, and how many curtains it hangs in, parted by darker gaps.
  const R = rng(Math.floor((m.style.seed ?? 0.5) * 1e9) + 7)
  const pal = Math.floor(R() * 4), lenK = 0.7 + 0.32 * R(), nC = 2.6 + R() * 2.6, ph = R(), pk = 0.6 + 0.4 * R()
  // (a busy year's crown is dense: more of it a step back, in the shade, so it has depth and isn't a wall)
  const dens = Math.max(1, n / 420)
  const rs = m.leaves.map((l) => l.r).sort((a, b) => a - b)
  const rMed = rs.length ? rs[rs.length >> 1] : 0.03
  const tr = m.branches[0], tx = tr.xs[0]
  // (the trunk's half-width near the ground, roughly, and how far either side of it the front curtain parts)
  const parts = Math.max(0.07, m.style.trunkR * 2.6)
  let lo = Infinity, hi = -Infinity, x0 = Infinity, x1 = -Infinity
  for (const l of m.leaves) { lo = Math.min(lo, l.by); hi = Math.max(hi, l.by); x0 = Math.min(x0, l.bx - l.r); x1 = Math.max(x1, l.bx + l.r) }
  for (let i = 0; i < n; i++) {
    const l = m.order[i]
    // (half the bundles hang in front of the wood: a willow's limbs are inside its curtains; and
    // some of those a step behind the rest, so the front curtain has depth to it, not one sheet)
    let ly = l.d < -0.3 ? 0 : l.d < -0.02 || hash(l.h1 * 71.7 + l.h2 * 3.3) < 0.28 ? 1 : 2
    // (the partings between its curtains, from the top down: the front strands there a step back, a few gone)
    const u = (l.bx - x0) / Math.max(0.05, x1 - x0)
    const pv = pk * smooth((Math.cos(6.2832 * (u * nC + ph)) - 0.25) / 0.6) * (0.5 + 0.5 * smooth((l.by - lo) / Math.max(0.05, hi - lo) * 1.6))
    part[i] = pv
    if (ly === 2 && (hash(l.h2 * 41.3 + l.v * 0.7) < pv * 0.9 || hash(l.h1 * 19.9 + 0.3) < (1 - 1 / dens) * 0.55)) ly = 1
    // (that step back is in its light only: every strand on our side of the wood hangs in front of
    // the limbs, so a limb is inside its curtain, seen only through the gaps, never a dark bar across it)
    lit[i] = ly
    if (ly === 1 && l.d >= -0.02) ly = 2
    layer[i] = ly
    // the hem: near the ground all round, a little uneven
    let hem = 0.03 + 0.05 * hash(l.h1 * 13.1 + l.h2 * 7.7)
    // (in front of the trunk the curtain parts: it ends higher there, and thinner)
    if (ly === 2) hem += 0.2 * smooth(1 - Math.abs(l.bx - tx) / parts) * (0.6 + 0.4 * hash(l.h2 * 31.3))
    const f = 0.55 + 0.45 * Math.pow(hash(l.h1 * 57.3 + l.v), 0.6)
    // (a short curtain is short round its sides: in front of the trunk it still hangs over the fork)
    const lk = lenK + (1 - lenK) * smooth(1 - Math.abs(l.bx - tx) / (parts * 3))
    let h = Math.max(l.r * 1.2, (l.by - hem) * f * lk)
    // (a busy year's crown more so: it parts into curtains with the deep of it between, not one wall)
    if (ly > 0 && hash(l.h1 * 7.3 + l.h2 * 29.1) < pv * (0.6 + 0.35 * (1 - 1 / dens))) h = 0
    hang[i] = h
  }
  c = { deep: 1 + 0.5 * (1 - 1 / dens), hang, layer, lit, part, rMed, lo, hi, x0, x1, pal }
  curtains.set(m, c)
  // (the colours it will have pulled back, at the end of its year, are made ready while the page is idle)
  const turn = turnOf(m, m.end)
  const tones = new Set<number>()
  for (const l of m.leaves) {
    const tf = turnFam(m, turn, l.by, l.h1, l.h2), tone = toneOf(tf >= 0 ? tf : m.style.greens[Math.floor(l.h1 * m.style.greens.length)], tf >= 0)
    tones.add(tone)
    if (tf >= 0) { tones.add(paletteTone(pal, tone, l.h2, (l.by - lo) / Math.max(0.05, hi - lo))); if (tone === LEMON) tones.add(LIME_YELLOW) }
  }
  for (const K of [1, 1.5]) for (const tone of tones) later(tone, K)
  return c
}

const reaches = new WeakMap<TreeModel, Float32Array>()
/**
 * How far along each branch a willow's wood is drawn pulled back (its last point; -1: not at all).
 * Its limbs arch out to the edge of the dome, and their ends and the shoots and twigs out there stood
 * out past the curtains, or above them where no strand hangs in front: so the wood stops inside
 * them, the strands hang on from where the year's leaves are. Never short of what sits on it.
 */
export function willowReach(m: TreeModel) {
  let r = reaches.get(m)
  if (r) return r
  const bs = m.branches
  r = new Float32Array(bs.length)
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i], last = b.xs.length - 1
    r[i] = b.kind === 0 || b.kind === 4 ? last : last * (b.kind === 1 ? 0.7 : 0.78)
    // (a shoot or twig from past where the wood it grows from stops isn't drawn)
    if (b.kind >= 2 && b.parent > 0 && b.at > r[b.parent] + 0.5) r[i] = -1
  }
  const hold = (b0: number | undefined, i0: number | undefined) => {
    let b = b0 ?? -1, i = (i0 ?? 0) + 1
    while (b > 0) { r![b] = Math.max(r![b], Math.min(bs[b].xs.length - 1, i)); i = bs[b].at + 1; b = bs[b].parent }
  }
  for (const c of m.critters) hold(c.ab, c.ai)
  for (const c of m.birds) hold(c.ab, c.ai)
  if (m.fruit) hold(m.fruit.ab, m.fruit.ai)
  reaches.set(m, r)
  return r
}

let pullFrom = -1
/**
 * How far pulled back a willow is drawn (draw.ts farA), given how far its camera is (`far`). Pulling
 * back to the whole tree (`whole`: the finale's crown), its far curtain comes in on the clock from the
 * moment the pull begins, while the camera is still close: waiting for the zoom left a bare frame of
 * limbs with a few strands on them, then a curtain snapping on.
 */
export function willowFar(far: number, whole: boolean, time: number) {
  if (!whole) { pullFrom = -1; return far }
  if (pullFrom < 0 || time < pullFrom) pullFrom = time
  return Math.max(far, 0.28 * smooth((time - pullFrom) / 0.9))
}

/** Stamp the strand bundles of one layer of the crown (as draw.ts drawLeaves; see there). */
export function drawWillow(g0: CanvasRenderingContext2D, m: TreeModel, t: number, st: number, leafK: number, X: (x: number, y: number) => number, Y: (y: number) => number, tint: SP.Tint, sunR: number, time: number, quality: number, layer: 0 | 1 | 2, from: number, to: number, box: Box, popDur: number, flutterK: number) {
  const style = m.style
  const cur = curtainOf(m)
  const turn = turnOf(m, st), fall = fallOf(m, st)
  const cx = (cur.x0 + cur.x1) / 2, half = Math.max(0.1, (cur.x1 - cur.x0) / 2)
  // (the atlas is painted at about the size its bundles are stamped, so the strands stay sharp)
  // (never finer than 2: close up, as the pull-back begins, the strands are fading in and shrinking fast;
  // and moving, the nearest atlas already made: a still, the card, has its own)
  const want = (BUNDLE * leafK) / CW
  const Kw = want <= 1.05 || (flutterK && want <= 1.2) ? 1 : want <= 1.55 || flutterK ? 1.5 : 2
  const sprites: (SP.Sprite | undefined)[] = [], Ks: number[] = []
  const live = from > -Infinity
  const lam = new Float32Array(m.limbs.length)
  for (let i = 0; i < lam.length; i++) lam[i] = m.lam(i, t)
  const S = X(1, 0) - X(0, 0)
  // The whole layer is painted aside first, so the crown's light can be laid over its strands alone.
  let g = g0
  let aside: number[] | null = null
  if (from === -Infinity && asideCv) {
    const tf = g0.getTransform(), k = Math.hypot(tf.a, tf.b) || 1
    const pad = 40 + BUNDLE * leafK + FLARE * cur.hi * S
    const x0 = Math.max(box.x0, X(cur.x0, cur.hi) - pad), x1 = Math.min(box.x1, X(cur.x1, cur.hi) + pad)
    const y0 = Math.max(box.y0, Y(cur.hi) - BUNDLE * leafK - 20), y1 = Math.min(box.y1, Y(0) + 4)
    if (x1 > x0 && y1 > y0) {
      const cw = Math.ceil((x1 - x0) * k), ch = Math.ceil((y1 - y0) * k)
      if (asideCv.width < cw || asideCv.height < ch) { asideCv.width = Math.max(asideCv.width, cw + 32); asideCv.height = Math.max(asideCv.height, ch + 32) }
      g = asideCv.getContext('2d')!
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'
      g.clearRect(0, 0, cw + 2, ch + 2)
      g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
      aside = [x0, y0, cw, ch, k]
    }
  }
  for (let i = 0; i < m.order.length; i++) {
    const l = m.order[i]
    if (l.t > to || l.t <= from) continue
    if (cur.layer[i] !== layer) continue
    if (layer === 0 && quality < 1 && l.h1 > 0.65 + 0.35 * quality) continue
    if (fallen(shedOf(fall, t, l), l.h1 * 31 + l.h2 * 17, 0.93)) continue
    if (fall > 0 && fallen(fall, l.h2 * 91.7 + l.h1 * 3.1, 0.45)) continue
    const age = t - l.t
    const pop = Math.min(1, age / popDur)
    const k = pop < 1 ? 1 + 2.7 * Math.pow(pop - 1, 3) + 1.7 * Math.pow(pop - 1, 2) : 1
    const w = BUNDLE * leafK * (0.8 + 0.4 * Math.sqrt(Math.min(1.6, l.r / cur.rMed)) * (0.85 + 0.3 * hash(l.h1 * 3.7 + l.v))) * 0.85 * Math.max(0, k)
    if (w < 1.2) continue
    const q = l.limb >= 0 ? lam[l.limb] : 1
    const hang = cur.hang[i] * q * S * Math.min(1, Math.max(0, k))
    if (hang < 2 || !cur.hang[i]) continue
    const flutter = flutterK * Math.sin(time * 2.3 + l.h1 * 40) * l.y
    // (its top is over the wood it hangs from: the arches of a willow are inside its foliage)
    const px = X(l.x + flutter, l.y), py = Y(l.y) - w * 0.42
    if (box.mark) {
      const o = box.open ?? 0
      if ((px - w / 2 < box.x0 && !(o & 1)) || (py < box.y0 && !(o & 2)) || (px + w / 2 > box.x1 && !(o & 4))) box.over = true
    }
    // (it sways out a little as it falls, more the further out it hangs: the fountain's flare)
    const sh = FLARE * Math.max(-1, Math.min(1, (l.x - cx) / half))
    if (px + w / 2 + Math.max(0, sh) * hang < box.x0 || px - w / 2 + Math.min(0, sh) * hang > box.x1 || py + hang < box.y0 || py > box.y1) continue
    // its colour: the season's (as drawLeaves famOf)
    let fam = style.greens[Math.floor(l.h1 * style.greens.length)]
    if (age < 9) fam = age < 4 ? FAM.lime : (l.h1 < 0.5 ? FAM.lime : fam)
    const tf = turnFam(m, turn, l.by, l.h1, l.h2)
    let tone = toneOf(tf >= 0 ? tf : fam, tf >= 0)
    // (and a few of the lowest, the last to turn, still a little lime)
    if (tone === LEMON && l.by < cur.lo + (cur.hi - cur.lo) * 0.35 && l.h1 < 0.3) tone = LIME_YELLOW
    // (its own gold: lemon, deep amber, or still green-tipped low down)
    if (tf >= 0) tone = paletteTone(cur.pal, tone, l.h2, (l.by - cur.lo) / Math.max(0.05, cur.hi - cur.lo))
    // its light: its own (model.ts), deeper behind the trunk, lit in front
    // (its own light, model.ts: the sun's side of its week's growth and of the crown; and the dome's:
    // the top of it in the sun, what hangs from low down in the shade under it; deeper behind the trunk)
    const shade = l.sl + (l.sr - l.sl) * sunR
    const high = (l.by - cur.lo) / Math.max(0.05, cur.hi - cur.lo)
    // (and the curtain hangs in folds: lit locks and shaded hollows between them, down its length)
    const fold = Math.sin((l.bx - cx) * 34 + 1.7) * 0.5 + Math.sin((l.bx - cx) * 13 + 0.4) * 0.35
    const lt = cur.lit[i]
    const rf = [-0.6, 0.45, 1.9][lt] + 1.7 * shade + 1.5 * (high - 0.5) + (l.h2 - 0.5) * 0.7 + fold * (lt ? 0.9 : 0.4) - (lt < 2 ? 1.6 * cur.part[i] * cur.deep : 0)
    const row = Math.max(0, Math.min(SHADES - 1, Math.round(rf)))
    // the length of atlas cell nearest its own shape
    const ratio = hang / w
    const li = ratio < 3.3 ? 0 : ratio < 6.1 ? 1 : 2
    let sp = sprites[tone]
    // (painted aside, the dusk is laid over the whole layer at once, below: no tinted copy of a whole atlas)
    if (!sp) { const K = Ks[tone] = flutterK ? readyK(tone, Kw) : Kw, a = atlasOf(tone, K); sp = sprites[tone] = SP.tinted(a.c, a.key, aside ? NO_TINT : tint) }
    const K = Ks[tone], C = CW * K
    let src: CanvasImageSource = sp, sx = (li * VARIANTS + l.v) * C, sy = row * CH_MAX * K
    // (drawn live, every frame, it comes from a small copy of its own cell: a whole atlas sent to the
    // screen's canvas for a few strands each frame is what made the far willow slow)
    if (live) { src = cellOf(sp, `${tone}|${K}|${li}|${l.v}|${row}|${tint.dim.toFixed(2)}|${tint.snow.toFixed(1)}`, sx, sy, C, CW * LENGTHS[li] * K); sx = sy = 0 }
    if (sh) {
      g.save(); g.transform(1, 0, sh, 1, -sh * py, 0)
      g.drawImage(src, sx, sy, C, CW * LENGTHS[li] * K, px - w / 2, py, w, hang)
      g.restore()
    } else g.drawImage(src, sx, sy, C, CW * LENGTHS[li] * K, px - w / 2, py, w, hang)
  }
  if (aside) {
    const [x0, y0, cw, ch, k] = aside
    // (no window parted in the front curtain round what lives there: the deeper strands showing
    // through read as a dark smudge round each; it sits on a stretch of its limb instead, drawWillowPerches)
    glaze(g, X(cur.x0, 0), X(cur.x1, 0), Y(cur.hi), Y(0), sunR, tint.dim, cur.pal, turn)
    // (the dusk and the snow's light, as sprites.ts tints them)
    const snow = Math.round(tint.snow / 0.1) * 0.1, dim = Math.round(tint.dim / 0.02) * 0.02
    if (snow >= 0.05 || dim >= 0.01) {
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'
      if (snow > 0) { g.fillStyle = `rgba(232,239,250,${0.4 * snow})`; g.fillRect(0, 0, cw, ch) }
      if (dim > 0) { g.fillStyle = `rgba(36,28,58,${dim})`; g.fillRect(0, 0, cw, ch) }
      g.restore()
    }
    g0.drawImage(asideCv!, 0, 0, cw, ch, x0, y0, cw / k, ch / k)
  }
}

/**
 * Pulled back, what perches in a willow (a bird, the owl, the nest) is on a limb inside its curtain:
 * so a short stretch of that limb shows in front of the strands right under it, coming out of them
 * and going back in, and it sits on wood, not on the face of the curtain (draw.ts, over the front
 * curtain, under what sits there). `girth(b, i)` is the wood's radius on screen at point i of branch
 * b; `cr` a leaf clump's radius on screen (what lives there is sized by it); `a` how far the willow
 * is pulled back. The birds' are painted under each as it is drawn (life.ts), with willowPerch.
 */
export function drawWillowPerches(g: CanvasRenderingContext2D, m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, lam: Float32Array, girth: (b: number, i: number) => number, cr: number, wood: [RGB, RGB, RGB], a: number) {
  if (a < 0.01) return
  for (const c of m.critters) {
    if ((c.kind !== 'owl' && c.kind !== 'nest' && c.kind !== 'squirrel') || c.limb < 0 || t < c.t) continue
    const al = seen(c)
    if (al * a < 0.01) continue
    // (the way its limb runs there on screen, and how thick it is)
    let ang = 0, r = 0
    if (c.ab !== undefined && c.ab > 0 && c.ai !== undefined) {
      const b = m.branches[c.ab], n = b.xs.length
      if (n >= 2) {
        const i = Math.max(0, Math.min(n - 2, Math.floor(c.ai)))
        const L = b.limb >= 0 ? m.limbs[b.limb] : null, lk = L ? lam[b.limb] : 1, ax = L ? L.ax : 0, ay = L ? L.ay : 0
        const x0 = ax + (b.xs[i] - ax) * lk, y0 = ay + (b.ys[i] - ay) * lk, x1 = ax + (b.xs[i + 1] - ax) * lk, y1 = ay + (b.ys[i + 1] - ay) * lk
        ang = Math.atan2(Y(y1) - Y(y0), X(x1, y1) - X(x0, y0))
        r = girth(c.ab, Math.min(n - 1, Math.round(c.ai)))
      }
    }
    const [x, y] = critterAt(m, c, t)
    willowPerch(g, X(x, y), Y(y), ang, r, cr, c.kind === 'owl' ? 1.2 : 1.1, X(0, 0.5), wood, a * al)
  }
}

/** One perch (drawWillowPerches): under feet at (fx, fy) on screen, on wood running at `ang` (radians)
 *  `r0` thick (px; 0 unknown), `sz` times as long as a bird's; `tx` the trunk's x. */
export function willowPerch(g: CanvasRenderingContext2D, fx: number, fy: number, ang: number, r0: number, cr: number, sz: number, tx: number, wood: [RGB, RGB, RGB], alpha: number) {
  if (alpha < 0.01) return
  const [shadow, body, light] = wood
  // (a willow's limbs arch: where one climbs steeply, what sits on it is on the crook of a side
  // branch, near level; a stretch of upright wood under it read as a stake)
  if (Math.cos(ang) < 0) ang += Math.PI
  ang = Math.atan2(Math.sin(ang), Math.cos(ang))
  const th = Math.max(-0.3, Math.min(0.3, ang * 0.45))
  const R = Math.max(cr * 0.06, Math.min(cr * 0.1, r0 || cr * 0.08)), half = cr * 1.2 * sz
  const ux = Math.cos(th), uy = Math.sin(th), nx = uy, ny = -ux
  // (its top is where the feet are: the wood is under them)
  const ox = fx - nx * R * 0.7, oy = fy - ny * R * 0.7
  const N = 12, cx: number[] = [], cy: number[] = [], cw: number[] = []
  // (a stretch of an arching limb, not a shelf: it comes out of the curtain on the trunk's side,
  // rising toward it, longer there, and bows down into the strands on the far side)
  const toT = tx > fx ? 1 : -1
  for (let k = 0; k <= N; k++) {
    const u = (k / N) * 2 - 1, w = u * toT
    const along = u * half * (w > 0 ? 1.45 : 0.85), rise = w > 0 ? w * w * R * 2.4 : -w * w * R * 2.2
    cx.push(ox + ux * along + nx * rise); cy.push(oy + uy * along + ny * rise)
    // (thicker toward the side it grows from: the trunk's)
    cw.push(R * (1 + 0.28 * w))
  }
  /** The band between offsets lo and hi (in widths, + up), as a path. */
  const band = (lo: number, hi: number) => {
    const p = new Path2D()
    for (let k = 0; k <= N; k++) { const x = cx[k] + nx * cw[k] * hi, y = cy[k] + ny * cw[k] * hi; if (k) p.lineTo(x, y); else p.moveTo(x, y) }
    for (let k = N; k >= 0; k--) p.lineTo(cx[k] + nx * cw[k] * lo, cy[k] + ny * cw[k] * lo)
    p.closePath()
    return p
  }
  // (it comes out of the strands and goes back into them: faded at both ends, never a cut stick)
  const fade = (c: RGB, k: number) => {
    const gr = g.createLinearGradient(cx[0], cy[0], cx[N], cy[N])
    gr.addColorStop(0, rgba(c, 0)); gr.addColorStop(0.3, rgba(c, k)); gr.addColorStop(0.7, rgba(c, k)); gr.addColorStop(1, rgba(c, 0))
    return gr
  }
  g.save()
  g.globalAlpha *= alpha
  g.fillStyle = fade(shadow, 0.85); g.fill(band(-1.15, 1))
  g.fillStyle = fade(body, 1); g.fill(band(-0.55, 0.85))
  g.fillStyle = fade(light, 0.7); g.fill(band(0.35, 0.8))
  g.restore()
}

/** Where a layer is painted before its light is laid over it. */
const asideCv: HTMLCanvasElement | null = typeof document === 'undefined' ? null : document.createElement('canvas')

/**
 * The crown's light, over what is painted (and only there): the sun's side of the dome and its top
 * warm and bright, the far side and the hollow under the dome deeper, toward amber (a violet glaze
 * over gold is mud). (x0, x1) the crown's sides, (yt, yb) its top and the ground, on screen.
 */
function glaze(g: CanvasRenderingContext2D, x0: number, x1: number, yt: number, yb: number, sunR: number, dim: number, pal = 1, turn = 1) {
  const W = x1 - x0, H = yb - yt, sx = x0 + W * (0.5 + 0.38 * (sunR * 2 - 1)), sy = yt + H * 0.18
  const R = Math.hypot(W, H) * 0.95, sun = 1 - Math.min(1, dim / 0.3) * 0.6
  g.save()
  g.setTransform(g.getTransform())
  g.globalCompositeOperation = 'source-atop'
  const gr = g.createRadialGradient(sx, sy, 0, sx, sy, R)
  gr.addColorStop(0, `rgba(255,248,206,${(0.3 * sun).toFixed(3)})`); gr.addColorStop(0.38, 'rgba(255,240,190,0)')
  gr.addColorStop(0.62, 'rgba(170,84,22,0.1)'); gr.addColorStop(1, 'rgba(120,48,36,0.36)')
  g.fillStyle = gr; g.fillRect(x0 - W, yt - H, W * 3, H * 3)
  // (and under the dome, toward the trunk's foot, the curtain is in its own shade)
  const vg = g.createLinearGradient(0, yt, 0, yb)
  vg.addColorStop(0, 'rgba(150,70,24,0)'); vg.addColorStop(0.55, 'rgba(150,70,24,0)'); vg.addColorStop(1, 'rgba(140,60,30,0.22)')
  g.fillStyle = vg; g.fillRect(x0 - W, yt - H, W * 3, H * 3)
  // (and its own gold: a pale lemon willow, a deep amber one, or one still green toward its hem)
  // (as far as it has turned: a summer willow is its green)
  const tk = smooth(turn * 1.4)
  if (tk < 0.02) pal = 1
  if (pal === 0) { g.fillStyle = `rgba(255,248,160,${(0.2 * tk).toFixed(3)})`; g.fillRect(x0 - W, yt - H, W * 3, H * 3) }
  else if (pal === 2) { g.fillStyle = `rgba(196,96,24,${(0.17 * tk).toFixed(3)})`; g.fillRect(x0 - W, yt - H, W * 3, H * 3) }
  else if (pal === 3) {
    const lg = g.createLinearGradient(0, yt, 0, yb)
    lg.addColorStop(0, 'rgba(150,190,60,0)'); lg.addColorStop(0.45, `rgba(150,190,60,${(0.04 * tk).toFixed(3)})`); lg.addColorStop(1, `rgba(130,180,50,${(0.34 * tk).toFixed(3)})`)
    g.fillStyle = lg; g.fillRect(x0 - W, yt - H, W * 3, H * 3)
  }
  g.restore()
}


/**
 * The close view's deep of the crown (draw.ts, instead of paint.ts drawDeep): the far side of a willow,
 * out of focus, is curtains too. Each deep clump (nk 2) is a bundle of strands hanging from it, in
 * the crown's shade but still the season's colour (amber and gold, not smoke). `R` is a twig's
 * radius on screen.
 */
export function drawWillowDeep(g: CanvasRenderingContext2D, m: TreeModel, t: number, st: number, R: number, X: (x: number, y: number) => number, Y: (y: number) => number, tint: SP.Tint, sunR: number, from: number, to: number, box: { x0: number; y0: number; x1: number; y1: number }) {
  const style = m.style
  const cur = curtainOf(m)
  const turn = turnOf(m, st), fall = fallOf(m, st)
  const deep: SP.Tint = { dim: Math.min(0.8, tint.dim + 0.06), snow: tint.snow }
  const S = X(1, 0) - X(0, 0)
  const sprites: (SP.Sprite | undefined)[] = []
  const C = CW * SP.detail()
  for (let i = 0; i < m.order.length; i++) {
    const l = m.order[i]
    if (l.nk !== 2 || l.t > to || l.t <= from) continue
    if (fallen(shedOf(fall, t, l), l.h1 * 31 + l.h2 * 17, 0.75)) continue
    // (most of them left out: the dusk shows between the curtains back there, it isn't a wall)
    if (hash(l.h1 * 13.1 + l.h2 * 7.7) < 0.58) continue
    const w = R * (0.8 + 0.5 * l.h2)
    // (as long as the curtain it is in, but never a whole screen of one streak)
    const hang = Math.max(w * 2.4, Math.min(w * 4.6, cur.hang[i] * S))
    const px = X(l.x, l.y), py = Y(l.y) - w * 0.3
    if (px + w / 2 < box.x0 || px - w / 2 > box.x1 || py + hang < box.y0 || py > box.y1) continue
    const fam = style.greens[Math.floor(l.h1 * style.greens.length)]
    const tf = turnFam(m, turn, l.by, l.h1, l.h2)
    const tone = toneOf(tf >= 0 ? tf : fam, tf >= 0)
    const shade = l.sl + (l.sr - l.sl) * sunR
    const row = Math.max(1, Math.min(3, Math.round(1 + shade * 2.2 + (l.h2 - 0.5) * 0.8)))
    const ratio = hang / w, li = ratio < 3.3 ? 0 : ratio < 6.1 ? 1 : 2
    let sp = sprites[tone]
    if (!sp) { const a = atlasOf(tone, SP.detail()); sp = sprites[tone] = SP.tinted(a.c, a.key, deep) }
    g.drawImage(sp, (li * VARIANTS + l.v) * C, row * CH_MAX * SP.detail(), C, CW * LENGTHS[li] * SP.detail(), px - w / 2, py, w, hang)
  }
}
