// Pre-painted pieces of the tree: clumps of leaves in each colour and shade, blossoms, snow caps.
// Each set is painted once into a small atlas; a tinted copy (dusk, snow) is made with one
// drawImage and one fill, so the tree itself is just a few thousand drawImage stamps per frame.
import { FAM } from './model'

/** Sprite cell size in pixels, and the radius a clump is painted to inside it, at detail 1. */
export const CELL = 84, CLUMP_R = 38
export const SHADES = 5, VARIANTS = 4
export type Form = 'broad' | 'needle' | 'weep'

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
FAMS[FAM.russet] = [19, 58, 40]
export const FAMILY_COUNT = FAMS.length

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

/**
 * A broad-leaved clump as the close view draws one (paint.ts): a few short twigs fanning up from
 * one point, single pointed leaves set alternately along each and one at its tip, the lower ones in
 * shade. So pulled back, the crown is made of the same twigs of the same leaves as up close.
 */
function paintSprayClump(g: CanvasRenderingContext2D, cx: number, cy: number, fam: number, shade: number, variant: number) {
  const [H, S, L] = FAMS[fam]
  const r = rng(2203 + variant * 6151)
  const k = shade / (SHADES - 1)
  // (the shaded side recedes: a little lighter and greyer than a solid clump's, so a spray at the
  // crown's dark edge reads as distance, not as a flat dark cut-out against the sky)
  const lMul = 0.62 + 0.54 * k
  const hue = k < 0.5 ? hueToward(H, 232, 0.12 * (1 - k * 2)) : hueToward(H, 52, 0.14 * (k * 2 - 1))
  const sat = S * (0.7 + 0.38 * k)
  const R = CLUMP_R
  // a soft body of shade under the leaves, so neighbouring clumps read as one mass
  g.fillStyle = hsl(hueToward(hue, 232, 0.1), sat * 0.9, L * lMul * 0.6, 0.9)
  g.beginPath()
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2, rr = R * (0.36 + 0.07 * Math.sin(a * 3 + variant * 2.1) + 0.05 * Math.sin(a * 5 + variant))
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.85 + R * 0.1
    if (i) g.lineTo(x, y); else g.moveTo(x, y)
  }
  g.fill()
  const items: { x: number; y: number; a: number; len: number; wid: number; bend: number; top: number; j: number }[] = []
  const twigs: number[][] = []
  const bx = cx + (r() - 0.5) * R * 0.2, by = cy + R * 0.5
  const n = 3
  for (let t = 0; t < n; t++) {
    const ta = -Math.PI / 2 + (t - (n - 1) / 2) * (0.78 + r() * 0.2) + (r() - 0.5) * 0.3
    const tl = R * (0.72 + r() * 0.3) * (t === 1 ? 1.08 : 1)
    const sag = (r() - 0.3) * 0.35
    const at = (u: number) => { const a = ta + sag * u; return [bx + Math.cos(ta) * tl * u + Math.cos(a) * tl * u * 0.04, by + Math.sin(ta) * tl * u + R * 0.18 * u * u * Math.abs(Math.cos(ta)), a] as const }
    const pts: number[] = []
    for (let i = 0; i <= 6; i++) { const [x, y] = at(i / 6); pts.push(x, y) }
    twigs.push(pts)
    const pairs = 4
    for (let i = 0; i <= pairs; i++) {
      const last = i === pairs, u = last ? 1 : 0.3 + 0.62 * (i / pairs)
      const [x, y, a] = at(u)
      const side = i % 2 ? 1 : -1
      const la = last ? a + (r() - 0.5) * 0.4 : a + side * (0.62 + 0.4 * r())
      const len = R * (0.44 + 0.14 * r()) * (last ? 1.05 : 0.95 - 0.2 * u)
      items.push({ x, y, a: la, len, wid: len * (0.2 + 0.05 * r()), bend: len * (r() - 0.5) * 0.16, top: (cy - y) / R, j: r() })
    }
  }
  // the twigs, then the leaves: the lowest first, the highest (in the sun) over them
  g.lineCap = 'round'; g.lineJoin = 'round'
  g.strokeStyle = hsl(28, 30, 22 * (0.6 + 0.5 * k)); g.lineWidth = 1.4
  for (const p of twigs) { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke() }
  items.sort((p, q) => q.y - p.y)
  for (const it of items) {
    const lit = Math.max(0, Math.min(1, 0.5 + it.top * 0.7))
    const l = L * lMul * (0.74 + 0.4 * lit + (it.j - 0.5) * 0.14)
    const h = hue + (it.j - 0.5) * 10
    const { len, wid: w, bend } = it
    g.save(); g.translate(it.x, it.y); g.rotate(it.a)
    const shape = () => {
      g.beginPath(); g.moveTo(0, 0)
      g.bezierCurveTo(len * 0.2, -w * 1.08 + bend * 0.25, len * 0.66, -w * 0.9 + bend, len, bend)
      g.bezierCurveTo(len * 0.7, w * 0.8 + bend, len * 0.24, w * 1.02 + bend * 0.25, 0, 0)
      g.closePath()
    }
    // its shadow on what is under it, then the leaf: darker at the stalk, lighter to the tip, its lit half lighter still
    g.save(); g.translate(0.5, 1.1); shape(); g.fillStyle = hsl(h + 6, sat, l * 0.55, 0.55); g.fill(); g.restore()
    shape()
    const gr = g.createLinearGradient(0, 0, len, bend)
    gr.addColorStop(0, hsl(h + 5, sat, l * 0.72)); gr.addColorStop(0.55, hsl(h, sat, l)); gr.addColorStop(1, hsl(h - 5, sat, Math.min(90, l * 1.1)))
    g.fillStyle = gr; g.fill()
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.2, -w * 1.08 + bend * 0.25, len * 0.66, -w * 0.9 + bend, len, bend); g.quadraticCurveTo(len * 0.5, bend * 0.35, 0, 0)
    g.fillStyle = hsl(h - 7, sat, Math.min(92, l * 1.22 + 3), 0.35 + 0.3 * lit); g.fill()
    g.strokeStyle = hsl(h - 12, sat * 0.7, Math.min(94, l * 1.5), 0.35); g.lineWidth = 0.6
    g.beginPath(); g.moveTo(len * 0.06, 0); g.quadraticCurveTo(len * 0.5, bend * 0.35, len * 0.92, bend * 0.9); g.stroke()
    g.restore()
  }
}

