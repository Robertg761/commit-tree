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
const FURROWS = 3.3, PLATES = 9, GRAIN = 9, OVER = 1.5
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
    f[o + 4] = rr(0.025, 0.09); f[o + 5] = rr(0, 6.3); f[o + 6] = rr(1.6, 4.6); f[o + 7] = 0.015 + 0.055 * rnd() ** 2
  }
  for (let i = 0; i < np; i++) {
    const o = i * PS
    p[o] = rnd() * (n - 1); p[o + 1] = rnd(); p[o + 2] = rr(-0.95, 0.95); p[o + 3] = rr(1.4, 4.8)
    p[o + 4] = rr(-0.07, 0.07); p[o + 5] = rr(0.04, 0.15); p[o + 6] = rnd() < 0.55 ? 1 : 0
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
}

const LEVELS = 64, UM = [-1, -0.82, -0.5, -0.12, 0.3, 0.68, 1]
const RIM: RGB = [255, 220, 160], SKY: RGB = [92, 104, 150]
let stops: string[][] = [], flat = '', crack = '', lip = '', warm = '', cool = '', grainL = '', grainD = '', rim = ''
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
  warm = rgb(mixc(light, [236, 196, 150], 0.35), 0.2)
  cool = rgb(mixc(shadow, [74, 50, 76], 0.4), 0.2)
  grainL = rgb(light, 0.13); grainD = rgb(shadow, 0.14)
  rim = rgb(mixc(RIM, light, k.dim * 0.6), 0.55 * day)
}

// one branch's points on screen, with the normal at each and the light across it
let NX = new Float32Array(64), NY = new Float32Array(64), LAT = new Float32Array(64), SEG = new Float32Array(64)
let X: Float32Array, Y: Float32Array, R: Float32Array, O = 0, N = 0
let ox = 0, oy = 0
/** The point at place s along the branch (in points of it) and u across it (-1..1). */
function at(s: number, u: number) {
  const i = s <= 0 ? 0 : s >= N - 1 ? N - 2 : Math.floor(s), f = s - i, j = O + i
  const r = (R[j] + (R[j + 1] - R[j]) * f) * u
  ox = X[j] + (X[j + 1] - X[j]) * f + (NX[i] + (NX[i + 1] - NX[i]) * f) * r
  oy = Y[j] + (Y[j + 1] - Y[j]) * f + (NY[i] + (NY[i + 1] - NY[i]) * f) * r
}

/**
 * Paint one branch. Its points on screen are px/py/pr[off .. off + n) (pr the radius); `from` is
 * the first point that shows (the ones before it are inside the wood it grows from).
 */
