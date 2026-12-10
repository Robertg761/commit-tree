// Pre-painted pieces of the tree: clumps of leaves in each colour and shade, blossoms, snow caps.
// Each set is painted once into a small atlas; a tinted copy (dusk, snow) is made with one
// drawImage and one fill, so the tree itself is just a few thousand drawImage stamps per frame.
import { FAM } from './model'
import { paintBough, paintBoughSnow } from './conifer'

/** Sprite cell size in pixels, and the radius a clump is painted to inside it, at detail 1. */
export const CELL = 84, CLUMP_R = 38
export const SHADES = 5, VARIANTS = 4
export type Form = 'broad' | 'needle' | 'weep'
/** The leaf of a broad crown's far clumps, by kind of tree (model.ts LOOKS): a cherry's oval drooping leaves, a birch's small ones, a honey locust's fine leaflets. */
export type LeafShape = 'broad' | 'oval' | 'small' | 'fine'

// Detail: every atlas is painted at K pixels per logical pixel (the paint code keeps its own
// coordinates under g.scale(K)). The close camera stamps a clump 100 or more device pixels wide,
// where the small cells would blur; the far views (the finale, the card) use detail 1.
let K = 1
export const detail = () => K
export function setDetail(k: number) { K = k }
/** The size of one cell in an atlas painted at the current detail, in atlas pixels. */
export const cell = () => CELL * K

// hue, saturation, lightness of each leaf family (indexed by FAM)
const FAMS: [number, number, number][] = []
FAMS[FAM.lime] = [84, 60, 49]
FAMS[FAM.green] = [102, 46, 37]
FAMS[FAM.deep] = [124, 38, 28]
FAMS[FAM.olive] = [70, 44, 39]
FAMS[FAM.gold] = [43, 84, 52]
FAMS[FAM.orange] = [26, 84, 50]
FAMS[FAM.red] = [8, 70, 44]
FAMS[FAM.crimson] = [350, 56, 36]
FAMS[FAM.pine] = [152, 34, 23]
FAMS[FAM.butter] = [49, 86, 58]
FAMS[FAM.russet] = [18, 66, 42]
export const FAMILY_COUNT = FAMS.length
/** A leaf family's colour, as CSS (a leaf shaken loose is the colour of the crown it came from). */
export const famCss = (f: number) => { const c = FAMS[f] ?? FAMS[1]; return `hsl(${c[0]}, ${c[1]}%, ${c[2]}%)` }

