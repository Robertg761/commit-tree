// The body of the far crown. Pulled back, the crown is stamped as clumps of painted leaves
// (draw.ts drawLeaves), and on their own they read as many separate sprays with sky between them
// and a ragged outline. Here the crown is worked out as one volume, on a coarse grid in tree space:
//  - its shape: the clumps closed up, so the gaps between neighbours fill and the outline rounds
//    over its hollows, without reaching past the leaves anywhere (the wider gaps stay sky);
//  - its light: one lobed mass lit from the sun's side, deep in its heart and underside, warm on
//    the rim that faces the sun;
//  - its body: a soft underpainting of the crown's own colours in that light, deep inside, so no
//    sky shows between the leaves there;
//  - its fill: clumps of the colour and light there, lining what the closing added, so every edge
//    of the crown is leaves.
// It is cached per tree and only redone when the crown changes (leaves opening or falling, the
// season's colour, the light), so a repaint of the cached layer only stretches it into place.
import type { TreeModel } from './model'
import { FAM } from './model'

// The leaf families' colours (as sprites.ts FAMS, which this follows): hue, saturation, lightness.
const HSL: [number, number, number][] = []
HSL[FAM.lime] = [84, 60, 49]
HSL[FAM.green] = [102, 46, 37]
HSL[FAM.deep] = [124, 38, 28]
HSL[FAM.olive] = [70, 44, 39]
HSL[FAM.gold] = [43, 84, 52]
HSL[FAM.orange] = [26, 84, 50]
HSL[FAM.red] = [8, 70, 44]
HSL[FAM.crimson] = [350, 56, 36]
HSL[FAM.pine] = [152, 34, 23]
HSL[FAM.butter] = [49, 86, 58]
HSL[FAM.russet] = [18, 66, 42]
function hslRgb(h: number, s: number, l: number): [number, number, number] {
  s /= 100; l /= 100
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l)
  const f = (n: number) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))
  return [f(0), f(8), f(4)]
}
/** How warm (gold to red) a colour is, 0..1: those deepen toward amber in shade, greens don't. */
const amberOf = (r: number, g: number, b: number) => (r > g && r > 1 ? Math.max(0, Math.min(1, (r - b) / r * 1.2 - 0.1)) : 0)
/** A family's colour as its clumps read from a distance: their middle shade, the leaves and the shade between them. */
const FAM_RGB = HSL.map(([h, s, l]) => hslRgb(h, s * 0.95, l * 0.86))
const SHADE: [number, number, number] = [46, 28, 76], RIM: [number, number, number] = [255, 233, 178]

/** In clump radii: a clump's disc (well inside the reach of its leaves), how far the crown closes
 *  over the gaps between them, how far in from its edge the body starts, how closely the fill is
 *  laid at the edges and deep inside. And how much the bunches of clumps swell as lobes of their own. */
const DISC = 0.55, CLOSE = 0.55, INSET = 0.5, FILL = 0.7, DEEP = 0.75, LOBES = 0.45
/** How solid the body is (it is shade between the leaves, not a fill of paint). */
const BODY = 0.7
/** How strongly the crown's light glazes its leaves: the violet of the shade, the warmth of the sun. */
const GLAZE_SHADE = 0.5, GLAZE_RIM = 0.34

export interface CrownLook {
  /** Toward the sun on screen (y down), a unit vector. */ lx: number; ly: number
  /** How much sun there is (dusk, weather), 0..1. */ sun: number
  /** Dusk and snow, as the sprites are tinted (sprites.ts Tint). */ dim: number; snow: number
  /** How bare the crown is getting, 0..1: a thinning crown closes over less. */ bare: number
}
export interface Crown {
  key: string
  /** The grid: cell (i, j) is centred on tree (gx + (i + .5) cs, -(gy + (j + .5) cs)); rows run down the screen. */
  gw: number; gh: number; gx: number; gy: number; cs: number
  /** The crown's shape (0..1), how deep in it (0 its edge or out on its own .. 1 its heart) and its light (0 deep shade .. 1 full sun) per cell. */
  shape: Float32Array; depth: Float32Array; light: Float32Array
  /** The body, and the glaze of the crown's light over its leaves: gw x gh pixels each. */
  body: HTMLCanvasElement | null; glaze: HTMLCanvasElement | null
  /** The fill clumps: x, y (tree, y up), r (tree), family, shade row, variant; six numbers each. */
  fill: number[]
}
const crowns = new WeakMap<TreeModel, Crown>()
/** The crown last worked out for this tree, whatever it was for. */
export const lastCrown = (m: TreeModel) => crowns.get(m) ?? null

