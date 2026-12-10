// Painted bark. Wood thick enough to see is painted one branch at a time: round shading across it
// (lit toward the sun, the sky's cool light on the far edge of the shade), then the marks of bark
// along its grain: long plates of warmer and cooler tone, fine grain, furrows with a lit lip, and
// a warm rim where the sun catches the edge.
//
// The marks are made once per tree and stay where they are on the wood as it grows: each has a
// place along its branch (in points of the branch) and across it. Their size is in trunk radii, so
// wood far off or thin carries fewer and finer marks, and a mark too small to see is skipped.
import type { TreeModel } from './model'
import { mixc, rgb } from './scene'

type RGB = [number, number, number]
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const smooth = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)

/** Marks per square trunk radius of bark, and how many more than that are made (so young wood,
 *  where a trunk radius is small, still has enough). */
const FURROWS = 3.3, PLATES = 10, GRAIN = 9, OVER = 1.5
/** The size of a mark is measured in this much of the trunk's radius at its foot: the wood in view is mostly thinner than that. */
const UNIT = 0.5
const FS = 8, PS = 7, GS = 5

interface Marks {
  /** Bark per point of the branch on the finished tree, in square trunk radii. */
  per: number
  nf: number; np: number; ng: number
  /** furrows: place, rank, across, length, wander, phase, turns, width */
  f: Float32Array
  /** plates: place, rank, across, length, wander, width, tone */
  p: Float32Array
  /** grain: place, rank, across, length, tone */
  g: Float32Array
}
const made = new WeakMap<TreeModel, (Marks | undefined)[]>()

function marksOf(m: TreeModel, bi: number): Marks {
  let all = made.get(m)
  if (!all) made.set(m, (all = []))
  const have = all[bi]
  if (have) return have
  const b = m.branches[bi], n = b.xs.length, R = m.style.trunkR
  let L = 0
  for (let i = 1; i < n; i++) L += Math.hypot(b.xs[i] - b.xs[i - 1], b.ys[i] - b.ys[i - 1])
  let r: number
  if (b.kind === 0) r = R * 0.62
  else if (b.kind === 4) r = R * 0.3
  else {
    let fl = 0
    for (let i = b.u0; i < b.u1; i++) fl += m.units[i].commits
    r = Math.max(0.0016, (R / Math.sqrt(m.total)) * Math.sqrt(fl * b.share)) * 0.7
  }
  const A = (2 * L * r) / (R * R * UNIT * UNIT)
  const count = (d: number, salt: number) => Math.min(1600, Math.floor(d * OVER * A + hash(bi * 7.13 + salt)))
  const nf = count(FURROWS, 1), np = count(PLATES, 2), ng = count(GRAIN, 3)
  const f = new Float32Array(nf * FS), p = new Float32Array(np * PS), g = new Float32Array(ng * GS)
  let q = bi * 131.7 + 5
  const rnd = () => hash((q += 1.618))
  const rr = (a: number, c: number) => a + (c - a) * rnd()
  for (let i = 0; i < nf; i++) {
    const o = i * FS
    f[o] = rnd() * (n - 1); f[o + 1] = rnd(); f[o + 2] = rr(-0.96, 0.96); f[o + 3] = rr(1.1, 3.8)
    // (most furrows are fine, a few are deep and wide)
    f[o + 4] = rr(0.025, 0.09); f[o + 5] = rr(0, 6.3); f[o + 6] = rr(1.6, 4.6); f[o + 7] = 0.02 + 0.07 * rnd() ** 2
  }
  for (let i = 0; i < np; i++) {
    const o = i * PS
    p[o] = rnd() * (n - 1); p[o + 1] = rnd(); p[o + 2] = rr(-0.95, 0.95); p[o + 3] = rr(1.8, 6.4)
    p[o + 4] = rr(-0.06, 0.06); p[o + 5] = rr(0.04, 0.13); p[o + 6] = rnd() < 0.5 ? 1 : 0
  }
  for (let i = 0; i < ng; i++) {
    const o = i * GS
    g[o] = rnd() * (n - 1); g[o + 1] = rnd(); g[o + 2] = rr(-0.97, 0.97); g[o + 3] = rr(0.35, 1.25); g[o + 4] = rnd() < 0.5 ? 1 : 0
  }
  return (all[bi] = { per: A / (n - 1), nf, np, ng, f, p, g })
}