/** A clump of leaves, lit from above, centred on (cx, cy). */
function paintClump(g: CanvasRenderingContext2D, cx: number, cy: number, fam: number, shade: number, variant: number, form: Form) {
  if (form === 'broad') { paintSprayClump(g, cx, cy, fam, shade, variant); return }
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
function paintSingle(g: CanvasRenderingContext2D, ox: number, oy: number, fam: number, shade: number, variant: number, form: Form, cap = false) {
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
    // a tuft of needles on a short stalk
    const n = 11
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 1.15 + (r() - 0.5) * 0.12, len = LEAF_L * (0.62 + 0.36 * r()) * (1 - 0.25 * Math.abs(i / (n - 1) - 0.5))
      const bx = LEAF_L * 0.06 * i / n, ex = bx + Math.cos(a) * len, ey = Math.sin(a) * len * 0.5
      if (cap) {
        // snow along the needles that face up
        r()
        if (a < 0.15) { g.strokeStyle = 'rgba(246,249,255,.95)'; g.lineWidth = 2.8; g.beginPath(); g.moveTo(bx + (ex - bx) * 0.25, ey * 0.25 - 1.4); g.lineTo(ex, ey - 1.4); g.stroke() }
        continue
      }
      g.strokeStyle = hsl(hue + 6, sat, l * 0.6); g.lineWidth = 3.4; g.beginPath(); g.moveTo(bx, 0); g.lineTo(ex, ey + 0.8); g.stroke()
      g.strokeStyle = hsl(hue + (r() - 0.5) * 10, sat, l * (0.9 + 0.3 * (a < 0 ? 1 : 0.4))); g.lineWidth = 2.2; g.beginPath(); g.moveTo(bx, 0); g.lineTo(ex, ey); g.stroke()
      if (a < 0.1) { g.strokeStyle = hsl(60, 70, 84, 0.12 + 0.3 * k); g.lineWidth = 0.9; g.beginPath(); g.moveTo(bx + (ex - bx) * 0.2, ey * 0.2 - 0.9); g.lineTo(ex, ey - 0.9); g.stroke() }
    }
    g.restore(); return
  }
  const len = LEAF_L * (0.9 + 0.1 * r()), w = len * (form === 'weep' ? 0.075 + 0.02 * r() : 0.185 + 0.05 * r()), bend = len * (r() - 0.5) * (form === 'weep' ? 0.22 : 0.16)
  const shape = () => {
    g.beginPath(); g.moveTo(0, 0)
    g.bezierCurveTo(len * 0.2, -w * 1.08 + bend * 0.25, len * 0.66, -w * 0.9 + bend, len, bend)
    g.bezierCurveTo(len * 0.7, w * 0.8 + bend, len * 0.24, w * 1.02 + bend * 0.25, 0, 0)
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
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.2, -w * 1.08 + bend * 0.25, len * 0.66, -w * 0.9 + bend, len, bend); g.quadraticCurveTo(len * 0.5, bend * 0.35, 0, 0)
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
  g.beginPath(); g.moveTo(len * 0.06, -w * 0.5); g.bezierCurveTo(len * 0.2, -w * 1.08 + bend * 0.25, len * 0.66, -w * 0.9 + bend, len, bend)
  g.strokeStyle = hsl(hue - 12, sat * 0.85, Math.min(93, l * 1.45 + 10), 0.06 + 0.22 * k); g.lineWidth = 3; g.stroke()
  g.restore()
  g.restore()
}
/** Atlas of single leaves for a family, painted at k pixels per logical pixel: rows are shades, columns variants. */
function singleAtlas(fam: number, form: Form, k: number) {
  const key = `one|${fam}|${form}|${k}`
  let c = baseAtlas.get(key)
  if (c) return c
  c = canvas(Math.ceil(LEAF_CW * k) * LEAF_VARIANTS, Math.ceil(LEAF_CH * k) * SHADES)
  const g = c.getContext('2d')!
  for (let s = 0; s < SHADES; s++) for (let v = 0; v < LEAF_VARIANTS; v++) {
    g.setTransform(k, 0, 0, k, v * Math.ceil(LEAF_CW * k), s * Math.ceil(LEAF_CH * k))
    // (each leaf kept to its own cell, a pixel in from the edge: the round end of a stalk poking into
    // the next cell comes out as a dark speck past the tip of the leaf beside it)
    g.save(); g.beginPath(); g.rect(0.5, 0.5, LEAF_CW - 1.5, LEAF_CH - 1.5); g.clip()
    paintSingle(g, 0, 0, fam, s, v, form)
    g.restore()
  }
  baseAtlas.set(key, c)
  return c
}