// the clumps being gathered (tree x, y down the screen, radius, family)
let n = 0
let CX = new Float32Array(512), CY = new Float32Array(512), CR = new Float32Array(512), CF = new Uint8Array(512)
function add(x: number, y: number, r: number, fam: number) {
  if (n >= CX.length) {
    const k = CX.length * 2
    const f = (a: Float32Array) => { const b = new Float32Array(k); b.set(a); return b }
    CX = f(CX); CY = f(CY); CR = f(CR)
    const c = new Uint8Array(k); c.set(CF); CF = c
  }
  CX[n] = x; CY[n] = -y; CR[n] = r; CF[n] = fam; n++
}

/**
 * The crown of tree m for `key` (anything that changes it: the leaves there, their colours, the
 * light), worked out again only when the key changes. `gather` calls back with every clump: its
 * place in the tree (x, y up), its radius in tree units and its colour family.
 */
export function crownOf(m: TreeModel, key: string, look: CrownLook, gather: (add: (x: number, y: number, r: number, fam: number) => void) => void): Crown | null {
  const had = crowns.get(m)
  if (had && had.key === key) return had
  n = 0
  gather(add)
  if (n < 3) { crowns.delete(m); return null }
  const c = build(key, look, had)
  crowns.set(m, c)
  return c
}

// scratch fields
let FS = new Float32Array(0), FD = new Float32Array(0), FL = new Float32Array(0), AA = new Float32Array(0), DD = new Float32Array(0), TMP = new Float32Array(0)
let RR = new Float32Array(0), GG = new Float32Array(0), BB = new Float32Array(0), HH = new Float32Array(0), DN = new Float32Array(0)
let gw = 0, gh = 0

/** Box blur of radius r cells, along x then y, twice (near enough a gaussian) or once, from src into dst (which may be src). */
function blur(src: Float32Array, dst: Float32Array, r: number, once = false) {
  r = Math.max(1, Math.round(r))
  if (TMP.length < src.length) TMP = new Float32Array(src.length)
  const pass = (a: Float32Array, b: Float32Array, along: boolean) => {
    const len = along ? gw : gh, lines = along ? gh : gw, step = along ? 1 : gw, jump = along ? gw : 1
    const inv = 1 / (2 * r + 1)
    for (let q = 0; q < lines; q++) {
      const o = q * jump
      let s = 0
      for (let i = 0; i <= r && i < len; i++) s += a[o + i * step]
      for (let i = 0; i < len; i++) {
        b[o + i * step] = s * inv
        const out = i - r, inn = i + r + 1
        if (out >= 0) s -= a[o + out * step]
        if (inn < len) s += a[o + inn * step]
      }
    }
  }
  pass(src, TMP, true); pass(TMP, dst, false)
  if (!once) { pass(dst, TMP, true); pass(TMP, dst, false) }
}
const sm = (a: number, b: number, x: number) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t) }
const hash2 = (i: number, j: number) => { const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x) }
const mix = (a: number, b: number, k: number) => a + (b - a) * k