/** Today's paint for the wood. */
export interface BarkLook {
  shadow: RGB; body: RGB; light: RGB
  /** Toward the sun. */
  lx: number; ly: number
  /** 0 day .. 1 dusk: the rim and the lit lips fade with the light. */
  dim: number
  /** The trunk's radius at its foot, in pixels: the size of everything painted on the bark. */
  ref: number
  quality: number
  W: number; H: number
  /** What is drawn on the bark besides its grain: 'birch', short dark marks across it (furrows only near the foot). */
  marks?: 'birch' | 'cherry'
}

const LEVELS = 64, UM = [-1, -0.82, -0.5, -0.12, 0.3, 0.68, 1]
const RIM: RGB = [255, 220, 160], SKY: RGB = [92, 104, 150]
let stops: string[][] = [], flat = '', crack = '', lip = '', warm = '', cool = '', grainL = '', grainD = '', rim = '', knotD = '', knotM = '', knotM0 = '', knotH = ''
let key = ''
let K: BarkLook

/** Set today's paint: call once before painting branches. */
export function barkLook(k: BarkLook) {
  K = { ...k, ref: k.ref * UNIT }
  const nk = `${k.shadow.map(Math.round)}|${k.body.map(Math.round)}|${k.light.map(Math.round)}|${k.dim.toFixed(2)}`
  if (nk === key) return
  key = nk
  // the shade of bark is violet, never black
  const shadow = mixc(k.shadow, [36, 25, 40], 0.55), body = k.body, light = k.light
  const day = 1 - k.dim
  stops = []
  for (let l = 0; l <= LEVELS; l++) {
    const lat = (l / LEVELS) * 2 - 1, sg = lat < 0 ? -1 : 1
    stops.push(UM.map((um) => {
      const b = clamp01(um * lat * 1.15 + Math.sqrt(1 - um * um) * 0.66 - 0.1)
      let c = b < 0.5 ? mixc(shadow, body, b * 2) : mixc(body, light, (b - 0.5) * 2)
      // the sky's light, bounced onto the far edge of the shade
      c = mixc(c, SKY, clamp01((-um * sg - 0.72) / 0.28) * 0.4 * (1 - k.dim * 0.5))
      return rgb(c)
    }))
  }
  flat = rgb(mixc(shadow, body, 0.55))
  crack = rgb(mixc(shadow, [10, 6, 18], 0.55), 0.74)
  lip = rgb(mixc(light, RIM, 0.45), 0.55 * day)
  // (the long strokes are most of what bark is: ridges that catch the light, and the shade between them)
  warm = rgb(mixc(light, [240, 204, 160], 0.4), 0.3)
  cool = rgb(mixc(shadow, [58, 38, 60], 0.45), 0.34)
  grainL = rgb(light, 0.2); grainD = rgb(shadow, 0.22)
  rim = rgb(mixc(RIM, light, k.dim * 0.6), 0.55 * day)
  { const km = mixc(body, shadow, 0.6); knotD = rgb(mixc(shadow, [16, 10, 22], 0.4), 0.5); knotM = rgb(km, 0.6); knotM0 = rgb(km, 0); knotH = rgb(mixc(shadow, [10, 6, 16], 0.5), 0.85) }
}