/** Snow for the single leaves: one row, a cap to fit each variant. */
function capAtlas(form: Form, k: number) {
  const key = `cap|${form}|${k}`
  let c = baseAtlas.get(key)
  if (c) return c
  c = canvas(Math.ceil(LEAF_CW * k) * LEAF_VARIANTS, Math.ceil(LEAF_CH * k))
  const g = c.getContext('2d')!
  for (let v = 0; v < LEAF_VARIANTS; v++) {
    g.setTransform(k, 0, 0, k, v * Math.ceil(LEAF_CW * k), 0)
    g.save(); g.beginPath(); g.rect(0.5, 0.5, LEAF_CW - 1.5, LEAF_CH - 1.5); g.clip()
    paintSingle(g, 0, 0, FAM.lime, 0, v, form, true)
    g.restore()
  }
  baseAtlas.set(key, c)
  return c
}

const baseAtlas = new Map<string, HTMLCanvasElement>()
/** Atlas for a leaf family: rows are shades (dark to light), columns are variants. */
function leafAtlas(fam: number, form: Form) {
  const key = `${fam}|${form}|${K}`
  let c = baseAtlas.get(key)
  if (c) return c
  const [cv, g] = atlasCanvas(CELL, VARIANTS, SHADES)
  c = cv
  for (let s = 0; s < SHADES; s++) for (let v = 0; v < VARIANTS; v++) paintClump(g, v * CELL + CELL / 2, s * CELL + CELL / 2, fam, s, v, form)
  baseAtlas.set(key, c)
  return c
}

/** Snow resting on the top of a clump. */
function snowAtlas() {
  let c = baseAtlas.get(`snow|${K}`)
  if (c) return c
  const [cv, g] = atlasCanvas(CELL, VARIANTS, 1)
  c = cv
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

export const leaves = (fam: number, form: Form, tint: Tint) => fast(tintOf(leafAtlas(fam, form), `${fam}|${form}|${K}`, tint))
/** Single leaves at k pixels per logical pixel: a cell is ceil(LEAF_CW * k) by ceil(LEAF_CH * k). */
export const singles = (fam: number, form: Form, tint: Tint, k: number) => fast(tintOf(singleAtlas(fam, form, k), `one|${fam}|${form}|${k}`, tint))
/** Snow caps for the single leaves, in step with `singles` (same cells, one row). */
export const singleCaps = (form: Form, tint: Tint, k: number) => fast(tintOf(capAtlas(form, k), `cap|${form}|${k}`, { dim: tint.dim, snow: 0 }))
export const snowCaps = (tint: Tint) => fast(tintOf(snowAtlas(), `snow|${K}`, { dim: tint.dim, snow: 0 }))
export const glow = () => fast(glowSprite())
/** Any other atlas, dimmed for dusk like the leaves. */
export const tinted = (base: HTMLCanvasElement, key: string, tint: Tint) => fast(tintOf(base, key, tint))