/** Small seeded random, so every sprite of a variant has the same arrangement whatever its colour. */
function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822507); s = Math.imul(s ^ (s >>> 13), 3266489909); s ^= s >>> 16; return (s >>> 0) / 4294967296 }
}
/** Move hue a toward hue b by f, the short way round. */
function hueToward(a: number, b: number, f: number) {
  const d = ((b - a + 540) % 360) - 180
  return (a + d * f + 360) % 360
}
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h.toFixed(1)},${Math.max(0, Math.min(100, s)).toFixed(1)}%,${Math.max(0, Math.min(100, l)).toFixed(1)}%,${a})`

// An atlas canvas is emptied once its bitmap is ready (the bitmap is what gets stamped), which
// halves what the sprites hold. Its size is kept here.
const dims = new WeakMap<HTMLCanvasElement, [number, number]>()
const sizeOf = (c: HTMLCanvasElement): [number, number] => dims.get(c) ?? [c.width, c.height]
function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  dims.set(c, [w, h])
  return c
}
/** A canvas for an atlas of cols x rows cells at the current detail, ready to paint in detail-1 coordinates. */
function atlasCanvas(cellSize: number, cols: number, rows: number) {
  const c = canvas(cellSize * K * cols, cellSize * K * rows)
  const g = c.getContext('2d')!
  g.scale(K, K)
  return [c, g] as const
}

/** One leaf: a pointed oval along angle a. */
function leaf(g: CanvasRenderingContext2D, x: number, y: number, len: number, wid: number, a: number) {
  const c = Math.cos(a), s = Math.sin(a)
  const p = (u: number, w: number) => [x + u * c - w * s, y + u * s + w * c] as const
  const [x0, y0] = p(0, 0), [x1, y1] = p(len, 0), [ua, va] = p(len * 0.45, -wid), [ub, vb] = p(len * 0.45, wid)
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(ua, va, x1, y1); g.quadraticCurveTo(ub, vb, x0, y0); g.fill()
}

// Colour as RGB, for mixing toward the scene's shade and light (the crown is lit from the upper right).
type RGB = [number, number, number]
function hslRgb(h: number, s: number, l: number): RGB {
  s = Math.max(0, Math.min(100, s)) / 100; l = Math.max(0, Math.min(100, l)) / 100
  const a = s * Math.min(l, 1 - l), hh = ((h % 360) + 360) % 360
  const f = (n: number) => { const k = (n + hh / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }
  return [f(0), f(8), f(4)]
}
const mixRgb = (c: RGB, d: RGB, f: number): RGB => [c[0] + (d[0] - c[0]) * f, c[1] + (d[1] - c[1]) * f, c[2] + (d[2] - c[2]) * f]
const rgba = (c: RGB, a = 1) => `rgba(${Math.round(Math.max(0, Math.min(255, c[0])))},${Math.round(Math.max(0, Math.min(255, c[1])))},${Math.round(Math.max(0, Math.min(255, c[2])))},${a})`
const VIOLET: RGB = [46, 28, 76], WARM: RGB = [255, 233, 178]
/** Toward the sun, in canvas coordinates (y down): the upper right. */
const SUN_X = 0.5, SUN_Y = -0.866

/** Turn angle a toward angle b by f, the short way round (radians). */
function turnToward(a: number, b: number, f: number) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a))
  return a + d * f
}
/** Straight down, in canvas coordinates: where a hanging leaf points. */
const DOWN = Math.PI / 2

// The warm families: a yellow darkened is olive, and greyed toward the violet shade it is khaki. In
// shade they deepen toward amber and keep their colour; only the deepest rows take the violet.
const WARM_FAM: boolean[] = []
WARM_FAM[FAM.gold] = WARM_FAM[FAM.butter] = WARM_FAM[FAM.orange] = WARM_FAM[FAM.russet] = true
/** A family's colour in one shade row of a clump (k 0 the deepest, 1 the sunniest): its hue,
 *  saturation, a multiplier on its lightness, and how much of the violet shade its shadows take. */
function toneOf(fam: number, k: number) {
  const [H, S] = FAMS[fam]
  const lMul = 0.62 + 0.54 * k
  if (WARM_FAM[fam]) {
    // (in the sun a soft butter, a little off the lemon: butter's lit row is about #f2d36b)
    return { hue: hueToward(H, 18, 0.62 * Math.pow(1 - k, 1.5) + 0.06 * k), sat: S * (1.02 - 0.14 * k), lMul: lMul + 0.08 * k * k, vio: Math.max(0, 1 - k * 2.4), warm: 1 }
  }
  // (the shaded side recedes: a little lighter and greyer than a solid clump's, so a spray at the
  // crown's dark edge reads as distance, not as a flat dark cut-out against the sky)
  const hue = k < 0.5 ? hueToward(H, 232, 0.12 * (1 - k * 2)) : hueToward(H, 52, 0.14 * (k * 2 - 1))
  return { hue, sat: S * (0.7 + 0.38 * k), lMul, vio: 1, warm: 0 }
}

/** The outline of each kind of leaf: [u, w] of a curve's two control points, out along its sun's
 *  side and back along the other (as fractions of its length and its width). */
const PROFILE: Record<LeafShape, number[]> = {
  // lanceolate (an oak's sprigs, as they were)
  broad: [0.2, 1.08, 0.66, 0.9, 0.7, 0.8, 0.24, 1.02],
  // a cherry's: an ellipse drawn to a point
  oval: [0.1, 1.3, 0.62, 1.18, 0.64, 1.1, 0.1, 1.24],
  // a birch's: widest near the stalk, a short point
  small: [0.06, 1.4, 0.54, 1.24, 0.56, 1.16, 0.06, 1.34],
  // (a honey locust's leaflets are a few pixels: paintFineClump draws them as plain ovals)
  fine: [0.05, 1.12, 0.84, 1.14, 0.84, 1.06, 0.05, 1.08],
}
const SHAPE_SEED: Record<LeafShape, number> = { broad: 0, oval: 17, small: 39, fine: 61 }
/** A single leaf's size up close, as [length, its spread, width over length, its spread]. */
const LEAF_SIZE: Record<LeafShape, number[]> = { broad: [0.9, 0.1, 0.185, 0.05], oval: [0.8, 0.1, 0.27, 0.04], small: [0.6, 0.08, 0.36, 0.05], fine: [0.5, 0.08, 0.24, 0.04] }

/**
 * A broad-leaved clump as the close view draws one (paint.ts): short sprigs of single leaves set
 * alternately along each and one at its tip, over a few leaves deeper in, in shade. So pulled
 * back, the crown is made of the same leaves as up close. Stamped hundreds of times, unturned, from
 * four variants, so nothing in it may read as a shape of its own: no body of shade under it (a dark
 * blob repeated is a lattice of dark diamonds), no fan of stems from one point (a row of chevrons).
 * The sprigs point every way, each leaf its own angle, size and colour; the stems are thin and
 * mostly hidden; the depth is darker leaves behind, leaning violet, and the sun's side is warm.
 * Each kind of tree has its own leaf (LeafShape): the plain lanceolate one; a cherry's broad ovals,
 * hanging from arched sprigs and a little glossy; a birch's many small ones on fine hanging twigs,
 * each turned its own way, with the sky between. Some leaves are seen edge on, some show their
 * paler undersides. (A honey locust's fine leaflets are paintFineClump.)
 */
function paintSprayClump(g: CanvasRenderingContext2D, cx: number, cy: number, fam: number, shade: number, variant: number, shape: LeafShape) {
  const [, , L] = FAMS[fam]
  const r = rng(2203 + variant * 6151 + SHAPE_SEED[shape])
  const k = shade / (SHADES - 1)
  const { hue, sat, lMul, vio, warm } = toneOf(fam, k)
  const R = CLUMP_R, REACH = R * 1.02
  const prof = PROFILE[shape]
  g.save()
  // (kept to its own cell: a leaf tip in the next cell would be stamped as a stray speck)
  g.beginPath(); g.rect(cx - CELL / 2, cy - CELL / 2, CELL, CELL); g.clip()
  interface It { x: number; y: number; a: number; len: number; wid: number; bend: number; j: number; j2: number; back: boolean; edge: boolean; under: boolean }
  const items: It[] = []
  /** A leaf from (x, y) along a, shortened to stay inside the clump's reach (dropped if that leaves too little). */
  const add = (x: number, y: number, a: number, len: number, wid: number, back: boolean, edge = false, under = false) => {
    const dx = x - cx, dy = y - cy, ux = Math.cos(a), uy = Math.sin(a), reach = back ? R * 0.74 : REACH
    const b = dx * ux + dy * uy, c = dx * dx + dy * dy - reach * reach
    const room = b * b - c > 0 ? -b + Math.sqrt(b * b - c) : 0
    const l = Math.min(len, room * 0.96)
    if (l < len * 0.55) return
    items.push({ x, y, a, len: l, wid: wid * (0.85 + 0.15 * l / len), bend: l * (r() - 0.5) * 0.22, j: r(), j2: r(), back, edge, under })
  }
  const sprigs: number[][] = []
  /** The sprigs, each from its own point near the middle, out its own way (round the top and sides,
   *  the clump turned a little one way or the other): ns of them, tl long from (in) toward the middle,
   *  bent by sag, or arched toward the ground by up to droop. Returns a point u along each. */
  const sprigsOf = (ns: number, tl0: number, tl1: number, droop: number, inR: number, spread0: number) => {
    const lean = (r() - 0.5) * 0.9, spread = spread0 + r() * 0.7
    const order = Array.from({ length: ns }, (_, i) => i)
    for (let i = ns - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
    const out: ((u: number) => readonly [number, number, number])[] = []
    for (let t = 0; t < ns; t++) {
      const ta = -Math.PI / 2 + lean + (order[t] / (ns - 1) - 0.5) * spread + (r() - 0.5) * 0.45
      const tl = R * (tl0 + r() * (tl1 - tl0))
      let sag = (r() - 0.5) * 0.7
      if (droop) { const d = Math.atan2(Math.sin(DOWN - ta), Math.cos(DOWN - ta)); sag = Math.sign(d) * Math.min(Math.abs(d), droop * (0.6 + 0.6 * r())) }
      const bx = cx - Math.cos(ta) * R * inR + (r() - 0.5) * R * 0.2, by = cy - Math.sin(ta) * R * inR + (r() - 0.5) * R * 0.16 + R * 0.04
      const along = (u: number) => { const a = ta + sag * u; return [bx + Math.cos(ta + sag * u * 0.5) * tl * u, by + Math.sin(ta + sag * u * 0.5) * tl * u, a] as const }
      const pts: number[] = []
      for (let i = 0; i <= 4; i++) { const [x, y] = along(0.12 + (droop ? 0.84 : 0.66) * (i / 4)); pts.push(x, y) }
      sprigs.push(pts)
      out.push(along)
    }
    return out
  }
  if (shape === 'oval') {
    // a cherry: broad ovals, hanging, scattered over the clump and overlapping like shingles (on
    // sprigs fanned from the middle they read, pulled back, as one big palmate leaf)
    const nb = 7 + Math.floor(r() * 3)
    for (let i = 0; i < nb; i++) {
      const ang = r() * Math.PI * 2, d = Math.sqrt(r()) * R * 0.42
      const x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d * 0.85 + R * 0.06
      const a = turnToward(r() * Math.PI * 2, DOWN, 0.3), len = R * (0.34 + 0.14 * r())
      add(x - Math.cos(a) * len * 0.5, y - Math.sin(a) * len * 0.5, a, len, len * (0.27 + 0.05 * r()), true)
    }
    const pts: number[] = [cx + (r() - 0.5) * R * 0.2, cy + (r() - 0.5) * R * 0.2]
    for (let tries = 0; tries < 60 && pts.length < 30; tries++) {
      const ang = r() * Math.PI * 2, d = Math.sqrt(r()) * R * 0.6
      const x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d * 0.88
      let ok = true
      for (let i = 0; i < pts.length; i += 2) if (Math.hypot(pts[i] - x, pts[i + 1] - y) < R * 0.24) { ok = false; break }
      if (ok) pts.push(x, y)
    }
    for (let i = 0; i < pts.length; i += 2) {
      // (each hangs from its stalk: turned partway to the ground)
      const a = turnToward(r() * Math.PI * 2, DOWN, 0.22 + 0.22 * r())
      const len = R * (0.4 + 0.14 * r()) * (r() < 0.25 ? 0.72 : 1)
      const e = r(), edge = e < 0.12
      add(pts[i] - Math.cos(a) * len * 0.45, pts[i + 1] - Math.sin(a) * len * 0.45, a, len, len * (edge ? 0.075 : 0.26 + 0.05 * r()), false, edge, e > 0.92)
    }
  } else if (shape === 'small') {
    // a birch: many small leaves on fine hanging twigs, each turned its own way, the sky between
    const nb = 10 + Math.floor(r() * 4)
    for (let i = 0; i < nb; i++) {
      const ang = r() * Math.PI * 2, d = Math.sqrt(r()) * R * 0.5
      const x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d * 0.85 + R * 0.04
      const a = ang + (r() - 0.5) * 2.4, len = R * (0.19 + 0.07 * r())
      add(x - Math.cos(a) * len * 0.3, y - Math.sin(a) * len * 0.3, a, len, len * (0.3 + 0.05 * r()), true)
    }
    for (const along of sprigsOf(5, 0.56, 0.86, 0.9, 0.22, 3.5)) {
      const n = 5 + Math.floor(r() * 3)
      let side = r() < 0.5 ? 1 : -1
      for (let i = 0; i < n; i++) {
        const u = 0.18 + 0.82 * (i / (n - 1)) + (r() - 0.5) * 0.06
        const [x, y, a] = along(u)
        // (fluttering: each its own way, though most hang)
        const la = turnToward(a + side * (0.6 + 0.7 * r()) + (r() - 0.5) * 0.9, DOWN, 0.22)
        const len = R * (0.19 + 0.09 * r()) * (r() < 0.3 ? 0.72 : 1)
        const e = r(), edge = e < 0.18
        // (on a short stalk, a little off the twig)
        add(x + Math.cos(la) * R * 0.04, y + Math.sin(la) * R * 0.04, la, len, len * (edge ? 0.1 : 0.32 + 0.06 * r()), false, edge, e > 0.84)
        side = -side
      }
    }
  } else {
    // the leaves deeper in: smaller, darker, every way, a little low (they are what's under the sprigs)
    const nb = 11 + Math.floor(r() * 4)
    for (let i = 0; i < nb; i++) {
      const ang = r() * Math.PI * 2, d = Math.sqrt(r()) * R * 0.4
      const x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d * 0.85 + R * 0.04
      const a = ang + (r() - 0.5) * 1.6, len = R * (0.3 + 0.12 * r())
      add(x - Math.cos(a) * len * 0.3, y - Math.sin(a) * len * 0.3, a, len, len * (0.2 + 0.07 * r()), true)
    }
    // the sprigs, one leaf to a side in turn and one at the tip
    for (const along of sprigsOf(4, 0.48, 0.68, 0, 0.12, 3.1)) {
      const pairs = 3 + (r() < 0.5 ? 1 : 0)
      let side = r() < 0.5 ? 1 : -1
      for (let i = 0; i <= pairs; i++) {
        const last = i === pairs
        if (!last && r() < 0.14) { side = -side; continue }
        const u = last ? 1 : 0.28 + 0.6 * (i / pairs) + (r() - 0.5) * 0.08
        const [x, y, a] = along(u)
        const la = last ? a + (r() - 0.5) * 0.6 : a + side * (0.5 + 0.6 * r())
        const len = R * (0.4 + 0.16 * r()) * (last ? 1 : 1 - 0.2 * u)
        add(x, y, la, len, len * (0.19 + 0.07 * r()), false)
        side = -side
      }
    }
    // and a few loose ones, from sprigs behind, so the sprigs don't make the pattern
    const nl = 2 + Math.floor(r() * 2)
    for (let i = 0; i < nl; i++) {
      const ang = Math.PI / 2 + (r() - 0.5) * 4.4, d = R * (0.2 + 0.4 * r())
      const x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d * 0.9
      const a = ang + (r() - 0.5) * 1.1, len = R * (0.32 + 0.16 * r())
      add(x - Math.cos(a) * len * 0.25, y - Math.sin(a) * len * 0.25, a, len, len * (0.19 + 0.07 * r()), false)
    }
  }
  /** How far toward the sun a point of the clump is, 0..1. */
  const litAt = (x: number, y: number) => Math.max(0, Math.min(1, 0.5 + (((x - cx) * SUN_X + (y - cy) * SUN_Y) / R) * 0.62))
  const litOf = (it: It) => litAt(it.x + Math.cos(it.a) * it.len * 0.5, it.y + Math.sin(it.a) * it.len * 0.5)
  /** A point of a leaf, u along it from its stalk and w across (w < 0 the half turned to the sun), moved by (ox, oy). */
  const at = (it: It, ox = 0, oy = 0) => {
    const c = Math.cos(it.a), s = Math.sin(it.a), f = s * SUN_X - c * SUN_Y < 0 ? -1 : 1
    return (u: number, w: number): [number, number] => [it.x + ox + u * c - w * f * s, it.y + oy + u * s + w * f * c]
  }
  const [a1, b1, a2, b2, a3, b3, a4, b4] = prof
  /** The sun's side of a leaf's outline, from its stalk to its tip (the path is already at the stalk). */
  const sunSide = (it: It, p: (u: number, w: number) => [number, number]) => {
    const { len, wid: w, bend } = it
    g.bezierCurveTo(...p(len * a1, -w * b1 + bend * 0.25), ...p(len * a2, -w * b2 + bend), ...p(len, bend))
  }
  /** Add a leaf's outline to the path. (Several go into one path, filled at once, where they share a colour.) */
  const outline = (it: It, ox = 0, oy = 0) => {
    const p = at(it, ox, oy), { len, wid: w, bend } = it, [x0, y0] = p(0, 0)
    g.moveTo(x0, y0)
    sunSide(it, p)
    g.bezierCurveTo(...p(len * a3, w * b3 + bend), ...p(len * a4, w * b4 + bend * 0.25), x0, y0)
    g.closePath()
  }
  g.lineCap = 'round'; g.lineJoin = 'round'
  // the deep leaves, in three tones from the shaded side to the sunny one (a warm family's deepest
  // the most amber)
  const back = items.filter((it) => it.back).sort((p, q) => litOf(p) - litOf(q))
  for (let b = 0; b < 3; b++) {
    const lit = (b + 0.5) / 3, j = r()
    g.beginPath()
    for (let i = Math.floor((back.length * b) / 3); i < Math.floor((back.length * (b + 1)) / 3); i++) outline(back[i])
    g.fillStyle = rgba(mixRgb(hslRgb(hue + (j - 0.5) * 12 - warm * (1 - lit) * 4, sat * (0.85 + 0.2 * j), L * lMul * (0.5 + 0.24 * lit)), VIOLET, (0.26 - 0.12 * lit) * vio))
    g.fill()
  }
  // the stems, thin and soft, mostly under the leaves
  g.beginPath()
  for (const p of sprigs) { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]) }
  g.strokeStyle = rgba(mixRgb(hslRgb(hueToward(hue, 28, 0.6), sat * 0.45, L * lMul * 0.5), VIOLET, 0.2), shape === 'small' ? 0.55 : 0.4)
  g.lineWidth = shape === 'small' ? 0.7 : 0.9; g.stroke()
  // then the sprigs' leaves, the sunniest over the rest, in three layers: each layer's shadows fall
  // on the layers under it, down and away from the sun
  // (a birch's small leaves are painted plainer: there are twice as many, and each is a few pixels)
  const plain = shape === 'small', gloss = shape === 'oval'
  const front = items.filter((it) => !it.back).sort((p, q) => litAt(p.x, p.y) - litAt(q.x, q.y) + (p.j2 - q.j2) * 0.15)
  for (let layer = 0; layer < 3; layer++) {
    const from = Math.floor((front.length * layer) / 3), to = Math.floor((front.length * (layer + 1)) / 3)
    g.beginPath()
    for (let i = from; i < to; i++) outline(front[i], -1.1, 1.7)
    g.fillStyle = rgba(mixRgb(hslRgb(hue + 6 - warm * 6, sat, L * lMul * 0.36), VIOLET, 0.35 * Math.max(0.3, vio)), 0.58); g.fill()
    for (let i = from; i < to; i++) {
      const it = front[i], { len, wid: w, bend } = it, p = at(it)
      const lit = litOf(it)
      const h = hue + (it.j2 - 0.5) * 12 - warm * (1 - lit) * 4
      const s = sat * (0.96 + 0.18 * it.j)
      const l = L * lMul * (0.64 + 0.44 * lit + (it.j - 0.5) * 0.2)
      const [x0, y0] = p(0, 0), [x1, y1] = p(len, bend)
      if (it.edge || it.under) {
        // seen edge on, or turned up to show its paler underside: one flat colour, catching the light
        g.beginPath(); outline(it)
        g.fillStyle = rgba(hslRgb(h - 4, s * (it.under ? 0.84 : 0.92), Math.min(86, l * (it.under ? 1.06 : 1.02))))
        g.fill()
        continue
      }
      // the leaf: darker at the stalk, lighter to the tip, the half turned to the sun lighter still,
      // warm along its sunny edge
      g.beginPath(); outline(it)
      if (plain) g.fillStyle = rgba(hslRgb(h, s, l * 0.94))
      else {
        const gr = g.createLinearGradient(x0, y0, x1, y1)
        gr.addColorStop(0, rgba(mixRgb(hslRgb(h + 5, s, l * 0.68), VIOLET, 0.14 * vio))); gr.addColorStop(0.55, rgba(hslRgb(h, s, l))); gr.addColorStop(1, rgba(hslRgb(h - 5, s, Math.min(90, l * 1.1))))
        g.fillStyle = gr
      }
      g.fill()
      g.beginPath(); g.moveTo(x0, y0); sunSide(it, p); g.quadraticCurveTo(...p(len * 0.5, bend * 0.35), x0, y0)
      g.fillStyle = rgba(hslRgb(h - 7, s, Math.min(92, l * 1.2 + 3)), 0.25 + 0.35 * lit); g.fill()
      if (lit > 0.5) {
        g.beginPath(); g.moveTo(...p(len * 0.08, -w * 0.45)); sunSide(it, p)
        g.bezierCurveTo(...p(len * 0.62, -w * 0.5 + bend), ...p(len * 0.24, -w * 0.62 + bend * 0.25), ...p(len * 0.08, -w * 0.45))
        g.fillStyle = rgba(WARM, (lit - 0.5) * (0.56 + 0.8 * k)); g.fill()
      }
      if (gloss && lit > 0.35) {
        // a cherry's leaf is glossy: a short gleam on its sunny half
        g.strokeStyle = rgba([255, 250, 236], (lit - 0.35) * (0.5 + 0.5 * k)); g.lineWidth = 1.1
        g.beginPath(); g.moveTo(...p(len * 0.2, -w * 0.42 + bend * 0.1)); g.quadraticCurveTo(...p(len * 0.42, -w * 0.72 + bend * 0.4), ...p(len * 0.64, -w * 0.4 + bend * 0.6)); g.stroke()
      }
      if (lit > 0.3 && !plain) {
        g.strokeStyle = rgba(hslRgb(h - 12, s * 0.7, Math.min(94, l * 1.5)), 0.3); g.lineWidth = 0.6
        g.beginPath(); g.moveTo(...p(len * 0.06, 0)); g.quadraticCurveTo(...p(len * 0.5, bend * 0.35), ...p(len * 0.92, bend * 0.9)); g.stroke()
      }
    }
  }
  g.restore()
}

/**
 * A honey locust's clump: its leaves are fronds of fine leaflets in pairs along a slender stalk, so
 * the clump is lace, the sky through it everywhere. The fronds start all over the clump, not from
 * one point (a starburst), cross one another and droop at their ends; a few deeper in are darker.
 * The leaflets are a few pixels each, so they are painted in a few tones, each tone one fill.
 */
function paintFineClump(g: CanvasRenderingContext2D, cx: number, cy: number, fam: number, shade: number, variant: number) {
  const [, , L] = FAMS[fam]
  const r = rng(5807 + variant * 4021)
  const k = shade / (SHADES - 1)
  const { hue, sat, lMul, vio, warm } = toneOf(fam, k)
  const R = CLUMP_R, REACH = R * 1.04
  g.save()
  g.beginPath(); g.rect(cx - CELL / 2, cy - CELL / 2, CELL, CELL); g.clip()
  const litAt = (x: number, y: number) => Math.max(0, Math.min(1, 0.5 + (((x - cx) * SUN_X + (y - cy) * SUN_Y) / R) * 0.62))
  // a leaflet: x, y, angle, length, width, how lit, its own jitter, and which way its sun side is
  interface Lt { x: number; y: number; a: number; len: number; wid: number; lit: number; j: number; f: number }
  const deep: Lt[] = [], front: Lt[][] = [[], []]
  const stalks: number[][][] = [[], [], []]
  /** A frond from (ox, oy) along a0, curving by sag, len long: its stalk and its leaflets, in pairs
   *  with the sky between them, into the list. Foreshortened (fore), its leaflets close up and lean forward. */
  const frond = (ox: number, oy: number, a0: number, len: number, sag: number, size: number, list: Lt[], st: number[][], fore: boolean) => {
    const n = Math.max(4, Math.round(len / (R * (fore ? 0.06 : 0.085))))
    const pts: number[] = [ox, oy]
    let x = ox, y = oy
    for (let i = 1; i <= n; i++) {
      const a = a0 + sag * (i / n)
      const nx = x + Math.cos(a) * len / n, ny = y + Math.sin(a) * len / n
      if (Math.hypot(nx - cx, ny - cy) > REACH * 0.9) break
      x = nx; y = ny; pts.push(x, y)
      if (i === 1) continue
      const u = i / n, sz = size * (0.6 + 0.4 * Math.sin(Math.PI * (0.15 + 0.78 * u)))
      for (const side of [-1, 1]) {
        if (r() < 0.14) continue
        const la = a + side * (fore ? 0.6 + 0.2 * r() : 1.15 + 0.35 * r()), l = sz * (0.75 + 0.5 * r())
        // (kept inside the clump's reach)
        if (Math.hypot(x + Math.cos(la) * l - cx, y + Math.sin(la) * l - cy) > REACH) continue
        const sn = Math.sin(la), c = Math.cos(la)
        list.push({ x, y, a: la, len: l, wid: l * (0.21 + 0.05 * r()), lit: litAt(x + c * l * 0.5, y + sn * l * 0.5), j: r(), f: sn * SUN_X - c * SUN_Y < 0 ? -1 : 1 })
      }
    }
    st.push(pts)
  }
  /** n fronds round the clump, each its own way (spread evenly, then jostled), from points about its
   *  middle, drooping toward their ends; list(i) says where the i-th goes. */
  const fronds = (n: number, l0: number, l1: number, size: number, list: (i: number) => [Lt[], number[][]]) => {
    const turn = r() * Math.PI * 2
    const order = Array.from({ length: n }, (_, i) => i)
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
    for (let i = 0; i < n; i++) {
      // (from all over the middle, not one point: fronds from one point are a starburst)
      const a0 = turn + (order[i] / n) * Math.PI * 2 + (r() - 0.5) * 0.9
      const ang = r() * Math.PI * 2, d = R * (0.12 + 0.3 * Math.sqrt(r()))
      const ox = cx + Math.cos(ang) * d - Math.cos(a0) * R * 0.2, oy = cy + Math.sin(ang) * d * 0.85 - Math.sin(a0) * R * 0.2
      const dd = Math.atan2(Math.sin(DOWN - a0), Math.cos(DOWN - a0)), sag = Math.sign(dd) * Math.min(Math.abs(dd), 0.25 + 0.5 * r())
      const fore = r() < 0.2
      const len = R * (l0 + (l1 - l0) * r()) * (fore ? 0.7 : 1)
      const [lst, st] = list(i)
      frond(ox, oy, a0, len, sag, R * size * (0.9 + 0.2 * r()), lst, st, fore)
    }
  }
  fronds(4, 0.5, 0.72, 0.11, () => [deep, stalks[0]])
  fronds(8, 0.62, 0.92, 0.13, (i) => [front[i % 2], stalks[1 + (i % 2)]])
  /** Add a leaflet's outline to the path, moved by (ox, oy). */
  const outline = (t: Lt, ox = 0, oy = 0) => {
    const c = Math.cos(t.a), s = Math.sin(t.a), { len, wid: w, f } = t
    const P = (u: number, v: number): [number, number] => [t.x + ox + u * c - v * f * s, t.y + oy + u * s + v * f * c]
    const [x0, y0] = P(0, 0)
    g.moveTo(x0, y0)
    g.quadraticCurveTo(...P(len * 0.48, -w * 1.6), ...P(len, 0))
    g.quadraticCurveTo(...P(len * 0.48, w * 1.5), x0, y0)
    g.closePath()
  }
  /** Its sun's half. */
  const sunHalf = (t: Lt) => {
    const c = Math.cos(t.a), s = Math.sin(t.a), { len, wid: w, f } = t
    const P = (u: number, v: number): [number, number] => [t.x + u * c - v * f * s, t.y + u * s + v * f * c]
    const [x0, y0] = P(0, 0)
    g.moveTo(x0, y0)
    g.quadraticCurveTo(...P(len * 0.48, -w * 1.6), ...P(len, 0))
    g.closePath()
  }
  const stalk = (st: number[][], col: string, wd: number) => {
    g.beginPath()
    for (const p of st) { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]) }
    g.strokeStyle = col; g.lineWidth = wd; g.stroke()
  }
  g.lineCap = 'round'; g.lineJoin = 'round'
  const stemCol = rgba(mixRgb(hslRgb(hueToward(hue, 28, 0.5), sat * 0.5, L * lMul * 0.55), VIOLET, 0.2), 0.5)
  // the deep fronds, in three tones
  stalk(stalks[0], stemCol, 0.6)
  const TONES = 3
  for (let b = 0; b < TONES; b++) {
    const lit = (b + 0.5) / TONES
    g.beginPath()
    let any = false
    for (const t of deep) if (Math.min(TONES - 1, Math.floor((t.lit * 0.8 + t.j * 0.35) * TONES * 0.87)) === b) { outline(t); any = true }
    if (!any) continue
    g.fillStyle = rgba(mixRgb(hslRgb(hue - warm * (1 - lit) * 4 + (b - 1) * 3, sat * 0.92, L * lMul * (0.5 + 0.26 * lit)), VIOLET, (0.24 - 0.1 * lit) * vio))
    g.fill()
  }
  // the fronds in front, in two layers, each shadowing what is under it, in four tones each
  const BANDS = 4
  for (let layer = 0; layer < 2; layer++) {
    const list = front[layer]
    g.beginPath()
    for (const t of list) outline(t, -0.8, 1.3)
    g.fillStyle = rgba(mixRgb(hslRgb(hue + 6 - warm * 6, sat, L * lMul * 0.36), VIOLET, 0.35 * Math.max(0.3, vio)), 0.45); g.fill()
    stalk(stalks[layer + 1], stemCol, 0.7)
    const band = (t: Lt) => Math.max(0, Math.min(BANDS - 1, Math.floor((t.lit + (t.j - 0.5) * 0.3) * BANDS)))
    for (let b = 0; b < BANDS; b++) {
      const lit = (b + 0.5) / BANDS
      const h = hue - warm * (1 - lit) * 4 + (lit - 0.5) * -4
      const l = L * lMul * (0.66 + 0.46 * lit)
      g.beginPath()
      let any = false
      for (const t of list) if (band(t) === b) { outline(t); any = true }
      if (!any) continue
      g.fillStyle = rgba(hslRgb(h, sat * (0.98 + 0.06 * lit), l)); g.fill()
      if (b >= 1) {
        // the half of each leaflet turned to the sun, lighter, and warm on the sunniest
        g.beginPath()
        for (const t of list) if (band(t) === b) sunHalf(t)
        g.fillStyle = rgba(hslRgb(h - 7, sat, Math.min(92, l * 1.2 + 3)), 0.2 + 0.4 * lit); g.fill()
        if (b === BANDS - 1) { g.fillStyle = rgba(WARM, 0.12 + 0.3 * k); g.fill() }
      }
    }
  }
  g.restore()
}

/** A clump of leaves, lit from above, centred on (cx, cy). */
function paintClump(g: CanvasRenderingContext2D, cx: number, cy: number, fam: number, shade: number, variant: number, form: Form, shape: LeafShape) {
  // (a conifer's clump is a bough spray: conifer.ts)
  if ((form as Form) === 'needle') { paintBough(g, cx, cy, fam, shade, SHADES, variant, CLUMP_R, CELL, FAM.deep); return }
  if (form === 'broad') { if (shape === 'fine') paintFineClump(g, cx, cy, fam, shade, variant); else paintSprayClump(g, cx, cy, fam, shade, variant, shape); return }
  const [H, S, L] = FAMS[fam]
  const r = rng(1013 + variant * 7919 + (form === 'needle' ? 31 : form === 'weep' ? 57 : 0))
  // shadows lean blue, light leans warm
  const k = shade / (SHADES - 1)
  const lMul = 0.54 + 0.62 * k
  const hue = k < 0.5 ? hueToward(H, 232, 0.16 * (1 - k * 2)) : hueToward(H, 52, 0.14 * (k * 2 - 1))
  const sat = S * (0.86 + 0.22 * k)
  const n = form === 'needle' ? 40 : form === 'weep' ? 26 : 20
  const items: { x: number; y: number; a: number; len: number; wid: number; top: number; j: number }[] = []
  for (let i = 0; i < n; i++) {
    const ang = r() * Math.PI * 2, d = Math.sqrt(r()) * CLUMP_R * (form === 'weep' ? 0.5 : 0.66)
    let x = cx + Math.cos(ang) * d, y = cy + Math.sin(ang) * d * 0.88
    let a = Math.atan2(y - cy, x - cx) + (r() - 0.5) * 1.3
    let len = CLUMP_R * (0.42 + r() * 0.2), wid = len * 0.38
    if (form === 'needle') { len = CLUMP_R * (0.3 + r() * 0.14); wid = len * 0.13 }
    if (form === 'weep') { a = Math.PI / 2 + (r() - 0.5) * 0.7; len = CLUMP_R * (0.42 + r() * 0.3); wid = len * 0.2; y -= CLUMP_R * 0.25 }
    // leaves start inside the clump and point outward
    x -= Math.cos(a) * len * 0.35; y -= Math.sin(a) * len * 0.35
    items.push({ x, y, a, len, wid, top: (cy - y) / CLUMP_R, j: r() })
  }
  // a soft body of shade under the leaves, so overlapping clumps read as one mass
  if (form !== 'weep') {
    g.fillStyle = hsl(hueToward(hue, 232, 0.1), sat * 0.9, L * lMul * 0.62)
    g.beginPath()
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2, rr = CLUMP_R * (0.5 + 0.1 * Math.sin(a * 3 + variant * 2.1) + 0.06 * Math.sin(a * 5 + variant))
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.9 + CLUMP_R * 0.06
      if (i) g.lineTo(x, y); else g.moveTo(x, y)
    }
    g.fill()
  }
  // bottom (shaded) leaves first, top (lit) ones over them
  items.sort((p, q) => q.y - p.y)
  for (const it of items) {
    const lit = Math.max(0, Math.min(1, 0.5 + it.top * 0.6))
    const l = L * lMul * (0.78 + 0.36 * lit + (it.j - 0.5) * 0.14)
    const h = hue + (it.j - 0.5) * 10
    // a dark edge under each leaf gives the clump depth
    g.fillStyle = hsl(h + 6, sat, l * 0.62, 0.9)
    leaf(g, it.x + 0.6, it.y + 1.3, it.len, it.wid * 1.08, it.a)
    g.fillStyle = hsl(h, sat, l)
    leaf(g, it.x, it.y, it.len, it.wid, it.a)
    if (form !== 'needle' && it.j > 0.55) {
      // the lit half, and a vein
      g.fillStyle = hsl(h - 6, sat, Math.min(92, l * 1.2 + 4), 0.55)
      const c = Math.cos(it.a), s = Math.sin(it.a)
      g.beginPath()
      g.moveTo(it.x, it.y)
      g.quadraticCurveTo(it.x + it.len * 0.45 * c + it.wid * s, it.y + it.len * 0.45 * s - it.wid * c, it.x + it.len * c, it.y + it.len * s)
      g.closePath(); g.fill()
    }
  }
}

/** Single leaves, for the close view: one leaf to a cell, its stem at the left middle, pointing
 *  right, the half above its midrib turned to the light. */
export const LEAF_L = 96, LEAF_CW = 104, LEAF_CH = 70, LEAF_VARIANTS = 6, LEAF_STEM = 4
function paintSingle(g: CanvasRenderingContext2D, ox: number, oy: number, fam: number, shade: number, variant: number, form: Form, cap = false, leaf: LeafShape = 'broad') {
  const [H, S, L] = FAMS[fam]
  const r = rng(4201 + variant * 977 + (form === 'needle' ? 31 : form === 'weep' ? 57 : 0))
  // shadows lean blue, light leans warm
  const k = shade / (SHADES - 1)
  const l = L * (0.5 + 0.68 * k)
  const hue = k < 0.5 ? hueToward(H, 232, 0.2 * (1 - k * 2)) : hueToward(H, 52, 0.14 * (k * 2 - 1))
  const sat = S * (0.84 + 0.24 * k)
  const x0 = ox + LEAF_STEM, y0 = oy + LEAF_CH / 2
  g.save(); g.translate(x0, y0); g.lineCap = 'round'; g.lineJoin = 'round'
  if (form === 'needle') {
    // a tuft of needles on a short stalk (a spruce's blue-green, as the boughs are when pulled back)
    // (a blue spruce's needles are under the lime family's number: nothing else on an evergreen is lime: conifer.ts coniferLook)
    const blue = fam === FAM.lime
    const n = 11, nh = blue ? 190 : hue + (H < 140 ? 30 : 14), nsat = blue ? sat * 0.5 : sat
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 1.15 + (r() - 0.5) * 0.12, len = LEAF_L * (0.62 + 0.36 * r()) * (1 - 0.25 * Math.abs(i / (n - 1) - 0.5))
      const bx = LEAF_L * 0.06 * i / n, ex = bx + Math.cos(a) * len, ey = Math.sin(a) * len * 0.5
      if (cap) {
        // snow along the needles that face up
        r()
        if (a < 0.15) { g.strokeStyle = 'rgba(246,249,255,.95)'; g.lineWidth = 2.8; g.beginPath(); g.moveTo(bx + (ex - bx) * 0.25, ey * 0.25 - 1.4); g.lineTo(ex, ey - 1.4); g.stroke() }
        continue
      }
      g.strokeStyle = hsl(nh + 6, nsat, l * 0.6); g.lineWidth = 3.4; g.beginPath(); g.moveTo(bx, 0); g.lineTo(ex, ey + 0.8); g.stroke()
      g.strokeStyle = hsl(nh + (r() - 0.5) * 10, nsat, l * (0.9 + 0.3 * (a < 0 ? 1 : 0.4))); g.lineWidth = 2.2; g.beginPath(); g.moveTo(bx, 0); g.lineTo(ex, ey); g.stroke()
      if (a < 0.1) { g.strokeStyle = hsl(60, 70, 84, 0.12 + 0.3 * k); g.lineWidth = 0.9; g.beginPath(); g.moveTo(bx + (ex - bx) * 0.2, ey * 0.2 - 0.9); g.lineTo(ex, ey - 0.9); g.stroke() }
    }
    g.restore(); return
  }
  // (up close each kind keeps the leaf it has pulled back: a birch's small and round, a cherry's oval, a honey locust's leaflets)
  const lf: LeafShape = form === 'broad' ? leaf : 'broad', LS = LEAF_SIZE[lf]
  const len = LEAF_L * (LS[0] + LS[1] * r()), w = len * (form === 'weep' ? 0.075 + 0.02 * r() : LS[2] + LS[3] * r()), bend = len * (r() - 0.5) * (form === 'weep' ? 0.22 : 0.16)
  const P = PROFILE[lf]
  const shape = () => {
    g.beginPath(); g.moveTo(0, 0)
    g.bezierCurveTo(len * P[0], -w * P[1] + bend * 0.25, len * P[2], -w * P[3] + bend, len, bend)
    g.bezierCurveTo(len * P[4], w * P[5] + bend, len * P[6], w * P[7] + bend * 0.25, 0, 0)
    g.closePath()
  }
  if (cap) {
    // snow lying on the half that faces up, heaped a little past its edge, blue where it thins
    const top = () => { g.beginPath(); g.moveTo(len * 0.07, -w * 0.28); g.bezierCurveTo(len * 0.2, -w * 1.26 + bend * 0.25, len * 0.66, -w * 1.06 + bend, len * 0.97, bend - w * 0.06); g.quadraticCurveTo(len * 0.56, bend * 0.4 - w * 0.2, len * 0.07, -w * 0.28); g.closePath() }
    top(); g.fillStyle = 'rgba(206,220,242,.9)'; g.fill()
    g.translate(0, -w * 0.1); top(); g.fillStyle = 'rgba(247,250,255,.97)'; g.fill()
    g.restore(); return
  }
  // the stalk
  g.strokeStyle = hsl(hue + 14, sat * 0.6, l * 0.7); g.lineWidth = 2.2; g.beginPath(); g.moveTo(-LEAF_STEM, 0); g.lineTo(len * 0.1, 0); g.stroke()
  shape()
  const gr = g.createLinearGradient(0, 0, len, bend)
  gr.addColorStop(0, hsl(hue + 5, sat, l * 0.68)); gr.addColorStop(0.5, hsl(hue, sat, l)); gr.addColorStop(1, hsl(hue - 5, sat, Math.min(90, l * 1.12)))
  g.fillStyle = gr; g.fill()
  g.save(); g.clip()
  // the half that faces the sun
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * P[0], -w * P[1] + bend * 0.25, len * P[2], -w * P[3] + bend, len, bend); g.quadraticCurveTo(len * 0.5, bend * 0.35, 0, 0)
  g.fillStyle = hsl(hue - 7, sat * 1.02, Math.min(92, l * 1.24 + 3), 0.5 + 0.32 * k); g.fill()
  // gouache: a few loose dabs of neighbouring colour
  for (let i = 0; i < 5; i++) {
    const u = 0.1 + 0.85 * r(), v = (r() - 0.5) * 1.8, up = r() < 0.5
    g.beginPath(); g.ellipse(len * u, v * w + bend * u, len * (0.07 + 0.13 * r()), w * (0.15 + 0.25 * r()), (r() - 0.5), 0, Math.PI * 2)
    g.fillStyle = hsl(hue + (up ? -12 : 10), sat, up ? Math.min(92, l * 1.4) : l * 0.6, 0.14); g.fill()
  }
  g.strokeStyle = hsl(hue - 10, sat * 0.8, Math.min(94, l * 1.5), 0.3); g.lineWidth = 0.7
  const nv = form === 'weep' ? 0 : 5
  for (let i = 1; i <= nv; i++) {
    const u = i / (nv + 1.6), bx = len * u, by = bend * u * u
    g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + len * 0.07, by - w * 0.45, bx + len * 0.17, by - w * (0.98 - u * 0.5)); g.stroke()
    g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + len * 0.07, by + w * 0.42, bx + len * 0.17, by + w * (0.92 - u * 0.5)); g.stroke()
  }
  g.strokeStyle = hsl(hue - 14, sat * 0.7, Math.min(95, l * 1.6), 0.5); g.lineWidth = 1.2
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, bend * 0.35, len, bend); g.stroke()
  // sun on the upper edge: the leaf's own colour, lighter, inside its outline only (a line drawn
  // round it, on a curve of its own, reads as a sticker's border)
  g.beginPath(); g.moveTo(len * 0.06, -w * 0.5); g.bezierCurveTo(len * P[0], -w * P[1] + bend * 0.25, len * P[2], -w * P[3] + bend, len, bend)
  g.strokeStyle = hsl(hue - 12, sat * 0.85, Math.min(93, l * 1.45 + 10), 0.06 + 0.22 * k); g.lineWidth = 3; g.stroke()
  g.restore()
  g.restore()
}
/** Atlas of single leaves for a family, painted at k pixels per logical pixel: rows are shades, columns variants. */
function singleAtlas(fam: number, form: Form, k: number, leaf: LeafShape = 'broad') {
  const key = `one|${fam}|${form}|${k}${leaf === 'broad' ? '' : '|' + leaf}`
  let c = baseAtlas.get(key)
  if (c) return c
  c = canvas(Math.ceil(LEAF_CW * k) * LEAF_VARIANTS, Math.ceil(LEAF_CH * k) * SHADES)
  const g = c.getContext('2d')!
  for (let s = 0; s < SHADES; s++) for (let v = 0; v < LEAF_VARIANTS; v++) {
    g.setTransform(k, 0, 0, k, v * Math.ceil(LEAF_CW * k), s * Math.ceil(LEAF_CH * k))
    // (each leaf kept to its own cell, a pixel in from the edge: the round end of a stalk poking into
    // the next cell comes out as a dark speck past the tip of the leaf beside it)
    g.save(); g.beginPath(); g.rect(0.5, 0.5, LEAF_CW - 1.5, LEAF_CH - 1.5); g.clip()
    paintSingle(g, 0, 0, fam, s, v, form, false, leaf)
    g.restore()
  }
  baseAtlas.set(key, c)
  return c
}

/** Snow for the single leaves: one row, a cap to fit each variant. */
function capAtlas(form: Form, k: number, leaf: LeafShape = 'broad') {
  const key = `cap|${form}|${k}${leaf === 'broad' ? '' : '|' + leaf}`
  let c = baseAtlas.get(key)
  if (c) return c
  c = canvas(Math.ceil(LEAF_CW * k) * LEAF_VARIANTS, Math.ceil(LEAF_CH * k))
  const g = c.getContext('2d')!
  for (let v = 0; v < LEAF_VARIANTS; v++) {
    g.setTransform(k, 0, 0, k, v * Math.ceil(LEAF_CW * k), 0)
    g.save(); g.beginPath(); g.rect(0.5, 0.5, LEAF_CW - 1.5, LEAF_CH - 1.5); g.clip()
    paintSingle(g, 0, 0, FAM.lime, 0, v, form, true, leaf)
    g.restore()
  }
  baseAtlas.set(key, c)
  return c
}

const baseAtlas = new Map<string, HTMLCanvasElement>()
/** Atlas for a leaf family: rows are shades (dark to light), columns are variants. */
function leafAtlas(fam: number, form: Form, leaf: LeafShape = 'broad') {
  const key = `${fam}|${form}|${leaf}|${K}`
  let c = baseAtlas.get(key)
  if (c) return c
  const [cv, g] = atlasCanvas(CELL, VARIANTS, SHADES)
  c = cv
  for (let s = 0; s < SHADES; s++) for (let v = 0; v < VARIANTS; v++) paintClump(g, v * CELL + CELL / 2, s * CELL + CELL / 2, fam, s, v, form, leaf)
  baseAtlas.set(key, c)
  return c
}

/** Snow resting on the top of a clump. */
function snowAtlas(form?: Form) {
  let c = baseAtlas.get(`snow|${form === 'needle' ? 'n|' : ''}${K}`)
  if (c) return c
  const [cv, g] = atlasCanvas(CELL, VARIANTS, 1)
  c = cv
  // (on a conifer it lies along the top of each bough spray: conifer.ts)
  if (form === 'needle') { for (let v = 0; v < VARIANTS; v++) paintBoughSnow(g, v * CELL + CELL / 2, CELL / 2, v, CLUMP_R, CELL); baseAtlas.set(`snow|n|${K}`, c); return c }
  for (let v = 0; v < VARIANTS; v++) {
    const r = rng(71 + v * 13)
    const cx = v * CELL + CELL / 2, cy = CELL / 2
    for (let i = 0; i < 9; i++) {
      const x = cx + (r() - 0.5) * CLUMP_R * 1.2, y = cy - CLUMP_R * (0.15 + r() * 0.45)
      g.fillStyle = i % 3 ? 'rgba(248,251,255,.95)' : 'rgba(214,226,242,.95)'
      g.beginPath(); g.ellipse(x, y, CLUMP_R * (0.16 + r() * 0.14), CLUMP_R * (0.08 + r() * 0.06), (r() - 0.5) * 0.5, 0, Math.PI * 2); g.fill()
    }
  }
  baseAtlas.set(`snow|${K}`, c)
  return c
}

/** A soft glow, for blossoms opening and the fruit. */
export function glowSprite() {
  let c = baseAtlas.get('glow')
  if (c) return c
  c = canvas(64, 64)
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,240,215,.9)'); gr.addColorStop(0.4, 'rgba(255,225,200,.35)'); gr.addColorStop(1, 'rgba(255,220,200,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  baseAtlas.set('glow', c)
  return c
}

// Stamping from an ImageBitmap is cheaper than from a canvas: each atlas is converted once it's
// painted, and the canvas serves until the bitmap is ready.
const bitmaps = new WeakMap<HTMLCanvasElement, ImageBitmap | null>()
export type Sprite = HTMLCanvasElement | ImageBitmap
function fast(c: HTMLCanvasElement): Sprite {
  const b = bitmaps.get(c)
  if (b) return b
  if (b === undefined && typeof createImageBitmap === 'function') {
    bitmaps.set(c, null)
    if (!dims.has(c)) dims.set(c, [c.width, c.height])
    // the canvas has served its purpose once the bitmap exists: let its pixels go
    createImageBitmap(c).then((bm) => { if (c.width) { bitmaps.set(c, bm); c.width = c.height = 0 } else bm.close() }, () => {})
  }
  return c
}

// tinted copies, made on demand and kept a while
const tintCache = new Map<string, HTMLCanvasElement>()
// They're kept by size, not by count: an atlas at detail 2.5 is six times one at detail 1. The
// newest TINT_KEEP are never dropped, since one frame can use that many at once.
const TINT_BYTES = 110e6, TINT_KEEP = 22
let tintBytes = 0
const bytesOf = (c: HTMLCanvasElement) => { const [w, h] = sizeOf(c); return w * h * 4 }
export interface Tint { dim: number; snow: number }
const q = (x: number, step: number) => Math.round(x / step) * step
function tintOf(base: HTMLCanvasElement, key: string, tint: Tint) {
  const dim = q(tint.dim, 0.02), snow = q(tint.snow, 0.1)
  if (dim < 0.01 && snow < 0.05) return base
  const k = `${key}|${dim.toFixed(2)}|${snow.toFixed(1)}`
  let c = tintCache.get(k)
  if (c) { tintCache.delete(k); tintCache.set(k, c); return c }
  const [bw, bh] = sizeOf(base)
  c = canvas(bw, bh)
  const g = c.getContext('2d')!
  g.drawImage(fast(base), 0, 0)
  g.globalCompositeOperation = 'source-atop'
  if (snow > 0) { g.fillStyle = `rgba(232,239,250,${0.4 * snow})`; g.fillRect(0, 0, c.width, c.height) }
  if (dim > 0) { g.fillStyle = `rgba(36,28,58,${dim})`; g.fillRect(0, 0, c.width, c.height) }
  tintCache.set(k, c)
  tintBytes += bytesOf(c)
  while (tintCache.size > TINT_KEEP && tintBytes > TINT_BYTES) {
    const old = tintCache.keys().next().value!, oc = tintCache.get(old)!
    tintBytes -= bytesOf(oc)
    bitmaps.get(oc)?.close(); bitmaps.delete(oc)
    oc.width = oc.height = 0
    tintCache.delete(old)
  }
  return c
}

export const leaves = (fam: number, form: Form, tint: Tint, leaf: LeafShape = 'broad') => fast(tintOf(leafAtlas(fam, form, leaf), `${fam}|${form}|${leaf}|${K}`, tint))
/** Single leaves at k pixels per logical pixel: a cell is ceil(LEAF_CW * k) by ceil(LEAF_CH * k). */
export const singles = (fam: number, form: Form, tint: Tint, k: number, leaf: LeafShape = 'broad') => fast(tintOf(singleAtlas(fam, form, k, leaf), `one|${fam}|${form}|${k}${leaf === 'broad' ? '' : '|' + leaf}`, tint))
/** Snow caps for the single leaves, in step with `singles` (same cells, one row). */
export const singleCaps = (form: Form, tint: Tint, k: number, leaf: LeafShape = 'broad') => fast(tintOf(capAtlas(form, k, leaf), `cap|${form}|${k}${leaf === 'broad' ? '' : '|' + leaf}`, { dim: tint.dim, snow: 0 }))
export const snowCaps = (tint: Tint, form?: Form) => form === 'needle' ? fast(tintOf(snowAtlas(form), `snow|n|${K}`, { dim: tint.dim, snow: 0 })) : fast(tintOf(snowAtlas(), `snow|${K}`, { dim: tint.dim, snow: 0 }))
export const glow = () => fast(glowSprite())
/** Any other atlas, dimmed for dusk like the leaves. */
export const tinted = (base: HTMLCanvasElement, key: string, tint: Tint) => fast(tintOf(base, key, tint))