export function paintBark(g: CanvasRenderingContext2D, m: TreeModel, bi: number, px: Float32Array, py: Float32Array, pr: Float32Array, off: number, n: number, from: number) {
  if (n - from < 2) return
  X = px; Y = py; R = pr; O = off; N = n
  if (NX.length < n) { NX = new Float32Array(n + 16); NY = new Float32Array(n + 16); LAT = new Float32Array(n + 16); SEG = new Float32Array(n + 16) }
  const { lx, ly, W, H, ref } = K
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

  // round shading, a piece at a time: each is lit by how its own side faces the sun
  for (let i = from; i < n - 1; i++) {
    const a = off + i, b = a + 1
    const r0 = pr[a], r1 = pr[b]
    const ax = px[a], ay = py[a], bx = px[b], by = py[b], rm = Math.max(r0, r1)
    if (Math.max(ax, bx) + rm < 0 || Math.min(ax, bx) - rm > W || Math.max(ay, by) + rm < 0 || Math.min(ay, by) - rm > H) continue
    const l = SEG[i], dx = (bx - ax) / l, dy = (by - ay) / l
    // (a hair of overlap with the piece before, so no seam shows)
    const e = i > from ? 0.7 : 0
    const sx = ax - dx * e, sy = ay - dy * e
    if (rm < 3) g.fillStyle = flat
    else {
      const mx = (ax + bx) / 2, my = (ay + by) / 2, w = (r0 + r1) / 2
      const lat = -dy * lx + dx * ly
      const gr = g.createLinearGradient(mx + dy * w, my - dx * w, mx - dy * w, my + dx * w)
      const st = stops[Math.round((lat + 1) * 0.5 * LEVELS)]
      for (let j = 0; j < 7; j++) gr.addColorStop((UM[j] + 1) / 2, st[j])
      g.fillStyle = gr
    }
    g.beginPath()
    g.moveTo(sx + NX[i] * r0, sy + NY[i] * r0); g.lineTo(bx + NX[i + 1] * r1, by + NY[i + 1] * r1)
    g.lineTo(bx - NX[i + 1] * r1, by - NY[i + 1] * r1); g.lineTo(sx - NX[i] * r0, sy - NY[i] * r0)
    g.closePath(); g.fill()
  }
  if (maxR < 3 || ref < 3) return

  const M = marksOf(m, bi)
  const last = n - 1.001, pad = ref * 5
  // how much of the marks made for this stretch of wood are wanted on it today
  const dens = 0.4 + 0.6 * K.quality
  const want = (i: number, r: number) => (dens * SEG[i] * 2 * r) / (ref * ref) / (OVER * M.per)
  g.lineCap = 'round'; g.lineJoin = 'round'

  // plates: long soft streaks of warmer and cooler bark
  // (they and the grain are the first to go on a machine that is falling behind)
  const fine = K.quality >= 0.5 ? 2 : 0
  for (let tone = 0; tone < fine; tone++) {
    let any = false
    for (let k = 0; k < M.np; k++) {
      const o = k * PS
      if (M.p[o + 6] !== tone) continue
      const sc = M.p[o]
      if (sc < from || sc > last) continue
      const i = Math.floor(sc), r = pr[off + i]
      if (r < 3) continue
      const cx = px[off + i], cy = py[off + i]
      if (cx < -pad || cx > W + pad || cy < -pad || cy > H + pad) continue
      if (M.p[o + 1] > want(i, r)) continue
      const u0 = M.p[o + 2], hw = Math.min(r * 0.3, M.p[o + 5] * ref * (1 - Math.abs(u0) * 0.6))
      if (hw < 0.5) continue
      const half = (M.p[o + 3] * ref * 0.5) / SEG[i]
      const s0 = Math.max(from, sc - half), s1 = Math.min(last, sc + half), wu = hw / r, wob = M.p[o + 4]
      if (!any) { g.beginPath(); any = true }
      const Q = 6
      for (let q = 0; q <= Q; q++) { const f = q / Q, e = Math.sin(Math.PI * f); at(s0 + (s1 - s0) * f, clampU(u0 + wob * Math.sin(q * 0.8) - wu * e)); if (q) g.lineTo(ox, oy); else g.moveTo(ox, oy) }
      for (let q = Q; q >= 0; q--) { const f = q / Q, e = Math.sin(Math.PI * f); at(s0 + (s1 - s0) * f, clampU(u0 + wob * Math.sin(q * 0.8) + wu * e)); g.lineTo(ox, oy) }
      g.closePath()
    }
    if (any) { g.fillStyle = tone ? warm : cool; g.fill() }
  }

  // fine grain
  for (let tone = 0; tone < fine; tone++) {
    let any = false
    for (let k = 0; k < M.ng; k++) {
      const o = k * GS
      if (M.g[o + 4] !== tone) continue
      const sc = M.g[o]
      if (sc < from || sc > last) continue
      const i = Math.floor(sc), r = pr[off + i]
      if (r < 4) continue
      const cx = px[off + i], cy = py[off + i]
      if (cx < -pad || cx > W + pad || cy < -pad || cy > H + pad) continue
      if (M.g[o + 1] > want(i, r)) continue
      const half = (M.g[o + 3] * ref * 0.5) / SEG[i], u0 = M.g[o + 2]
      if (!any) { g.beginPath(); any = true }
      at(Math.max(from, sc - half), u0); g.moveTo(ox, oy)
      at(Math.min(last, sc + half), u0); g.lineTo(ox, oy)
    }
    if (any) { g.strokeStyle = tone ? grainL : grainD; g.lineWidth = Math.max(0.7, Math.min(1.5, ref * 0.011)); g.stroke() }
  }

  // furrows: deep cracks that open and close along the grain; the lip away from the sun catches it
  if (maxR >= 5) {
    let any = false, lips = 0
    for (let k = 0; k < M.nf; k++) {
      const o = k * FS, sc = M.f[o]
      if (sc < from || sc > last) continue
      const i = Math.floor(sc), r = pr[off + i]
      if (r < 5) continue
      const cx = px[off + i], cy = py[off + i]
      if (cx < -pad || cx > W + pad || cy < -pad || cy > H + pad) continue
      const w = want(i, r), h = M.f[o + 1]
      if (h > w) continue
      const u0 = M.f[o + 2], squeeze = Math.sqrt(1 - u0 * u0 * 0.88)
      // (a furrow that has just come in is a hairline: it opens as the wood thickens)
      const wmax = Math.min(r * 0.16, M.f[o + 7] * ref * squeeze) * smooth((w - h) / (0.25 * w) + 0.25)
      if (wmax < 0.45) continue
      const half = (M.f[o + 3] * ref * 0.5) / SEG[i]
      const s0 = Math.max(from, sc - half), s1 = Math.min(last, sc + half)
      const amp = M.f[o + 4], ph = M.f[o + 5], fq = M.f[o + 6], wu = wmax / r
      const Q = wmax > 1.6 ? 10 : 6
      if (!any) { g.beginPath(); any = true }
      for (let q = 0; q <= Q; q++) { const f = q / Q; at(s0 + (s1 - s0) * f, clampU(u0 + amp * Math.sin(ph + f * fq) - wu * Math.pow(Math.sin(Math.PI * f), 0.7))); if (q) g.lineTo(ox, oy); else g.moveTo(ox, oy) }
      for (let q = Q; q >= 0; q--) { const f = q / Q; at(s0 + (s1 - s0) * f, clampU(u0 + amp * Math.sin(ph + f * fq) + wu * Math.pow(Math.sin(Math.PI * f), 0.7))); g.lineTo(ox, oy) }
      g.closePath()
      if (wmax > 1.1 && lips < LIPS.length - 8) { LIPS[lips++] = s0; LIPS[lips++] = s1; LIPS[lips++] = u0; LIPS[lips++] = amp; LIPS[lips++] = ph; LIPS[lips++] = fq; LIPS[lips++] = wu; LIPS[lips++] = LAT[i] }
    }
    if (any) { g.fillStyle = crack; g.fill() }
    if (lips && K.dim < 0.95) {
      g.beginPath()
      for (let j = 0; j < lips; j += 8) {
        const s0 = LIPS[j], s1 = LIPS[j + 1], u0 = LIPS[j + 2], amp = LIPS[j + 3], ph = LIPS[j + 4], fq = LIPS[j + 5], wu = LIPS[j + 6], side = LIPS[j + 7] > 0 ? -1 : 1
        const Q = 8
        for (let q = 1; q < Q; q++) { const f = q / Q; at(s0 + (s1 - s0) * f, clampU(u0 + amp * Math.sin(ph + f * fq) + side * wu * 1.15 * Math.pow(Math.sin(Math.PI * f), 0.7))); if (q > 1) g.lineTo(ox, oy); else g.moveTo(ox, oy) }
      }
      g.strokeStyle = lip; g.lineWidth = Math.max(0.9, Math.min(2.2, ref * 0.022)); g.stroke()
    }
  }

  // the sunlit edge
  if (K.dim < 0.95) {
    let any = false
    for (let side = -1; side <= 1; side += 2) {
      let on = false
      for (let i = from; i < n; i++) {
        const j = off + i
        if (LAT[i] * side > 0.2 && pr[j] > 2.2) {
          const x = px[j] + NX[i] * pr[j] * side * 0.97, y = py[j] + NY[i] * pr[j] * side * 0.97
          if (!any) { g.beginPath(); any = true }
          if (on) g.lineTo(x, y); else g.moveTo(x, y)
          on = true
        } else on = false
      }
    }
    if (any) { g.strokeStyle = rim; g.lineWidth = Math.max(1, Math.min(4, maxR * 0.035 + 0.8)); g.stroke() }
  }
}
const clampU = (u: number) => u < -0.985 ? -0.985 : u > 0.985 ? 0.985 : u
const LIPS = new Float32Array(8 * 160)