function build(key: string, look: CrownLook, old?: Crown): Crown {
  // the crown's extent, and the size of a clump in it
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, rs = 0
  const used = new Set<number>()
  for (let i = 0; i < n; i++) {
    const r = CR[i]
    x0 = Math.min(x0, CX[i] - r); x1 = Math.max(x1, CX[i] + r); y0 = Math.min(y0, CY[i] - r); y1 = Math.max(y1, CY[i] + r)
    rs += r; used.add(CF[i])
  }
  const rm = rs / n
  // a clump is about eight cells across; never more than ~170 cells along the crown
  const cs = Math.max(rm / 4, Math.max(x1 - x0, y1 - y0) / 170)
  const pad = Math.ceil((rm * 3) / cs) + 2
  gw = Math.ceil((x1 - x0) / cs) + pad * 2; gh = Math.ceil((y1 - y0) / cs) + pad * 2
  const gx = x0 - pad * cs, gy = y0 - pad * cs
  const N = gw * gh
  if (FS.length < N) {
    FS = new Float32Array(N); FD = new Float32Array(N); FL = new Float32Array(N); AA = new Float32Array(N); DD = new Float32Array(N)
    RR = new Float32Array(N); GG = new Float32Array(N); BB = new Float32Array(N); HH = new Float32Array(N); DN = new Float32Array(N)
  }
  FS.fill(0, 0, N); FD.fill(0, 0, N); RR.fill(0, 0, N); GG.fill(0, 0, N); BB.fill(0, 0, N)
  // Every clump: a disc well inside the reach of its leaves (FD), centred a little above its foot
  // (its twigs fan up from below), and a soft round of its colour (FS and the colour sums).
  let mx = 0, my = 0
  const inv = 1 / cs
  for (let k = 0; k < n; k++) {
    const r = CR[k], cxk = CX[k], cyk = CY[k] - r * 0.15, disc = r * DISC, soft = r * 1.1
    mx += cxk; my += cyk
    const [cr, cg, cb] = FAM_RGB[CF[k]] ?? FAM_RGB[FAM.green]
    const i0 = Math.max(0, Math.floor((cxk - soft - gx) * inv)), i1 = Math.min(gw - 1, Math.ceil((cxk + soft - gx) * inv))
    const j0 = Math.max(0, Math.floor((cyk - soft - gy) * inv)), j1 = Math.min(gh - 1, Math.ceil((cyk + soft - gy) * inv))
    const ir2 = 1 / (soft * soft)
    for (let j = j0; j <= j1; j++) {
      const dy = gy + (j + 0.5) * cs - cyk, dy2 = dy * dy
      for (let i = i0; i <= i1; i++) {
        const dx = gx + (i + 0.5) * cs - cxk, d2 = dx * dx + dy2, s2 = d2 * ir2
        if (s2 >= 1) continue
        const w = (1 - s2) * (1 - s2), q = j * gw + i
        FS[q] += w; RR[q] += w * cr; GG[q] += w * cg; BB[q] += w * cb
        const a = (disc - Math.sqrt(d2)) * inv + 0.5
        if (a > FD[q]) FD[q] = a > 1 ? 1 : a
      }
    }
  }
  mx /= n; my /= n
  let sx = 0, sy = 0
  for (let k = 0; k < n; k++) { sx += Math.abs(CX[k] - mx); sy += Math.abs(CY[k] - my) }
  // (the mean distance from the middle is about half the crown's half-width)
  const ex = Math.max(rm, (sx / n) * 1.9), ey = Math.max(rm, (sy / n) * 1.9)

  // The shape: the discs closed (spread out, then pulled back in as far). A straight edge ends up
  // where it was; a gap narrower than the spread fills; a hollow in the outline rounds over.
  const close = (rm * CLOSE * (1 - 0.4 * look.bare)) / cs
  blur(FD, AA, close)
  for (let q = 0; q < N; q++) AA[q] = sm(0.06, 0.2, AA[q])
  blur(AA, AA, close)
  for (let q = 0; q < N; q++) AA[q] = sm(0.82, 0.92, AA[q])
  // the volume: how deep in the crown each cell is, and where the clumps are thickest
  const big = (rm * 1.6) / cs
  blur(AA, DD, big)
  blur(FS, FL, big)
  let fmax = 1e-6
  for (let q = 0; q < N; q++) if (FL[q] > fmax) fmax = FL[q]
  // (and its lobes: the clumps blurred over a clump or so, each bunch of them a swell of its own)
  blur(FS, FD, (rm * 0.8) / cs)
  let lmax = 1e-6
  for (let q = 0; q < N; q++) if (FD[q] > lmax) lmax = FD[q]
  for (let q = 0; q < N; q++) HH[q] = DD[q] * 0.8 + LOBES * Math.sqrt(FD[q] / lmax)
  // the colour, blended as wide, so neighbouring clumps run into each other (no confetti)
  blur(RR, RR, big * 1.4, true); blur(GG, GG, big * 1.4, true); blur(BB, BB, big * 1.4, true); blur(FS, DN, big * 1.4, true)

  const lz = 0.8, ll = Math.hypot(look.lx, look.ly, lz), Lx = look.lx / ll, Ly = look.ly / ll, Lz = lz / ll
  // (the lobes' surface rises over about a clump and a half from the crown's edge)
  const zs = (rm * 1.4) / cs
  const { sun, dim, snow } = look
  const light = new Float32Array(N)
  const img = new ImageData(gw, gh), gimg = new ImageData(gw, gh)
  const px = img.data, gp = gimg.data
  let any = false
  for (let j = 1; j < gh - 1; j++) {
    for (let i = 1; i < gw - 1; i++) {
      const q = j * gw + i, o = q * 4
      // the lobes' surface: a normal from the slope of the depth
      let nx = -(HH[q + 1] - HH[q - 1]) * zs, ny = -(HH[q + gw] - HH[q - gw]) * zs
      const nl = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= nl; ny *= nl
      const lam = nx * Lx + ny * Ly + nl * Lz
      // and of the crown as a whole: the side toward the sun
      const gl = Math.max(-1, Math.min(1, ((gx + (i + 0.5) * cs - mx) / ex) * look.lx * 0.5 + ((gy + (j + 0.5) * cs - my) / ey) * look.ly * 0.5))
      const depth = DD[q]
      const heart = sm(0.6, 0.98, depth)
      const v = Math.max(0, Math.min(1, 0.54 + 0.6 * (lam - Lz) * (0.4 + 0.6 * sun) + 0.22 * gl * sun - 0.12 * heart))
      light[q] = v
      // the glaze over the leaves: violet shade on the far side and deep in, the sun's warmth on the near
      // side, most on the rim that faces it
      if (v < 0.5) {
        // (the leaves' own colour deepened and cooled toward violet: a glaze of flat violet over gold is mud)
        const dn = DN[q], f = dn > 1e-3 ? Math.min(1, dn * 4) / dn : 0
        // (warm leaves deepen toward amber: gold darkened evenly is olive)
        const w = amberOf(RR[q], GG[q], BB[q])
        gp[o] = mix(SHADE[0], mix(RR[q] * f * 0.42 * (1 + 0.1 * w), SHADE[0], 0.42), Math.min(1, dn * 4)); gp[o + 1] = mix(SHADE[1], mix(GG[q] * f * 0.42 * (1 - 0.24 * w), SHADE[1], 0.42), Math.min(1, dn * 4)); gp[o + 2] = mix(SHADE[2], mix(BB[q] * f * 0.42, SHADE[2], 0.42), Math.min(1, dn * 4))
        gp[o + 3] = 255 * GLAZE_SHADE * Math.min(1, (0.5 - v) * 2.2) * (0.6 + 0.4 * sun)
      } else {
        const edge = 1 - sm(0.3, 0.8, depth)
        gp[o] = RIM[0]; gp[o + 1] = RIM[1]; gp[o + 2] = RIM[2]; gp[o + 3] = 255 * GLAZE_RIM * sm(0.6, 1, v) * sun * (0.25 + 0.75 * edge)
      }
      // the body is the crown's inside, from a little in from its edge: the leaves' own colour
      // there, deepened toward violet
      const a = sm(0.55 + INSET * 0.3, 0.8 + INSET * 0.3, depth) * AA[q] * BODY
      if (a <= 0.003) continue
      any = true
      const d = Math.max(1e-4, DN[q])
      const br = RR[q] / d, bg = GG[q] / d, bb = BB[q] / d
      const k = Math.max(0, Math.min(1, v * 1.6 - 0.2 + (hash2(i >> 1, j >> 1) - 0.5) * 0.16))
      const w = amberOf(br, bg, bb), wr = 1 + 0.1 * w * (1 - k), wg = 1 - 0.24 * w * (1 - k * 0.6)
      let r = mix(mix(br * 0.4 * wr, SHADE[0], 0.5), mix(br * 0.7 * wr, SHADE[0], 0.14), k)
      let g = mix(mix(bg * 0.4 * wg, SHADE[1], 0.5), mix(bg * 0.7 * wg, SHADE[1], 0.14), k)
      let b = mix(mix(bb * 0.4, SHADE[2], 0.5), mix(bb * 0.7, SHADE[2], 0.14), k)
      if (snow > 0) { r = mix(r, 232, 0.4 * snow); g = mix(g, 239, 0.4 * snow); b = mix(b, 250, 0.4 * snow) }
      if (dim > 0) { r = mix(r, 36, dim); g = mix(g, 28, dim); b = mix(b, 58, dim) }
      px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = a * 255
    }
  }
  const canvasOf = (c: HTMLCanvasElement | null | undefined, im: ImageData) => {
    if (typeof document === 'undefined') return null
    c = c ?? document.createElement('canvas')
    if (c.width !== gw || c.height !== gh) { c.width = gw; c.height = gh }
    c.getContext('2d')!.putImageData(im, 0, 0)
    return c
  }
  const body = any ? canvasOf(old?.body, img) : null
  const glaze = canvasOf(old?.glaze, gimg)
  // The fill, laid on a lattice and shaken a little so it doesn't read as one: deep in the crown,
  // its shaded leaves (so where the sky would show between the clumps there, it's the crown's own
  // depth, in leaves); and where the closing added crown that no clump covers, clumps of the
  // colour and light there.
  const fill: number[] = []
  const lay = (step: number, seed: number, put: (q: number, x: number, y: number, h1: number, h2: number) => void) => {
    const sp = Math.max(1, Math.round(step / cs))
    for (let j = 0; j < gh; j += sp) {
      for (let i = (j / sp) % 2 ? sp >> 1 : 0; i < gw; i += sp) {
        const h1 = hash2(i * 1.7 + seed, j * 2.3 + 1), h2 = hash2(j * 0.9 + 5, i * 1.3 + seed)
        const ii = Math.min(gw - 1, Math.max(0, Math.round(i + (h1 - 0.5) * sp * 0.7))), jj = Math.min(gh - 1, Math.max(0, Math.round(j + (h2 - 0.5) * sp * 0.7)))
        put(jj * gw + ii, gx + (ii + 0.5) * cs, -(gy + (jj + 0.5) * cs - rm * 0.15), h1, h2)
      }
    }
  }
  const famAt = (q: number) => { const d = Math.max(1e-4, DN[q]); return nearest(used, RR[q] / d, GG[q] / d, BB[q] / d) }
  lay(rm * DEEP, 11, (q, x, y, h1, h2) => {
    if (DD[q] < 0.6 || AA[q] < 0.9) return
    fill.push(x, y, rm * (0.8 + 0.25 * h1), famAt(q), light[q] < 0.45 ? 1 : 2, Math.floor(h2 * 4) & 3)
  })
  lay(rm * FILL, 3, (q, x, y, h1, h2) => {
    if (AA[q] < 0.5 || FS[q] > 0.55) return
    const v = light[q]
    fill.push(x, y, rm * (0.72 + 0.22 * h1), famAt(q), v < 0.3 ? 1 : v < 0.6 ? 2 : 3, Math.floor(h2 * 4) & 3)
  })
  return { key, gw, gh, gx, gy, cs, shape: AA.slice(0, N), depth: DD.slice(0, N), light, body, glaze, fill }
}