// one branch's points on screen, with the normal at each and the light across it
let NX = new Float32Array(64), NY = new Float32Array(64), LAT = new Float32Array(64), SEG = new Float32Array(64)
let X: Float32Array, Y: Float32Array, R: Float32Array, O = 0, N = 0
let ox = 0, oy = 0
/** The point at place s along the branch (in its drawn points) and u across it (-1..1). */
function at(s: number, u: number) {
  const i = s <= 0 ? 0 : s >= N - 1 ? N - 2 : Math.floor(s), f = s - i, j = O + i
  const r = (R[j] + (R[j + 1] - R[j]) * f) * u
  ox = X[j] + (X[j + 1] - X[j]) * f + (NX[i] + (NX[i + 1] - NX[i]) * f) * r
  oy = Y[j] + (Y[j + 1] - Y[j]) * f + (NY[i] + (NY[i + 1] - NY[i]) * f) * r
}
// where a mark made at place s of the model's branch is among the drawn points: the branch is drawn
// with SUB points to each of the model's, as far as it has grown (GROWN, in the model's points)
let SUB = 1, GROWN = 0
function place(s: number) {
  const e = Math.floor(GROWN)
  if (s <= e) return s * SUB
  const fr = GROWN - e
  return s - e < fr ? (e + (s - e) / fr) * SUB : -1
}

/**
 * Paint one branch. Its points on screen are px/py/pr[off .. off + n) (pr the radius), `sub` of
 * them to each point of the model's branch, which has grown `grown` points long. `from` is the
 * first point that shows (the ones before it are inside the wood it grows from). With `fade`, its
 * first points fade in over that many of them: a limb painted over the trunk it grows out of.
 */
export function paintBark(g: CanvasRenderingContext2D, m: TreeModel, bi: number, px: Float32Array, py: Float32Array, pr: Float32Array, off: number, n: number, from: number, sub = 1, grown = n - 1, fade = 0) {
  if (n - from < 2) return
  X = px; Y = py; R = pr; O = off; N = n; SUB = sub; GROWN = grown
  if (NX.length < n) { NX = new Float32Array(n + 64); NY = new Float32Array(n + 64); LAT = new Float32Array(n + 64); SEG = new Float32Array(n + 64) }
  const { lx, ly, W, H, ref } = K
  const kind = m.branches[bi].kind
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, maxR = 0
  for (let i = 0; i < n; i++) {
    const a = off + Math.max(0, i - 1), b = off + Math.min(n - 1, i + 1)
    let tx = px[b] - px[a], ty = py[b] - py[a]
    const l = Math.hypot(tx, ty) || 1
    tx /= l; ty /= l
    NX[i] = -ty; NY[i] = tx; LAT[i] = -ty * lx + tx * ly
    SEG[i] = i < n - 1 ? Math.hypot(px[off + i + 1] - px[off + i], py[off + i + 1] - py[off + i]) || 1e-3 : SEG[i - 1]
    if (i < from) continue
    const x = px[off + i], y = py[off + i], r = pr[off + i]
    if (x - r < x0) x0 = x - r
    if (x + r > x1) x1 = x + r
    if (y - r < y0) y0 = y - r
    if (y + r > y1) y1 = y + r
    if (r > maxR) maxR = r
  }
  if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return

  // Round shading, a stretch at a time: each stretch is lit by how its own side faces the sun. A
  // stretch runs on while the wood keeps its direction and girth, so a curve is many short ones.
  let i = from
  while (i < n - 1) {
    let e = i + 1
    const d0x = (px[off + e] - px[off + i]) / SEG[i], d0y = (py[off + e] - py[off + i]) / SEG[i], rA = pr[off + i]
    const faded = fade > 0 && i < from + fade
    while (e < n - 1 && e - i < 6 && !faded) {
      const dx = (px[off + e + 1] - px[off + e]) / SEG[e], dy = (py[off + e + 1] - py[off + e]) / SEG[e]
      // (thick wood turns its face to the light a little at a time: a coarse step shows as a seam along its lit edge)
      if (dx * d0x + dy * d0y < (rA > 12 ? 0.9992 : 0.9925) || Math.abs(pr[off + e + 1] - rA) > rA * 0.14 + 0.6) break
      e++
    }
    const a = off + i, b = off + e
    let rm = 0, on = false
    for (let j = i; j <= e; j++) { const q = off + j; if (pr[q] > rm) rm = pr[q]; if (px[q] + pr[q] > 0 && px[q] - pr[q] < W && py[q] + pr[q] > 0 && py[q] - pr[q] < H) on = true }
    if (!on) { i = e; continue }
    const ax = px[a], ay = py[a], bx = px[b], by = py[b]
    const l = Math.hypot(bx - ax, by - ay) || 1e-3, dx = (bx - ax) / l, dy = (by - ay) / l
    if (rm < 2.6) g.fillStyle = flat
    else {
      const mx = (ax + bx) / 2, my = (ay + by) / 2
      const lat = -dy * lx + dx * ly
      const gr = g.createLinearGradient(mx + dy * rm, my - dx * rm, mx - dy * rm, my + dx * rm)
      const st = stops[Math.round((lat + 1) * 0.5 * LEVELS)]
      for (let j = 0; j < 7; j++) gr.addColorStop((UM[j] + 1) / 2, st[j])
      g.fillStyle = gr
    }
    if (faded) g.globalAlpha = Math.pow((i - from + 0.6) / (fade + 0.6), 1.4)
    // (a hair of overlap with the stretch before, so no seam shows)
    const ov = i > from ? 0.75 : 0
    g.beginPath()
    g.moveTo(ax - dx * ov + NX[i] * pr[a], ay - dy * ov + NY[i] * pr[a])
    for (let j = i + 1; j <= e; j++) g.lineTo(px[off + j] + NX[j] * pr[off + j], py[off + j] + NY[j] * pr[off + j])
    for (let j = e; j > i; j--) g.lineTo(px[off + j] - NX[j] * pr[off + j], py[off + j] - NY[j] * pr[off + j])
    g.lineTo(ax - dx * ov - NX[i] * pr[a], ay - dy * ov - NY[i] * pr[a])
    g.closePath(); g.fill()
    if (faded) g.globalAlpha = 1
    i = e
  }
  if (maxR < 3 || ref < 3) return

  const M = marksOf(m, bi)
  // (marks begin where the wood is fully there: past the fade of a limb's foot)
  const first = from + fade, last = n - 1.001, pad = ref * 5
  // how much of the marks made for this stretch of wood are wanted on it today
  // (limbs carry fewer than the trunk: smoother, younger bark)
  const dens = (0.4 + 0.6 * K.quality) * (kind === 0 || kind === 4 ? 1 : 0.62)
  const want = (i: number, r: number) => (dens * SEG[i] * sub * 2 * r) / (ref * ref) / (OVER * M.per)
  g.lineCap = 'round'; g.lineJoin = 'round'
  // a mark follows the wood round its bends: a point of it every drawn point or so
  // (counted in the model's points, not the drawn ones: a branch drawn smoother does not need marks of more pieces)
  const steps = (s0: number, s1: number, min: number) => Math.max(min, Math.min(10, Math.ceil(((s1 - s0) / SUB) * 1.5)))

  // plates: long soft streaks of warmer and cooler bark
  // (they and the grain are the first to go on a machine that is falling behind)
  // (a birch's white bark has no long streaks or grain: its marks are across it, below)
  const fine = K.quality >= 0.5 && K.marks !== 'birch' ? (K.marks === 'cherry' ? 1 : 2) : 0
  for (let tone = 0; tone < fine; tone++) {
    let any = false
    for (let k = 0; k < M.np; k++) {
      const o = k * PS
      if (M.p[o + 6] !== tone) continue
      const sc = place(M.p[o])
      if (sc < first || sc > last) continue
      const i = Math.floor(sc), r = pr[off + i]
      if (r < 3) continue
      const cx = px[off + i], cy = py[off + i]
      if (cx < -pad || cx > W + pad || cy < -pad || cy > H + pad) continue
      if (M.p[o + 1] > want(i, r)) continue
      const u0 = M.p[o + 2], hw = Math.min(r * 0.3, M.p[o + 5] * ref * (1 - Math.abs(u0) * 0.6))
      if (hw < 0.5) continue
      // (the warm streaks are bark in the sun: the shaded side has only the cool ones)
      if (tone === 1 && u0 * (LAT[i] >= 0 ? 1 : -1) < -0.4) continue
      const half = (M.p[o + 3] * ref * 0.5) / SEG[i]
      const s0 = Math.max(first, sc - half), s1 = Math.min(last, sc + half), wu = hw / r, wob = M.p[o + 4]
      if (!any) { g.beginPath(); any = true }
      const Q = steps(s0, s1, 6)
      for (let q = 0; q <= Q; q++) { const f = q / Q, e = Math.sin(Math.PI * f); at(s0 + (s1 - s0) * f, clampU(u0 + wob * Math.sin(f * 4.8) - wu * e)); if (q) g.lineTo(ox, oy); else g.moveTo(ox, oy) }
      for (let q = Q; q >= 0; q--) { const f = q / Q, e = Math.sin(Math.PI * f); at(s0 + (s1 - s0) * f, clampU(u0 + wob * Math.sin(f * 4.8) + wu * e)); g.lineTo(ox, oy) }
      // (no closePath: fill closes each piece, and closing hundreds of them one by one in one path cost milliseconds a frame)
    }
    if (any) { g.fillStyle = tone ? warm : cool; g.fill() }
  }

  // fine grain
  for (let tone = 0; tone < fine; tone++) {
    let any = false
    for (let k = 0; k < M.ng; k++) {
      const o = k * GS
      if (M.g[o + 4] !== tone) continue
      const sc = place(M.g[o])
      if (sc < first || sc > last) continue
      const i = Math.floor(sc), r = pr[off + i]
      if (r < 4) continue
      const cx = px[off + i], cy = py[off + i]
      if (cx < -pad || cx > W + pad || cy < -pad || cy > H + pad) continue
      if (M.g[o + 1] > want(i, r)) continue
      const half = (M.g[o + 3] * ref * 0.5) / SEG[i], u0 = M.g[o + 2]
      const s0 = Math.max(first, sc - half), s1 = Math.min(last, sc + half), Q = steps(s0, s1, 2)
      if (!any) { g.beginPath(); any = true }
      for (let q = 0; q <= Q; q++) { at(s0 + (s1 - s0) * (q / Q), u0); if (q) g.lineTo(ox, oy); else g.moveTo(ox, oy) }
    }
    if (any) { g.strokeStyle = tone ? grainL : grainD; g.lineWidth = Math.max(0.7, Math.min(1.5, ref * 0.022)); g.stroke() }
  }

  // furrows: deep cracks that open and close along the grain; the lip away from the sun catches it
  // (a birch has them only at its foot: above, its white bark is marked across the grain instead,
  // short dark dashes that wrap round the wood, longer and darker low down)
  // (a cherry's is smooth and banded the same way: fine pale-lipped lenticels across it, furrows only at the foot)
  const cherry = K.marks === 'cherry', birch = K.marks === 'birch' || cherry
  const foot = kind === 0 ? (n - 1) * 0.12 : kind === 4 ? Infinity : -1
  if (maxR >= (birch ? 2.4 : 5)) {
    let any = false, lips = 0, dash = false
    for (let k = 0; k < M.nf; k++) {
      const o = k * FS, sc = place(M.f[o])
      if (sc < first || sc > last) continue
      const i = Math.floor(sc), r = pr[off + i]
      if (r < (birch ? 2.4 : 5)) continue
      const cx = px[off + i], cy = py[off + i]
      if (cx < -pad || cx > W + pad || cy < -pad || cy > H + pad) continue
      const w = want(i, r), h = M.f[o + 1]
      if (birch && sc > foot) {
        // (fewer than a furrowed bark's cracks, bolder, and more of them low down: white bark with a few black marks, not hatching)
        const low = kind === 0 ? 1 - smooth(sc / Math.max(1, n - 1) / 0.6) : 0.2
        if (h > w * (cherry ? 1.6 : 0.55 + 0.5 * low)) continue
        const u0 = M.f[o + 2] * 0.8, big = M.f[o + 7] / 0.09
        let wl = (0.1 + 0.42 * (M.f[o + 6] - 1.6) / 3) * (1 + 0.5 * low), t = Math.max(0.7, Math.min(r * 0.12, ref * 0.07) * (0.5 + 1.1 * big) * (1 + 0.4 * low))
        if (cherry) { wl = 0.05 + 0.12 * (M.f[o + 6] - 1.6) / 3; t = Math.max(0.6, t * 0.42) }
        const ds = (t * 0.5) / SEG[i]
        if (!dash) { DASH.length = 0; dash = true }
        DASH.push(sc, clampU(u0 - wl), clampU(u0 + wl), ds)
        continue
      }
      if (h > w) continue
      const u0 = M.f[o + 2], squeeze = Math.sqrt(1 - u0 * u0 * 0.88)
      // (a furrow that has just come in is a hairline: it opens as the wood thickens)
      const wmax = Math.min(r * 0.13, M.f[o + 7] * ref * squeeze) * smooth((w - h) / (0.25 * w) + 0.25)
      if (wmax < 0.45) continue
      const half = (M.f[o + 3] * ref * 0.5) / SEG[i]
      const s0 = Math.max(first, sc - half), s1 = Math.min(last, sc + half)
      const amp = M.f[o + 4], ph = M.f[o + 5], fq = M.f[o + 6], wu = wmax / r
      const Q = steps(s0, s1, wmax > 1.6 ? 10 : 6)
      if (!any) { g.beginPath(); any = true }
      for (let q = 0; q <= Q; q++) { const f = q / Q; at(s0 + (s1 - s0) * f, clampU(u0 + amp * Math.sin(ph + f * fq) - wu * Math.pow(Math.sin(Math.PI * f), 0.7))); if (q) g.lineTo(ox, oy); else g.moveTo(ox, oy) }
      for (let q = Q; q >= 0; q--) { const f = q / Q; at(s0 + (s1 - s0) * f, clampU(u0 + amp * Math.sin(ph + f * fq) + wu * Math.pow(Math.sin(Math.PI * f), 0.7))); g.lineTo(ox, oy) }
      // (a lip catches the sun only on the side of the wood that faces it: none in the shade)
      if (wmax > 1.1 && lips < LIPS.length - 8 && u0 * (LAT[i] >= 0 ? 1 : -1) > -0.3) { LIPS[lips++] = s0; LIPS[lips++] = s1; LIPS[lips++] = u0; LIPS[lips++] = amp; LIPS[lips++] = ph; LIPS[lips++] = fq; LIPS[lips++] = wu; LIPS[lips++] = LAT[i] }
    }
    if (any) { g.fillStyle = crack; g.fill() }
    if (dash && DASH.length) {
      g.beginPath()
      for (let j = 0; j < DASH.length; j += 4) {
        const sc = DASH[j], ua = DASH[j + 1], ub = DASH[j + 2], ds = DASH[j + 3], Q = 8
        for (let q = 0; q <= Q; q++) { const f = q / Q; at(sc - ds * Math.sin(Math.PI * f) * (0.6 + 0.4 * hash(sc * 3.1 + q)), ua + (ub - ua) * f); if (q) g.lineTo(ox, oy); else g.moveTo(ox, oy) }
        for (let q = Q; q >= 0; q--) { const f = q / Q; at(sc + ds * Math.sin(Math.PI * f), ua + (ub - ua) * f); g.lineTo(ox, oy) }
        g.closePath()
      }
      g.fillStyle = crack; g.fill()
    }
    if (lips && K.dim < 0.95) {
      g.beginPath()
      for (let j = 0; j < lips; j += 8) {
        const s0 = LIPS[j], s1 = LIPS[j + 1], u0 = LIPS[j + 2], amp = LIPS[j + 3], ph = LIPS[j + 4], fq = LIPS[j + 5], wu = LIPS[j + 6], side = LIPS[j + 7] > 0 ? -1 : 1
        const Q = steps(s0, s1, 8)
        for (let q = 1; q < Q; q++) { const f = q / Q; at(s0 + (s1 - s0) * f, clampU(u0 + amp * Math.sin(ph + f * fq) + side * wu * 1.15 * Math.pow(Math.sin(Math.PI * f), 0.7))); if (q > 1) g.lineTo(ox, oy); else g.moveTo(ox, oy) }
      }
      g.strokeStyle = lip; g.lineWidth = Math.max(0.9, Math.min(2.2, ref * 0.044)); g.stroke()
    }
  }

  // the trunk's knots: where a branch was once, the bark has closed round it in rings
  if (kind === 0 && K.quality >= 0.5) {
    const nk = m.branches[bi].xs.length
    for (let k = 0; k < KNOTS; k++) {
      const h = bi * 3.7 + k * 9.31
      const sc = place(2 + ((k + 0.2 + 0.6 * hash(h)) / KNOTS) * (nk - 6))
      if (sc < first || sc > last - 2) continue
      const i = Math.floor(sc), r = pr[off + i]
      // (only on the grown trunk: the young leader above the limbs is smooth)
      if (r < 16 || r < ref * 1.5) continue
      const u = (hash(h + 1) - 0.5) * 1.1
      at(sc, u)
      const cx = ox, cy = oy
      if (cx < -pad || cx > W + pad || cy < -pad || cy > H + pad) continue
      // squeezed toward the trunk's edge, the way a round thing on a column looks
      // (long along the grain: an almond-shaped scar the bark has grown round, not a target)
      const rw = r * (0.12 + 0.05 * hash(h + 2)) * Math.sqrt(1 - u * u * 0.8), tall = 2.1 + 0.7 * hash(h + 3)
      const ang = Math.atan2(NY[i], NX[i])
      g.save(); g.translate(cx, cy); g.rotate(ang); g.scale(1, tall)
      // an old scar: a soft patch a little darker than the bark, a small dark heart, and broken rings
      // where the bark closed round it. It belongs to the bark: no hard disc.
      const gr = g.createRadialGradient(0, 0, rw * 0.08, 0, 0, rw * 1.35)
      gr.addColorStop(0, knotH); gr.addColorStop(0.24, knotM); gr.addColorStop(1, knotM0)
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rw * 1.35, 0, Math.PI * 2); g.fill()
      g.strokeStyle = knotD; g.lineWidth = Math.max(0.8, rw * 0.07)
      // (one lip of closed bark on either side of it, along the grain: no rings)
      for (let q = 0; q < 2; q++) {
        const side = q ? 1 : -1, a0 = side > 0 ? -0.9 : Math.PI - 0.9
        g.beginPath(); g.arc(0, 0, rw * (0.62 + 0.12 * hash(h + 8 + q)), a0, a0 + 1.8 * (0.7 + 0.3 * hash(h + 11 + q))); g.stroke()
      }
      // the lit lip of the outer ring, away from the sun
      if (K.dim < 0.95) { g.strokeStyle = lip; g.lineWidth = Math.max(0.8, rw * 0.07); g.beginPath(); g.arc(0, 0, rw * 1.2, LAT[i] > 0 ? 0.5 : Math.PI + 0.5, (LAT[i] > 0 ? 0.5 : Math.PI + 0.5) + 1.7); g.stroke() }
      g.restore()
    }
  }

  // the sunlit edge
  if (K.dim < 0.95) {
    let any = false
    for (let side = -1; side <= 1; side += 2) {
      let on = false
      for (let i = first; i < n - 2; i++) {
        const j = off + i
        if (LAT[i] * side > 0.2 && pr[j] > 2.2) {
          const x = px[j] + NX[i] * pr[j] * side * 0.97, y = py[j] + NY[i] * pr[j] * side * 0.97
          if (!any) { g.beginPath(); any = true }
          if (on) g.lineTo(x, y); else g.moveTo(x, y)
          on = true
        } else on = false
      }
    }
    if (any) { g.strokeStyle = rim; g.lineWidth = Math.max(1, Math.min(3.2, maxR * 0.03 + 0.8)); g.stroke() }
  }
}
const clampU = (u: number) => u < -0.985 ? -0.985 : u > 0.985 ? 0.985 : u
const LIPS = new Float32Array(8 * 160)
/** A birch's dashes this branch: place, from, to (across), half-width along. */
const DASH: number[] = []
/** Knots on a trunk from foot to top. */
const KNOTS = 4