/** The family (of those in this crown) whose colour is nearest r, g, b. */
function nearest(used: Set<number>, r: number, g: number, b: number) {
  let best: number = FAM.green, bd = Infinity
  for (const f of used) {
    const c = FAM_RGB[f], d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2
    if (d < bd) { bd = d; best = f }
  }
  return best
}

/** How deep in the crown tree point (x, y) is, and the crown's light there (0, .5 off the crown). */
export function crownAt(c: Crown, x: number, y: number): [number, number] {
  const i = Math.floor((x - c.gx) / c.cs), j = Math.floor((-y - c.gy) / c.cs)
  if (i < 0 || j < 0 || i >= c.gw || j >= c.gh) return [0, 0.5]
  const q = j * c.gw + i
  return [c.depth[q], c.light[q]]
}

/** Where the crown's grid is on screen when the tree's (0, 0) is at (ox, oy), S pixels to a tree unit: x, y, w, h. */
export const crownBox = (c: Crown, ox: number, oy: number, S: number) => [ox + c.gx * S, oy + c.gy * S, c.gw * c.cs * S, c.gh * c.cs * S] as const
/** Paint the body into g (or, with `glaze`, lay the crown's light over what is painted there, and only there). */
export function drawBody(g: CanvasRenderingContext2D, c: Crown, ox: number, oy: number, S: number, glaze = false) {
  const im = glaze ? c.glaze : c.body
  if (!im) return
  const [x, y, w, h] = crownBox(c, ox, oy, S)
  g.save()
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'
  if (glaze) g.globalCompositeOperation = 'source-atop'
  g.drawImage(im, 0, 0, c.gw, c.gh, x, y, w, h)
  g.restore()
}
