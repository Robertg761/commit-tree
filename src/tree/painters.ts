// Painted art for the lives in the tree: birds, blossoms, the golden fruit and every critter.
// One sun, up and to the right, lights all of it: each form has a light side, a violet shade
// under and behind it and a warm rim where the sun catches its edge. No outlines: gradients and a
// few loose strokes. Everything here is pure canvas painting (no imports), so the model, the
// critters and the drawing code can all use it.

export type Ctx = CanvasRenderingContext2D
export type RGB = readonly number[]

/** Toward the sun, on screen: up and to the right. */
export const LIGHT = [0.5, -0.866] as const
const TAU = Math.PI * 2
/** The colour of shade, and of sun on an edge. */
const VIOLET: RGB = [46, 28, 76], WARM: RGB = [255, 233, 178]

export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const rgb = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
export const hexRGB = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
export const rng = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
type Rand = () => number
const rr = (R: Rand, a: number, b: number) => a + (b - a) * R()

/** A soft blot of colour: shade under something, a glow, a blush. */
export function soft(g: Ctx, cx: number, cy: number, rx: number, ry: number, c: RGB, a: number, rot = 0) {
  g.save(); g.translate(cx, cy); g.rotate(rot); g.scale(1, ry / rx)
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx)
  gr.addColorStop(0, rgb(c, a)); gr.addColorStop(0.6, rgb(c, a * 0.5)); gr.addColorStop(1, rgb(c, 0))
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore()
}

/** Fill a path as a round form: lit toward the sun, falling to violet shade on the far side. */
function form(g: Ctx, path: () => void, x: number, y: number, r: number, base: RGB, o: { hi?: number; sh?: number; light?: RGB; lx?: number } = {}) {
  const lx = o.lx ?? LIGHT[0]
  path()
  const gr = g.createRadialGradient(x + lx * r * 0.55, y + LIGHT[1] * r * 0.55, r * 0.06, x, y, r * 1.2)
  gr.addColorStop(0, rgb(mix(base, o.light ?? [255, 240, 208], o.hi ?? 0.42)))
  gr.addColorStop(0.42, rgb(base))
  gr.addColorStop(1, rgb(mix(base, VIOLET, o.sh ?? 0.58)))
  g.fillStyle = gr; g.fill()
}
const oval = (g: Ctx, x: number, y: number, rx: number, ry: number, rot = 0) => () => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU) }
/** Paint inside a shape. */
function inside(g: Ctx, path: () => void, f: () => void) { g.save(); path(); g.clip(); f(); g.restore() }
/** An eye: dark, with the sun's glint in it and a pale lid. */
function eye(g: Ctx, x: number, y: number, r: number, iris?: RGB) {
  if (iris) {
    const gr = g.createRadialGradient(x + r * 0.2, y - r * 0.3, r * 0.1, x, y, r)
    gr.addColorStop(0, rgb(mix(iris, [255, 250, 200], 0.5))); gr.addColorStop(0.7, rgb(iris)); gr.addColorStop(1, rgb(mix(iris, [70, 30, 20], 0.6)))
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill()
    g.fillStyle = rgb([16, 10, 14]); g.beginPath(); g.arc(x, y, r * 0.52, 0, TAU); g.fill()
  } else { g.fillStyle = rgb([22, 14, 18]); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill() }
  g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(x + r * 0.32, y - r * 0.36, r * (iris ? 0.2 : 0.3), 0, TAU); g.fill()
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(x - r * 0.3, y + r * 0.32, r * (iris ? 0.1 : 0.14), 0, TAU); g.fill()
}

/** A leaf, painted: darker at the stem, a lit half above the midrib, sun on its upper edge. */
export function paintLeaf(g: Ctx, px: number, py: number, ang: number, L: number, pal: { dark: RGB; mid: RGB; light: RGB; rim: RGB }, tone = 0.8, bend = 0.06) {
  const w = L * 0.24, b = L * bend
  g.save(); g.translate(px, py); g.rotate(ang)
  if (Math.sin(ang) * LIGHT[0] - Math.cos(ang) * LIGHT[1] < 0) g.scale(1, -1)
  const base = mix(pal.dark, pal.mid, Math.min(1, tone * 1.4)), lit = mix(pal.mid, pal.light, Math.min(1, tone * 1.1))
  const shape = () => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.2, -w * 1.08 + b * 0.25, L * 0.66, -w * 0.9 + b, L, b); g.bezierCurveTo(L * 0.7, w * 0.8 + b, L * 0.24, w * 1.02 + b * 0.25, 0, 0); g.closePath() }
  shape()
  const gr = g.createLinearGradient(0, 0, L, b)
  gr.addColorStop(0, rgb(mix(base, pal.dark, 0.45))); gr.addColorStop(0.5, rgb(base)); gr.addColorStop(1, rgb(mix(base, lit, 0.55)))
  g.fillStyle = gr; g.fill()
  inside(g, shape, () => {
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.2, -w * 1.08 + b * 0.25, L * 0.66, -w * 0.9 + b, L, b); g.quadraticCurveTo(L * 0.5, b * 0.35, 0, 0)
    g.fillStyle = rgb(lit, 0.5 + 0.35 * tone); g.fill()
    g.strokeStyle = rgb(mix(pal.rim, lit, 0.35), 0.6); g.lineWidth = Math.max(0.6, L * 0.014); g.lineCap = 'round'
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.5, b * 0.35, L, b); g.stroke()
  })
  g.beginPath(); g.moveTo(L * 0.06, -w * 0.25); g.bezierCurveTo(L * 0.22, -w * 1.04 + b * 0.25, L * 0.66, -w * 0.88 + b, L, b)
  g.strokeStyle = rgb(pal.rim, 0.2 + 0.5 * tone); g.lineWidth = Math.max(0.6, L * 0.016); g.stroke()
  g.restore()
}
const GREEN = { dark: [20, 56, 46], mid: [50, 112, 56], light: [136, 182, 70], rim: [236, 244, 156] }

// ---------- blossoms ----------

export interface Bloom { deep: RGB; mid: RGB; pale: RGB; shade: RGB; heart: RGB }
const bloom = (deep: RGB, mid: RGB, pale: RGB, shade: RGB, heart: RGB = [226, 96, 110]): Bloom => ({ deep, mid, pale, shade, heart })
/**
 * A release keeps the colours of the season it shipped in: winter, spring, summer, autumn (as
 * weather.ts SEASONS), four kinds each. A season's four are close kin (two neighbouring hues, each
 * in a fuller and a paler make), and every season's are pale: blossoms are the quiet lights of the
 * crown, so a tree in bloom reads as one tree, not as confetti.
 */
export const BLOOMS: Bloom[][] = [
  // winter: white with a breath of blue, and blush
  [bloom([170, 186, 226], [232, 238, 250], [255, 255, 255], [112, 122, 178], [120, 150, 214]), bloom([212, 128, 160], [246, 214, 226], [255, 247, 249], [146, 92, 140], [220, 96, 130]), bloom([186, 196, 230], [238, 242, 252], [255, 255, 255], [120, 128, 180], [150, 160, 220]), bloom([222, 150, 176], [250, 226, 234], [255, 250, 251], [150, 100, 146], [226, 110, 140])],
  // spring: pinks
  [bloom([226, 96, 132], [248, 178, 196], [255, 240, 240], [150, 70, 120], [214, 80, 110]), bloom([240, 150, 176], [252, 226, 232], [255, 252, 250], [160, 100, 140], [226, 110, 130]), bloom([232, 120, 150], [250, 200, 212], [255, 244, 244], [156, 84, 128], [220, 90, 116]), bloom([244, 176, 196], [253, 234, 238], [255, 253, 252], [164, 112, 146], [230, 120, 136])],
  // summer: cream and soft yellow
  [bloom([244, 194, 108], [255, 240, 196], [255, 253, 238], [170, 130, 100], [226, 130, 50]), bloom([232, 170, 50], [252, 224, 116], [255, 250, 206], [160, 114, 56], [176, 96, 24]), bloom([240, 206, 140], [255, 246, 214], [255, 254, 244], [172, 140, 110], [226, 140, 60]), bloom([236, 182, 80], [253, 230, 140], [255, 251, 214], [164, 122, 64], [186, 104, 30])],
  // autumn: ivory and apricot, pale against the turned leaves
  [bloom([226, 190, 150], [252, 240, 222], [255, 253, 246], [160, 124, 110], [190, 110, 50]), bloom([240, 176, 130], [252, 220, 190], [255, 244, 230], [160, 104, 88], [170, 84, 40]), bloom([230, 200, 166], [253, 244, 230], [255, 254, 248], [164, 130, 116], [196, 116, 56]), bloom([244, 190, 150], [253, 226, 200], [255, 247, 235], [164, 112, 94], [176, 90, 44])],
]

/** One five-petal blossom of radius r. */
export function paintBlossom(g: Ctx, cx: number, cy: number, r: number, rot: number, B: Bloom, R: Rand) {
  for (let i = 0; i < 5; i++) {
    const a = rot + ([0, 2, 4, 1, 3][i] * TAU) / 5
    g.save(); g.translate(cx, cy); g.rotate(a)
    const k = rr(R, 0.9, 1.08)
    const petal = () => { g.beginPath(); g.moveTo(r * 0.1, 0); g.bezierCurveTo(r * 0.25, -r * 0.6 * k, r * 0.95, -r * 0.66 * k, r * 1.02 * k, -r * 0.1); g.quadraticCurveTo(r * 0.9 * k, 0, r * 1.02 * k, r * 0.1); g.bezierCurveTo(r * 0.95, r * 0.66 * k, r * 0.25, r * 0.6 * k, r * 0.1, 0) }
    petal()
    const gr = g.createLinearGradient(0, 0, r, 0); gr.addColorStop(0, rgb(B.deep)); gr.addColorStop(0.4, rgb(B.mid)); gr.addColorStop(1, rgb(B.pale))
    g.fillStyle = gr; g.fill()
    // the side turned from the sun
    const sh = Math.sin(a) * LIGHT[0] - Math.cos(a) * LIGHT[1] < 0 ? 1 : -1
    inside(g, petal, () => {
      g.beginPath(); g.ellipse(r * 0.6, sh * r * 0.42, r * 0.6, r * 0.3, 0, 0, TAU); g.fillStyle = rgb(B.shade, 0.24); g.fill()
      g.strokeStyle = rgb(B.deep, 0.3); g.lineWidth = Math.max(0.4, r * 0.025); g.lineCap = 'round'
      for (const q of [-0.2, 0, 0.2]) { g.beginPath(); g.moveTo(r * 0.15, 0); g.quadraticCurveTo(r * 0.5, q * r, r * 0.85, q * r * 1.6); g.stroke() }
    })
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(0.4, r * 0.035); g.lineCap = 'round'
    g.beginPath(); g.moveTo(r * 0.5, -sh * r * 0.52 * k); g.quadraticCurveTo(r * 0.92, -sh * r * 0.56 * k, r * 1.0 * k, -sh * r * 0.12); g.stroke()
    g.restore()
  }
  soft(g, cx, cy, r * 0.34, r * 0.34, B.heart, 0.75)
  for (let i = 0; i < 9; i++) {
    const a = rr(R, 0, TAU), d = r * rr(R, 0.14, 0.34), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.strokeStyle = 'rgba(255,236,190,.8)'; g.lineWidth = Math.max(0.4, r * 0.03); g.stroke()
    g.beginPath(); g.arc(x, y, r * 0.055, 0, TAU); g.fillStyle = rgb([250, 200, 70]); g.fill()
  }
}
function paintBud(g: Ctx, cx: number, cy: number, r: number, a: number, B: Bloom) {
  g.save(); g.translate(cx, cy); g.rotate(a)
  g.beginPath(); g.ellipse(r * 0.6, 0, r * 0.62, r * 0.42, 0, 0, TAU)
  const gr = g.createLinearGradient(0, -r * 0.4, 0, r * 0.4); gr.addColorStop(0, rgb(B.pale)); gr.addColorStop(1, rgb(B.deep)); g.fillStyle = gr; g.fill()
  g.beginPath(); g.moveTo(-r * 0.1, 0); g.quadraticCurveTo(r * 0.3, -r * 0.5, r * 0.7, -r * 0.2); g.quadraticCurveTo(r * 0.3, 0, r * 0.7, r * 0.2); g.quadraticCurveTo(r * 0.3, r * 0.5, -r * 0.1, 0)
  g.fillStyle = rgb(mix(GREEN.mid, GREEN.light, 0.3)); g.fill()
  g.restore()
}
/** How far a spray reaches from the point on the twig it grows from, in blossom radii: left, right, up, down. */
export const SPRAY_BOX = { l: 3.0, r: 3.0, u: 3.4, d: 0.9 }
/** A release in bloom: two or three blossoms on short stems from one point of the twig, and a bud. `v` picks how full it is. */
export function paintSpray(g: Ctx, r: number, v: number, B: Bloom, R: Rand) {
  const lean = rr(R, -0.25, 0.25), c = Math.cos(lean), s = Math.sin(lean)
  const all: number[][] = [[0, 0, 1], [rr(R, 0.9, 1.4), rr(R, -0.8, -0.3), rr(R, 0.75, 0.9)], [rr(R, -1.3, -0.8), rr(R, -0.9, -0.2), rr(R, 0.7, 0.85)]]
  const heads = v % 4 === 3 ? [all[0]] : v % 4 === 1 ? [all[0], all[1]] : all
  for (const h of heads) { h.push((h[0] * c - h[1] * s) * r * 1.15, (h[0] * s + h[1] * c) * r * 1.15 - r * 0.85) }
  // their shade on the leaves behind, then the stems
  for (const h of heads) soft(g, h[3] - r * 0.3 * h[2], h[4] + r * 0.4 * h[2], r * 1.5 * h[2], r * 1.3 * h[2], [10, 30, 34], 0.34)
  g.lineCap = 'round'
  for (const h of heads) {
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(h[3] / 2 + r * 0.2, -r * 0.2, h[3], h[4])
    g.strokeStyle = rgb(mix(GREEN.mid, [110, 79, 58], 0.4)); g.lineWidth = Math.max(0.8, r * 0.08); g.stroke()
    g.strokeStyle = rgb(mix(GREEN.light, WARM, 0.3), 0.5); g.lineWidth = Math.max(0.4, r * 0.03); g.stroke()
  }
  const last = heads[heads.length - 1]
  const bx = heads.length === 1 ? r * 1.2 : last[3] - r * 0.9, by = heads.length === 1 ? -r * 1.5 : last[4] + r * 0.3
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(bx * 0.4, by * 0.3, bx, by); g.strokeStyle = rgb(mix(GREEN.mid, [110, 79, 58], 0.4)); g.lineWidth = Math.max(0.6, r * 0.06); g.stroke()
  paintBud(g, bx, by, r * 0.5, heads.length === 1 ? rr(R, -1.2, -0.6) : rr(R, 2.6, 3.6), B)
  for (let i = heads.length - 1; i >= 0; i--) paintBlossom(g, heads[i][3], heads[i][4], r * heads[i][2], rr(R, 0, 6), B, R)
}

/** How far a set blossom reaches from its point on the twig, in blossom radii. */
export const SET_BOX = { l: 1.7, r: 1.7, u: 2.0, d: 0.3 }
/** What a blossom leaves when it is over, by season: [deep, pale]. Small and muted: a release that shipped a while ago. */
const HIPS: [RGB, RGB][] = [[[142, 62, 70], [222, 160, 160]], [[112, 140, 72], [190, 208, 132]], [[184, 128, 58], [240, 204, 136]], [[134, 58, 50], [216, 138, 104]]]
/** A blossom that has set: two or three small hips on their stems, where the spray was (season s, blossom radius r). */
export function paintSet(g: Ctx, r: number, s: number, R: Rand) {
  const [deep, pale] = HIPS[s % 4]
  const n = R() < 0.5 ? 3 : 2
  g.lineCap = 'round'
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.72 + rr(R, -0.15, 0.15), L = r * rr(R, 0.85, 1.3)
    const x = Math.cos(a) * L, y = Math.sin(a) * L, rb = r * rr(R, 0.27, 0.36)
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(x * 0.4 + r * 0.1, y * 0.5, x, y)
    g.strokeStyle = rgb(mix(GREEN.mid, [110, 79, 58], 0.55)); g.lineWidth = Math.max(0.7, r * 0.07); g.stroke()
    const gr = g.createRadialGradient(x + rb * 0.35, y - rb * 0.4, rb * 0.1, x, y, rb * 1.1)
    gr.addColorStop(0, rgb(pale)); gr.addColorStop(0.55, rgb(deep)); gr.addColorStop(1, rgb(mix(deep, VIOLET, 0.45)))
    g.beginPath(); g.arc(x, y, rb, 0, TAU); g.fillStyle = gr; g.fill()
    // the dried tip of the flower it was
    g.beginPath(); g.arc(x + Math.cos(a) * rb * 0.95, y + Math.sin(a) * rb * 0.95, rb * 0.17, 0, TAU); g.fillStyle = rgb([70, 48, 40]); g.fill()
  }
}

// ---------- the golden fruit ----------

/** The busiest day: a golden fruit of radius r hanging from (0, 0) on its stalk, with a leaf. */
export function paintFruit(g: Ctx, r: number) {
  const cy = r * 1.55
  // stalk and leaf
  g.lineCap = 'round'
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * 0.22, r * 0.3, r * 0.04, cy - r * 0.86)
  g.strokeStyle = rgb([72, 48, 40]); g.lineWidth = r * 0.13; g.stroke()
  g.strokeStyle = rgb([190, 150, 100], 0.7); g.lineWidth = r * 0.04; g.stroke()
  paintLeaf(g, r * 0.1, r * 0.12, -0.25, r * 1.25, GREEN, 0.95, 0.1)
  // the fruit: a little wider at the shoulder, like an apple
  const body = () => { g.beginPath(); g.moveTo(0, cy - r * 0.84); g.bezierCurveTo(r * 0.5, cy - r * 1.12, r * 1.12, cy - r * 0.7, r * 1.02, cy + r * 0.05); g.bezierCurveTo(r * 0.95, cy + r * 0.72, r * 0.45, cy + r * 1.02, 0, cy + r * 0.94); g.bezierCurveTo(-r * 0.45, cy + r * 1.02, -r * 0.95, cy + r * 0.72, -r * 1.02, cy + r * 0.05); g.bezierCurveTo(-r * 1.12, cy - r * 0.7, -r * 0.5, cy - r * 1.12, 0, cy - r * 0.84); g.closePath() }
  body()
  const gr = g.createRadialGradient(r * 0.42, cy - r * 0.46, r * 0.05, 0, cy, r * 1.2)
  gr.addColorStop(0, rgb([255, 250, 206])); gr.addColorStop(0.22, rgb([255, 222, 96])); gr.addColorStop(0.6, rgb([244, 168, 28])); gr.addColorStop(1, rgb([170, 84, 30]))
  g.fillStyle = gr; g.fill()
  inside(g, body, () => {
    // shade under and behind, a blush, and the sky bounced into the dark side
    const sh = g.createLinearGradient(r * 0.5, cy - r * 0.8, -r * 0.7, cy + r * 0.9); sh.addColorStop(0, rgb(VIOLET, 0)); sh.addColorStop(0.6, rgb(VIOLET, 0.08)); sh.addColorStop(1, rgb(VIOLET, 0.5)); g.fillStyle = sh; g.fillRect(-r * 2, cy - r * 2, r * 4, r * 4)
    soft(g, -r * 0.2, cy + r * 0.2, r * 0.8, r * 0.7, [236, 110, 40], 0.3)
    g.beginPath(); g.ellipse(-r * 0.1, cy + r * 0.1, r * 0.96, r * 0.92, 0, 1.9, 3.3); g.strokeStyle = 'rgba(150,170,230,.4)'; g.lineWidth = r * 0.09; g.stroke()
    // the dimple the stalk sits in
    soft(g, 0, cy - r * 0.86, r * 0.34, r * 0.16, [120, 60, 30], 0.6)
    // freckles
    g.fillStyle = 'rgba(255,246,200,.45)'
    for (const [x, y] of [[-0.3, -0.2], [0.1, 0.35], [-0.5, 0.3], [0.55, 0.1], [0.2, -0.1], [-0.1, 0.6]]) { g.beginPath(); g.arc(x * r, cy + y * r, r * 0.025, 0, TAU); g.fill() }
  })
  // the sun on it
  g.beginPath(); g.ellipse(r * 0.46, cy - r * 0.5, r * 0.2, r * 0.12, -0.6, 0, TAU); g.fillStyle = 'rgba(255,255,255,.75)'; g.fill()
  g.beginPath(); g.ellipse(0, cy, r * 1.0, r * 0.96, 0, -1.25, 0.1); g.strokeStyle = rgb(WARM, 0.75); g.lineWidth = r * 0.05; g.stroke()
}

// ---------- birds ----------

export interface BirdCoat { back: RGB; backD: RGB; breast: RGB; breastL: RGB; belly: RGB }
/** A bird's colours from the one colour that stands for it: that colour on the breast, a darker kin of it on the back. */
export function coatOf(color: string, dim = 0): BirdCoat {
  const c = hexRGB(color), dusk: RGB = [40, 35, 60]
  const d = (x: RGB) => mix(x, dusk, dim)
  return { back: d(mix(mix(c, [0, 0, 0], 0.4), [104, 88, 74], 0.42)), backD: d(mix(mix(c, [0, 0, 0], 0.66), [52, 42, 48], 0.5)), breast: d(c), breastL: d(mix(c, [255, 236, 190], 0.4)), belly: d(mix([242, 228, 204], c, 0.1)) }
}
/** A bird's reach from the spot its feet hold, in units of its size S: left, right, up, down (facing right). */
export const BIRD_BOX = { l: 1.08, r: 0.84, u: 1.1, d: 0.1 }
/**
 * A small songbird, S across its body, feet at (0, 0), facing right (`dir` 1) or left (-1).
 * Perched (wing folded, toes gripping), or flying with its wing at `flap` (-1 down .. 1 up).
 */
export function paintBird(g: Ctx, S: number, coat: BirdCoat, dir: number, R: Rand, flap: number | null = null, dim = 0) {
  g.save(); g.scale(dir * S, S); g.translate(-0.05, -0.47)
  const lx = dir // the sun is to the right on screen: toward the beak or the tail
  const dark: RGB = [40, 30, 34], lite = 1 - dim
  g.lineCap = 'round'; g.lineJoin = 'round'
  // legs and toes, gripping; tucked back in flight
  g.strokeStyle = rgb(mix([86, 56, 46], [40, 35, 60], dim)); g.lineWidth = 0.024
  if (flap === null) for (const x of [-0.04, 0.1]) {
    g.beginPath(); g.moveTo(x, 0.26); g.lineTo(x + 0.02, 0.43); g.stroke()
    for (const t of [-0.07, 0, 0.07]) { g.beginPath(); g.moveTo(x + 0.02, 0.43); g.quadraticCurveTo(x + 0.02 + t, 0.44, x + 0.02 + t * 1.3, 0.47); g.stroke() }
  } else for (const x of [-0.06, 0.06]) { g.beginPath(); g.moveTo(x, 0.27); g.lineTo(x - 0.16, 0.34); g.stroke() }
  // tail
  g.beginPath(); g.moveTo(-0.4, -0.02); g.lineTo(-0.98, 0.2); g.lineTo(-0.95, 0.3); g.lineTo(-0.36, 0.2); g.closePath()
  let gr = g.createLinearGradient(-0.4, 0, -0.95, 0.25); gr.addColorStop(0, rgb(coat.back)); gr.addColorStop(1, rgb(coat.backD)); g.fillStyle = gr; g.fill()
  g.strokeStyle = rgb(dark, 0.5); g.lineWidth = 0.012
  for (const q of [0.3, 0.6]) { g.beginPath(); g.moveTo(-0.4, 0.02 + q * 0.16); g.lineTo(-0.96, 0.2 + q * 0.1); g.stroke() }
  // body and head, one shape
  const body = () => { g.beginPath(); g.moveTo(-0.46, 0.0); g.bezierCurveTo(-0.3, -0.3, 0.0, -0.36, 0.2, -0.33); g.bezierCurveTo(0.22, -0.55, 0.56, -0.58, 0.6, -0.34); g.bezierCurveTo(0.66, -0.05, 0.42, 0.3, 0.1, 0.32); g.bezierCurveTo(-0.2, 0.34, -0.42, 0.2, -0.46, 0.0); g.closePath() }
  body(); g.fillStyle = rgb(coat.belly); g.fill()
  inside(g, body, () => {
    // breast: warm, fading into the belly
    gr = g.createRadialGradient(0.42, -0.1, 0.02, 0.36, -0.05, 0.42); gr.addColorStop(0, rgb(coat.breastL)); gr.addColorStop(0.6, rgb(coat.breast)); gr.addColorStop(1, rgb(coat.breast, 0)); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2)
    // back and cap
    g.beginPath(); g.moveTo(-0.6, 0.1); g.bezierCurveTo(-0.3, -0.5, 0.2, -0.7, 0.62, -0.5); g.lineTo(0.5, -0.4); g.bezierCurveTo(0.3, -0.36, 0.2, -0.2, 0.05, -0.1); g.bezierCurveTo(-0.2, 0.0, -0.4, 0.1, -0.6, 0.2); g.closePath()
    gr = g.createLinearGradient(0, -0.6, 0, 0.1); gr.addColorStop(0, rgb(mix(coat.back, [214, 186, 140], 0.42 * lite))); gr.addColorStop(1, rgb(coat.back)); g.fillStyle = gr; g.fill()
    // soft feathering on the breast
    g.strokeStyle = rgb(coat.breastL, 0.4); g.lineWidth = 0.012
    for (let i = 0; i < 26; i++) { const fx = rr(R, 0.12, 0.56), fy = rr(R, -0.22, 0.24); g.beginPath(); g.moveTo(fx, fy); g.quadraticCurveTo(fx - 0.02, fy + 0.04, fx - 0.05, fy + 0.06); g.stroke() }
    // round form: shade underneath and on the side away from the sun
    gr = g.createLinearGradient(0.35 * lx, -0.5, -0.25 * lx, 0.4); gr.addColorStop(0, 'rgba(40,20,60,0)'); gr.addColorStop(0.55, 'rgba(40,20,60,0.08)'); gr.addColorStop(1, 'rgba(40,20,60,0.5)'); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2)
  })
  // wing: folded along the body, or spread and beating
  if (flap === null) {
    g.beginPath(); g.moveTo(0.14, -0.16); g.bezierCurveTo(-0.05, -0.3, -0.4, -0.12, -0.62, 0.1); g.bezierCurveTo(-0.4, 0.14, -0.1, 0.16, 0.1, 0.02); g.closePath()
    gr = g.createLinearGradient(0.1, -0.2, -0.5, 0.12); gr.addColorStop(0, rgb(mix(coat.back, coat.backD, 0.2))); gr.addColorStop(1, rgb(coat.backD)); g.fillStyle = gr; g.fill()
    g.strokeStyle = rgb(mix(coat.back, [226, 200, 160], 0.6), 0.55); g.lineWidth = 0.012
    for (const q of [0, 1, 2, 3]) { g.beginPath(); g.moveTo(0.06 - q * 0.08, -0.12 + q * 0.035); g.quadraticCurveTo(-0.2 - q * 0.06, -0.06 + q * 0.03, -0.5 - q * 0.03, 0.09 + q * 0.008); g.stroke() }
    g.beginPath(); g.moveTo(0.14, -0.16); g.bezierCurveTo(-0.05, -0.3, -0.4, -0.12, -0.62, 0.1); g.strokeStyle = rgb(WARM, 0.55 * lite); g.lineWidth = 0.014; g.stroke()
  } else {
    // (up and back on the upstroke, down and back on the downstroke)
    g.save(); g.translate(0.02, -0.16); g.rotate(Math.PI + flap * 1.05)
    // five long feathers fanned from the shoulder, the longest leading
    for (let i = 4; i >= 0; i--) {
      const a = (i - 1.4) * 0.2 * (flap >= 0 ? -1 : 1), L = 0.78 - i * 0.07
      g.save(); g.rotate(a)
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.3, -0.1, L * 0.8, -0.09, L, 0); g.bezierCurveTo(L * 0.8, 0.07, L * 0.3, 0.08, 0, 0); g.closePath()
      gr = g.createLinearGradient(0, 0, L, 0); gr.addColorStop(0, rgb(coat.back)); gr.addColorStop(1, rgb(i % 2 ? coat.backD : mix(coat.backD, coat.back, 0.4))); g.fillStyle = gr; g.fill()
      g.beginPath(); g.moveTo(L * 0.1, -0.02); g.quadraticCurveTo(L * 0.6, -0.08, L, 0); g.strokeStyle = rgb(WARM, 0.4 * lite); g.lineWidth = 0.012; g.stroke()
      g.restore()
    }
    g.restore()
  }
  // sun along the head and back
  g.beginPath(); g.moveTo(-0.3, -0.2); g.bezierCurveTo(-0.1, -0.34, 0.1, -0.36, 0.21, -0.34); g.bezierCurveTo(0.24, -0.54, 0.5, -0.57, 0.58, -0.4); g.strokeStyle = rgb(WARM, 0.75 * lite); g.lineWidth = 0.018; g.stroke()
  // beak
  g.beginPath(); g.moveTo(0.585, -0.4); g.lineTo(0.74, -0.345); g.lineTo(0.585, -0.3); g.closePath(); g.fillStyle = rgb([60, 50, 50]); g.fill()
  g.beginPath(); g.moveTo(0.585, -0.4); g.lineTo(0.74, -0.345); g.lineTo(0.6, -0.36); g.closePath(); g.fillStyle = rgb(mix([170, 146, 120], [40, 35, 60], dim)); g.fill()
  // eye
  g.beginPath(); g.arc(0.45, -0.4, 0.04, 0, TAU); g.fillStyle = rgb([24, 16, 20]); g.fill()
  g.beginPath(); g.arc(0.45 + 0.012 * dir, -0.413, 0.013, 0, TAU); g.fillStyle = 'rgba(255,255,255,.95)'; g.fill()
  g.beginPath(); g.arc(0.45, -0.4, 0.052, 0, TAU); g.strokeStyle = rgb([250, 220, 180], 0.5); g.lineWidth = 0.008; g.stroke()
  g.restore()
}

// ---------- critters ----------

/**
 * A critter's picture: `w` by `h` is its size on screen, in CSS pixels, when a leaf clump's radius
 * is 120 px; (`ax`, `ay`) is the point of it that touches the wood, from its centre; `rim` is
 * whether the sun rims its upper-right edge.
 */
export interface Art { w: number; h: number; ax: number; ay: number; rim?: boolean; paint: (g: Ctx, R: Rand) => void }

const FUR: RGB = [190, 106, 54], FUR_D: RGB = [112, 56, 44], FUR_L: RGB = [238, 168, 100], CREAM: RGB = [250, 230, 196]
const STRAW: RGB = [214, 172, 110], TWIG: RGB = [124, 86, 56], TWIG_D: RGB = [58, 38, 40]

function mushroom(cap: RGB, capD: RGB, dots: RGB) {
  return (g: Ctx) => {
    // stem: cream, shaded under the cap and at the foot
    const stem = () => { g.beginPath(); g.moveTo(-6, 30); g.quadraticCurveTo(-8, 8, -5, -4); g.lineTo(5, -4); g.quadraticCurveTo(8, 8, 7, 30); g.quadraticCurveTo(0, 33, -6, 30); g.closePath() }
    stem()
    let gr = g.createLinearGradient(-8, 0, 8, 0); gr.addColorStop(0, rgb([176, 150, 150])); gr.addColorStop(0.55, rgb([246, 236, 214])); gr.addColorStop(1, rgb([255, 250, 232])); g.fillStyle = gr; g.fill()
    inside(g, stem, () => { soft(g, 0, -4, 12, 8, [70, 40, 70], 0.55); soft(g, -2, 30, 10, 5, [60, 50, 60], 0.35) })
    // gills in the cap's shade
    g.beginPath(); g.ellipse(0, -3, 21, 5, 0, 0, TAU); g.fillStyle = rgb(mix(capD, [40, 20, 40], 0.5)); g.fill()
    // cap
    const top = () => { g.beginPath(); g.moveTo(-25, -3); g.bezierCurveTo(-25, -22, -12, -31, 1, -31); g.bezierCurveTo(14, -31, 25, -21, 25, -3); g.quadraticCurveTo(0, 3, -25, -3); g.closePath() }
    top()
    gr = g.createRadialGradient(9, -23, 1, 0, -10, 30); gr.addColorStop(0, rgb(mix(cap, [255, 236, 200], 0.5))); gr.addColorStop(0.4, rgb(cap)); gr.addColorStop(1, rgb(capD)); g.fillStyle = gr; g.fill()
    inside(g, top, () => {
      for (const [x, y, s] of [[-12, -15, 4.2], [6, -23, 3.6], [15, -11, 3], [-2, -9, 2.6], [-19, -6, 2.4], [20, -4, 2]]) { g.beginPath(); g.ellipse(x, y, s, s * 0.72, x * 0.03, 0, TAU); g.fillStyle = rgb(dots, 0.95); g.fill(); g.beginPath(); g.ellipse(x - s * 0.2, y + s * 0.3, s * 0.9, s * 0.5, 0, 0, TAU); g.fillStyle = rgb(capD, 0.18); g.fill() }
      g.beginPath(); g.ellipse(10, -24, 7, 3, -0.4, 0, TAU); g.fillStyle = 'rgba(255,255,255,.4)'; g.fill()
    })
  }
}

export const ART = {
  // a knothole: bark turned round a dark hollow
  hole: { w: 76, h: 92, ax: 0, ay: 0, paint(g) {
    for (let i = 6; i >= 0; i--) { g.beginPath(); g.ellipse(0, 0, 13 + i * 4, 17 + i * 4.7, 0.08, 0, TAU); g.fillStyle = rgb(i % 2 ? [168, 126, 88] : [50, 34, 46], 0.28); g.fill() }
    const gr = g.createRadialGradient(-4, 8, 2, 0, 0, 26); gr.addColorStop(0, rgb([10, 6, 14])); gr.addColorStop(0.75, rgb([26, 16, 26])); gr.addColorStop(1, rgb([64, 42, 44]))
    g.beginPath(); g.ellipse(0, 1, 19, 25, 0.08, 0, TAU); g.fillStyle = gr; g.fill()
    // the sun reaches the far lip of the hollow, and the bark above it
    g.lineCap = 'round'
    g.beginPath(); g.ellipse(0, 1, 18, 24, 0.08, 1.9, 3.5); g.strokeStyle = rgb([214, 164, 110], 0.5); g.lineWidth = 2.2; g.stroke()
    g.beginPath(); g.ellipse(3, -3, 28, 36, 0.08, -1.5, 0.3); g.strokeStyle = rgb(WARM, 0.4); g.lineWidth = 1.8; g.stroke()
  } },
  // a squirrel sitting up, side on, its tail curled up behind it and an acorn in its paws
  squirrel: { w: 132, h: 132, ax: 2, ay: 56, rim: true, paint(g, R) {
    g.lineCap = 'round'
    // tail: a plume rising behind the back and curling away at the top
    const tail = () => { g.beginPath(); g.moveTo(-12, 50); g.bezierCurveTo(-26, 30, -26, -6, -30, -30); g.bezierCurveTo(-32, -46, -44, -52, -54, -46); g.bezierCurveTo(-64, -34, -62, 6, -52, 30); g.bezierCurveTo(-44, 46, -28, 54, -12, 50); g.closePath() }
    form(g, tail, -42, 0, 56, mix(FUR, FUR_D, 0.22), { hi: 0.4 })
    inside(g, tail, () => { for (let i = 0; i < 80; i++) { const u = R(), x = -20 - u * 22 + rr(R, -14, 14), y = 48 - u * 96, a = rr(R, -2.3, -1.1), L = rr(R, 7, 14); g.strokeStyle = rgb(R() < 0.6 ? FUR_L : FUR_D, 0.36); g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L * 0.5 - 2, y + Math.sin(a) * L * 0.5, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke() } })
    // hind foot
    form(g, oval(g, 14, 53, 12, 4.2), 14, 53, 10, mix(FUR, FUR_D, 0.2), { sh: 0.4 })
    // body: haunch, back and chest in one shape
    const body = () => { g.beginPath(); g.moveTo(-16, 50); g.bezierCurveTo(-28, 36, -22, 8, -4, -4); g.bezierCurveTo(4, -10, 14, -12, 20, -6); g.bezierCurveTo(28, 4, 26, 22, 22, 34); g.bezierCurveTo(20, 46, 10, 54, -16, 50); g.closePath() }
    form(g, body, 2, 24, 36, FUR, { hi: 0.36 })
    inside(g, body, () => {
      // pale chest and belly, the round of the haunch
      soft(g, 20, 22, 11, 24, CREAM, 0.95)
      soft(g, -4, 36, 16, 14, FUR_L, 0.35)
      g.beginPath(); g.ellipse(-3, 36, 15, 13, 0.2, 2.4, 5.6); g.strokeStyle = rgb(FUR_D, 0.35); g.lineWidth = 1.2; g.stroke()
      for (let i = 0; i < 26; i++) { const x = rr(R, -22, 8), y = rr(R, 0, 46), L = rr(R, 4, 8); g.strokeStyle = rgb(R() < 0.5 ? FUR_L : FUR_D, 0.25); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x - L * 0.5, y + L); g.stroke() }
    })
    // ears, the far one first
    for (const [x, y, k] of [[10, -34, 0.8], [17, -35, 1]]) { g.beginPath(); g.moveTo(x - 5 * k, y + 8); g.quadraticCurveTo(x - 5 * k, y - 6, x + 1, y - 11 * k); g.quadraticCurveTo(x + 6 * k, y - 2, x + 5 * k, y + 8); g.closePath(); g.fillStyle = rgb(mix(FUR, FUR_D, k < 1 ? 0.5 : 0.15)); g.fill(); if (k === 1) { g.beginPath(); g.ellipse(x + 0.5, y + 1, 2.2, 5.5, 0.1, 0, TAU); g.fillStyle = rgb([232, 160, 150], 0.8); g.fill() } }
    // head, with its muzzle toward the sun
    const head = () => { g.beginPath(); g.moveTo(6, -18); g.bezierCurveTo(6, -32, 26, -36, 34, -26); g.bezierCurveTo(40, -22, 46, -18, 46, -14); g.bezierCurveTo(46, -9, 38, -6, 30, -5); g.bezierCurveTo(18, -3, 6, -6, 6, -18); g.closePath() }
    form(g, head, 24, -20, 22, FUR, { hi: 0.42 })
    inside(g, head, () => { soft(g, 36, -10, 12, 7, CREAM, 0.95); soft(g, 30, -23, 7, 6, CREAM, 0.45) })
    eye(g, 29, -22, 3.6)
    g.beginPath(); g.arc(29, -22, 4.8, 0, TAU); g.strokeStyle = rgb(CREAM, 0.6); g.lineWidth = 0.9; g.stroke()
    g.beginPath(); g.ellipse(45, -14.5, 2.2, 1.9, 0, 0, TAU); g.fillStyle = rgb([70, 40, 44]); g.fill()
    g.strokeStyle = 'rgba(255,246,226,.6)'; g.lineWidth = 0.6
    for (const k of [-0.5, -0.1, 0.3]) { g.beginPath(); g.moveTo(40, -11); g.lineTo(54, -10 + k * 12); g.stroke() }
    // an acorn held to its chest, and the paws that hold it
    form(g, oval(g, 30, 8, 5.4, 6.6, 0.2), 30, 8, 7, [196, 132, 62], { hi: 0.5 })
    g.beginPath(); g.ellipse(30.6, 3.4, 5.8, 3.2, 0.2, Math.PI, TAU); g.fillStyle = rgb([104, 72, 48]); g.fill()
    g.beginPath(); g.moveTo(8, 2); g.quadraticCurveTo(20, 2, 27, 9); g.strokeStyle = rgb(mix(FUR, FUR_D, 0.25)); g.lineWidth = 6; g.stroke()
    form(g, oval(g, 27, 10, 3.6, 3), 27, 10, 3.6, mix(CREAM, FUR_L, 0.4), { sh: 0.3 })
  } },
  // an owl: round, feathered, wide awake
  owl: { w: 116, h: 142, ax: 0, ay: 64, rim: true, paint(g, R) {
    const brown: RGB = [136, 102, 72], brownD: RGB = [78, 56, 50], buff: RGB = [226, 196, 150]
    g.lineCap = 'round'
    // feet on the branch
    g.strokeStyle = rgb([214, 160, 70]); g.lineWidth = 3
    for (const x of [-12, 12]) for (const t of [-5, 0, 5]) { g.beginPath(); g.moveTo(x, 56); g.quadraticCurveTo(x + t * 0.8, 62, x + t * 1.3, 66); g.stroke() }
    // body
    const body = oval(g, 0, 14, 37, 48)
    form(g, body, 0, 14, 46, brown, { hi: 0.3 })
    inside(g, body, () => {
      soft(g, 0, 24, 24, 34, buff, 0.95)
      // breast feathers, in rows
      g.strokeStyle = rgb(brownD, 0.42); g.lineWidth = 1.4
      for (let row = 0; row < 6; row++) for (let i = -2; i <= 2; i++) { const x = i * 9 + (row % 2) * 4.5, y = 2 + row * 9.5; if (Math.abs(x) > 22) continue; g.beginPath(); g.arc(x, y, 4.2, 0.25, Math.PI - 0.25); g.stroke() }
      // wings folded at its sides
      for (const d of [-1, 1]) { g.beginPath(); g.moveTo(d * 20, -22); g.bezierCurveTo(d * 44, -10, d * 44, 40, d * 22, 60); g.bezierCurveTo(d * 30, 30, d * 28, 0, d * 20, -22); g.closePath(); g.fillStyle = rgb(mix(brownD, brown, d > 0 ? 0.45 : 0.1), 0.92); g.fill() }
      g.strokeStyle = rgb(buff, 0.28); g.lineWidth = 1.2
      for (const d of [-1, 1]) for (let q = 0; q < 4; q++) { g.beginPath(); g.moveTo(d * (26 + q * 2.5), -6 + q * 11); g.quadraticCurveTo(d * (33 + q), 8 + q * 11, d * (27 + q), 22 + q * 10); g.stroke() }
    })
    // ear tufts
    for (const d of [-1, 1]) { g.beginPath(); g.moveTo(d * 12, -52); g.quadraticCurveTo(d * 24, -66, d * 34, -70); g.quadraticCurveTo(d * 36, -54, d * 30, -40); g.closePath(); g.fillStyle = rgb(mix(brownD, brown, d > 0 ? 0.5 : 0.15)); g.fill() }
    // head and the two discs of its face
    const head = oval(g, 0, -34, 36, 29)
    form(g, head, 0, -34, 36, mix(brown, [160, 124, 88], 0.4), { hi: 0.34 })
    inside(g, head, () => {
      for (const d of [-1, 1]) {
        const gr = g.createRadialGradient(d * 14, -34, 3, d * 14, -34, 19); gr.addColorStop(0, rgb([255, 246, 226])); gr.addColorStop(0.75, rgb(buff)); gr.addColorStop(1, rgb(mix(buff, brownD, 0.55)))
        g.beginPath(); g.arc(d * 14, -34, 18, 0, TAU); g.fillStyle = gr; g.fill()
        g.strokeStyle = rgb(brownD, 0.22); g.lineWidth = 0.9
        for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + rr(R, -0.1, 0.1); g.beginPath(); g.moveTo(d * 14 + Math.cos(a) * 10, -34 + Math.sin(a) * 10); g.lineTo(d * 14 + Math.cos(a) * 17, -34 + Math.sin(a) * 17); g.stroke() }
      }
      // the brow's shade over the eyes
      soft(g, 0, -50, 34, 12, [50, 30, 50], 0.4)
    })
    eye(g, -14, -34, 9, [246, 176, 40]); eye(g, 14, -34, 9, [246, 176, 40])
    g.beginPath(); g.moveTo(-4, -27); g.quadraticCurveTo(0, -30, 4, -27); g.quadraticCurveTo(2, -19, 0, -16); g.quadraticCurveTo(-2, -19, -4, -27); g.closePath()
    const bk = g.createLinearGradient(-4, -28, 4, -16); bk.addColorStop(0, rgb([150, 100, 60])); bk.addColorStop(0.5, rgb([238, 190, 100])); bk.addColorStop(1, rgb([250, 220, 150])); g.fillStyle = bk; g.fill()
  } },
  // a ladybird, seen from above, walking up the bark (its head leads, to the right)
  ladybug: { w: 26, h: 22, ax: 0, ay: 4, paint(g) {
    g.beginPath(); g.ellipse(7.5, 0, 3.8, 4.2, 0, 0, TAU); g.fillStyle = rgb([26, 20, 26]); g.fill()
    g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(8.6, -2.6, 0.9, 0, TAU); g.arc(8.6, 2.6, 0.9, 0, TAU); g.fill()
    const gr = g.createRadialGradient(2, -4, 0.5, 0, 0, 10); gr.addColorStop(0, rgb([255, 126, 84])); gr.addColorStop(0.5, rgb([216, 44, 36])); gr.addColorStop(1, rgb([118, 20, 36]))
    g.beginPath(); g.ellipse(0, 0, 10, 8.2, 0, 0, TAU); g.fillStyle = gr; g.fill()
    g.strokeStyle = rgb([60, 10, 20], 0.8); g.lineWidth = 0.7; g.beginPath(); g.moveTo(-10, 0); g.lineTo(6, 0); g.stroke()
    for (const [x, y, s] of [[-3, -3.8, 2], [2.5, -4.2, 1.6], [-3, 3.8, 2], [2.5, 4.2, 1.6], [-7, -1.5, 1.2], [-7, 1.5, 1.2]]) { g.beginPath(); g.arc(x, y, s, 0, TAU); g.fillStyle = rgb([24, 14, 22]); g.fill() }
    g.beginPath(); g.ellipse(1.5, -4.5, 4, 1.4, -0.2, 0, TAU); g.fillStyle = 'rgba(255,255,255,.42)'; g.fill()
  } },
  // one side of a butterfly: fore wing and hind wing, hinged at the cell's left edge
  wing: { w: 36, h: 56, ax: -18, ay: 0, paint(g) {
    g.translate(-18, 0)
    const wingOf = (path: () => void, cx: number, cy: number, r: number) => {
      path()
      const gr = g.createRadialGradient(2, cy * 0.3, 1, cx, cy, r); gr.addColorStop(0, rgb([255, 226, 120])); gr.addColorStop(0.45, rgb([250, 160, 50])); gr.addColorStop(0.8, rgb([220, 96, 36])); gr.addColorStop(1, rgb([70, 36, 40])); g.fillStyle = gr; g.fill()
    }
    const hind = () => { g.beginPath(); g.moveTo(0, 2); g.bezierCurveTo(10, 4, 24, 10, 23, 20); g.bezierCurveTo(22, 28, 10, 26, 5, 18); g.bezierCurveTo(2, 12, 0, 6, 0, 2); g.closePath() }
    const fore = () => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(6, -16, 20, -27, 31, -25); g.bezierCurveTo(36, -18, 33, -4, 24, 2); g.bezierCurveTo(14, 7, 4, 5, 0, 0); g.closePath() }
    wingOf(hind, 10, 12, 17); wingOf(fore, 12, -8, 27)
    // veins, and pale spots along the dark margin
    g.strokeStyle = rgb([80, 40, 36], 0.4); g.lineWidth = 0.7; g.lineCap = 'round'
    for (const [x, y] of [[28, -22], [31, -12], [24, 0], [14, -22]]) { g.beginPath(); g.moveTo(1, -1); g.quadraticCurveTo(x * 0.5, y * 0.6 - 2, x, y); g.stroke() }
    for (const [x, y] of [[20, 12], [18, 22], [9, 20]]) { g.beginPath(); g.moveTo(1, 3); g.quadraticCurveTo(x * 0.5, y * 0.5 + 2, x, y); g.stroke() }
    g.fillStyle = 'rgba(255,250,226,.9)'
    for (const [x, y, s] of [[29, -22, 1.3], [32, -15, 1.2], [31, -8, 1.1], [21, 19, 1.1], [15, 23, 1], [26, -25, 1]]) { g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill() }
    g.beginPath(); g.moveTo(2, -3); g.bezierCurveTo(8, -17, 20, -26, 30, -25); g.strokeStyle = rgb(WARM, 0.6); g.lineWidth = 0.9; g.stroke()
  } },
  // and its body between them
  bfbody: { w: 12, h: 40, ax: 0, ay: 0, paint(g) {
    g.strokeStyle = rgb([50, 34, 40], 0.9); g.lineWidth = 0.7; g.lineCap = 'round'
    for (const d of [-1, 1]) { g.beginPath(); g.moveTo(0, -9); g.quadraticCurveTo(d * 2, -15, d * 4.5, -18); g.stroke() }
    form(g, oval(g, 0, 2, 2.3, 11), 0, 2, 9, [70, 48, 50], { hi: 0.3 })
    form(g, oval(g, 0, -9, 2.5, 2.6), 0, -9, 3, [58, 40, 44], { hi: 0.3 })
  } },
  // a nest: the far wall and the dark of the bowl...
  nestb: { w: 132, h: 78, ax: 0, ay: 22, paint(g, R) {
    g.beginPath(); g.ellipse(0, -2, 52, 17, 0, 0, TAU); g.fillStyle = rgb(mix(TWIG_D, [20, 12, 24], 0.4)); g.fill()
    g.lineCap = 'round'
    for (let i = 0; i < 40; i++) { const a = rr(R, Math.PI, TAU), x = Math.cos(a) * rr(R, 44, 54), y = -2 + Math.sin(a) * rr(R, 12, 18); g.strokeStyle = rgb(mix(TWIG, R() < 0.4 ? STRAW : TWIG_D, rr(R, 0.2, 0.8)), 0.9); g.lineWidth = rr(R, 1, 2.2); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + rr(R, -6, 6), y - rr(R, 2, 7), x + rr(R, -16, 16), y + rr(R, -3, 3)); g.stroke() }
  } },
  // ...and the near wall, woven of twigs and straw, which the eggs sit behind
  nest: { w: 132, h: 78, ax: 0, ay: 22, rim: true, paint(g, R) {
    const wall = () => { g.beginPath(); g.moveTo(-54, -2); g.bezierCurveTo(-50, 34, -24, 34, 0, 34); g.bezierCurveTo(24, 34, 50, 34, 54, -2); g.bezierCurveTo(30, 12, -30, 12, -54, -2); g.closePath() }
    wall()
    const gr = g.createLinearGradient(40, -6, -40, 34); gr.addColorStop(0, rgb(mix(TWIG, STRAW, 0.45))); gr.addColorStop(0.5, rgb(TWIG)); gr.addColorStop(1, rgb(mix(TWIG_D, VIOLET, 0.35))); g.fillStyle = gr; g.fill()
    g.lineCap = 'round'
    inside(g, wall, () => {
      for (let i = 0; i < 90; i++) {
        const x = rr(R, -56, 56), y = rr(R, -4, 34), L = rr(R, 14, 34), a = rr(R, -0.5, 0.5) + (x / 56) * 0.5, lit = (x + 56) / 112
        g.strokeStyle = rgb(R() < 0.3 + lit * 0.35 ? mix(STRAW, WARM, lit * 0.5) : R() < 0.5 ? TWIG : TWIG_D, rr(R, 0.5, 0.95)); g.lineWidth = rr(R, 0.9, 2.2)
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L * 0.5, y + Math.sin(a) * L * 0.5 + rr(R, -4, 4), x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke()
      }
    })
    // loose ends
    for (let i = 0; i < 12; i++) { const x = rr(R, -52, 52), y = 4 + (1 - Math.abs(x) / 56) * 10 - rr(R, 0, 6); g.strokeStyle = rgb(R() < 0.5 ? STRAW : TWIG, 0.9); g.lineWidth = rr(R, 0.8, 1.6); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(R, -10, 10), y - rr(R, 4, 12)); g.stroke() }
  } },
  egg: { w: 22, h: 28, ax: 0, ay: 10, paint(g) {
    const shape = () => { g.beginPath(); g.moveTo(0, -12); g.bezierCurveTo(7, -12, 9.5, 0, 9.5, 4); g.bezierCurveTo(9.5, 10, 5, 12.5, 0, 12.5); g.bezierCurveTo(-5, 12.5, -9.5, 10, -9.5, 4); g.bezierCurveTo(-9.5, 0, -7, -12, 0, -12); g.closePath() }
    form(g, shape, 0, 2, 12, [176, 220, 226], { hi: 0.7, sh: 0.5, light: [255, 255, 255] })
    g.fillStyle = rgb([96, 130, 150], 0.6); for (const [x, y, s] of [[3, 3, 0.9], [-3, 7, 0.8], [5, 8, 0.7], [-4, -2, 0.7], [1, -6, 0.6]]) { g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill() }
  } },
  acorn: { w: 22, h: 30, ax: 0, ay: 11, paint(g) {
    form(g, oval(g, 0, 4, 8, 10.5), 0, 4, 11, [196, 132, 62], { hi: 0.5 })
    g.beginPath(); g.ellipse(2.5, 0, 2, 4.5, -0.2, 0, TAU); g.fillStyle = 'rgba(255,244,214,.35)'; g.fill()
    const cap = () => { g.beginPath(); g.moveTo(-9.5, -3); g.bezierCurveTo(-9.5, -12, 9.5, -12, 9.5, -3); g.quadraticCurveTo(0, 0, -9.5, -3); g.closePath() }
    form(g, cap, 0, -6, 10, [112, 78, 50], { hi: 0.4 })
    inside(g, cap, () => { g.strokeStyle = rgb([60, 40, 36], 0.5); g.lineWidth = 0.7; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * 3, -12); g.lineTo(i * 3.6 + 2, 0); g.moveTo(i * 3, -12); g.lineTo(i * 3.6 - 3, 0); g.stroke() } })
    g.strokeStyle = rgb([84, 56, 40]); g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -10); g.lineTo(1, -14); g.stroke()
  } },
  // the swing's seat: a plank, sun on its top and its near edge in shade
  seat: { w: 104, h: 26, ax: 0, ay: -4, paint(g, R) {
    g.beginPath(); g.roundRect(-48, 0, 96, 9, 2); g.fillStyle = rgb(mix([96, 62, 44], VIOLET, 0.35)); g.fill()
    const top = () => { g.beginPath(); g.moveTo(-48, 0); g.lineTo(-44, -7); g.lineTo(46, -7); g.lineTo(48, 0); g.closePath() }
    top()
    const gr = g.createLinearGradient(-48, 0, 48, -7); gr.addColorStop(0, rgb([150, 104, 66])); gr.addColorStop(1, rgb([222, 172, 110])); g.fillStyle = gr; g.fill()
    inside(g, top, () => { g.strokeStyle = rgb([96, 60, 40], 0.35); g.lineWidth = 0.7; for (let i = 0; i < 9; i++) { const y = rr(R, -6.5, -0.5), x = rr(R, -46, 10); g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(R, 20, 50), y + rr(R, -0.6, 0.6)); g.stroke() } })
    g.strokeStyle = rgb(WARM, 0.7); g.lineWidth = 1; g.beginPath(); g.moveTo(-44, -7); g.lineTo(46, -7); g.stroke()
    // the knots the ropes are tied in
    for (const x of [-38, 38]) form(g, oval(g, x, -4, 3.4, 3), x, -4, 3.4, [176, 150, 112], { hi: 0.4 })
  } },
  mushroom: { w: 56, h: 68, ax: 0, ay: 30, rim: true, paint: mushroom([222, 58, 46], [126, 22, 40], [255, 244, 228]) },
  mushroom2: { w: 56, h: 68, ax: 0, ay: 30, rim: true, paint: mushroom([216, 154, 84], [120, 70, 48], [250, 232, 200]) },
  // a hive hanging from its branch: rings of comb, lit from the right
  hive: { w: 92, h: 124, ax: 0, ay: -58, rim: true, paint(g) {
    g.lineCap = 'round'
    g.strokeStyle = rgb([78, 52, 44]); g.lineWidth = 3.4; g.beginPath(); g.moveTo(0, -58); g.lineTo(1, -40); g.stroke()
    const N = 7
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), y = -36 + u * 84, rx = 16 + Math.sin(Math.pow(u, 0.8) * Math.PI) * 24 + (1 - u) * 2, ry = 9.5
      form(g, oval(g, 0, y, rx, ry), 0, y, rx, mix([240, 184, 66], [214, 140, 44], i % 2), { hi: 0.5, sh: 0.62 })
      g.beginPath(); g.ellipse(0, y + ry * 0.75, rx * 0.94, ry * 0.5, 0, 0.15, Math.PI - 0.15); g.strokeStyle = rgb([110, 56, 40], 0.34); g.lineWidth = 1.6; g.stroke()
    }
    // the door, and a sheen
    const gr = g.createRadialGradient(-1, 26, 1, 0, 26, 9); gr.addColorStop(0, rgb([20, 10, 16])); gr.addColorStop(1, rgb([70, 36, 30])); g.beginPath(); g.ellipse(0, 26, 7.5, 6, 0, 0, TAU); g.fillStyle = gr; g.fill()
    g.beginPath(); g.ellipse(14, -12, 5, 12, 0.5, 0, TAU); g.fillStyle = 'rgba(255,250,220,.3)'; g.fill()
  } },
  bee: { w: 22, h: 18, ax: 0, ay: 0, paint(g) {
    for (const d of [-1, 1]) { g.beginPath(); g.ellipse(d * 2.5 - 1, -5, 5.5, 3.2, d * 0.5, 0, TAU); g.fillStyle = 'rgba(232,244,255,.78)'; g.fill() }
    const body = oval(g, 0, 1.5, 7.5, 5)
    form(g, body, 0, 1.5, 8, [246, 196, 50], { hi: 0.5 })
    inside(g, body, () => { g.fillStyle = rgb([40, 26, 26]); g.fillRect(-3.4, -5, 2.4, 12); g.fillRect(1, -5, 2.4, 12) })
    form(g, oval(g, 7.5, 1, 3, 3.1), 7.5, 1, 3, [44, 30, 30], { hi: 0.3 })
  } },
  // a cocoon on its thread: what a butterfly is in winter
  chrysalis: { w: 30, h: 70, ax: 0, ay: -33, rim: true, paint(g) {
    g.strokeStyle = rgb([200, 190, 170], 0.9); g.lineWidth = 1; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -33); g.lineTo(0, -16); g.stroke()
    const shape = () => { g.beginPath(); g.moveTo(-5, -17); g.bezierCurveTo(-14, -8, -11, 16, 0, 32); g.bezierCurveTo(11, 16, 14, -8, 5, -17); g.quadraticCurveTo(0, -20, -5, -17); g.closePath() }
    form(g, shape, 0, 4, 22, [222, 204, 160], { hi: 0.6, sh: 0.5 })
    inside(g, shape, () => {
      g.strokeStyle = rgb([130, 100, 70], 0.4); g.lineWidth = 0.9
      for (const y of [-8, 0, 8, 16, 23]) { const w = 12 - Math.max(0, y) * 0.3; g.beginPath(); g.moveTo(-w, y); g.quadraticCurveTo(0, y + 4, w, y); g.stroke() }
      g.fillStyle = rgb([250, 214, 110], 0.9); for (const [x, y] of [[-3, -11], [1, -12], [4, -10]]) { g.beginPath(); g.arc(x, y, 0.9, 0, TAU); g.fill() }
    })
  } },
  // icicles under a lip of snow
  icicle: { w: 112, h: 104, ax: 0, ay: -44, paint(g) {
    for (const [x, len, w] of [[-34, 40, 7], [-14, 74, 8.5], [6, 54, 8], [26, 34, 6.5], [40, 20, 5]]) {
      const ice = () => { g.beginPath(); g.moveTo(x - w, -40); g.lineTo(x + w, -40); g.quadraticCurveTo(x + w * 0.3, -40 + len * 0.5, x + 0.6, -40 + len); g.quadraticCurveTo(x - w * 0.4, -40 + len * 0.5, x - w, -40); g.closePath() }
      ice()
      const gr = g.createLinearGradient(0, -40, 0, -40 + len); gr.addColorStop(0, 'rgba(226,238,255,.98)'); gr.addColorStop(0.55, 'rgba(138,178,232,.96)'); gr.addColorStop(1, 'rgba(184,216,252,.88)'); g.fillStyle = gr; g.fill()
      inside(g, ice, () => { g.fillStyle = 'rgba(78,108,188,.5)'; g.fillRect(x - w, -40, w * 0.8, len); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x + w * 0.15, -40, w * 0.3, len * 0.8) })
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(x + 0.6, -40 + len - 1.5, 1.1, 0, TAU); g.fill()
    }
    // the snow they hang from: lit on top, blue beneath
    const snow = () => { g.beginPath(); g.moveTo(-50, -40); g.bezierCurveTo(-52, -52, -20, -54, 0, -52); g.bezierCurveTo(22, -54, 54, -52, 50, -40); g.bezierCurveTo(30, -34, -30, -34, -50, -40); g.closePath() }
    snow()
    const sg = g.createLinearGradient(0, -54, 0, -34); sg.addColorStop(0, rgb([255, 255, 255])); sg.addColorStop(0.55, rgb([236, 243, 252])); sg.addColorStop(1, rgb([136, 160, 212])); g.fillStyle = sg; g.fill()
  } },
  // a cobweb fanned out under its branch, beaded with dew, and the spider that spun it
  web: { w: 124, h: 112, ax: 0, ay: -50, paint(g, R) {
    const RAD = 52, a0 = Math.PI * 0.06, a1 = Math.PI * 0.94, N = 8
    const pt = (i: number, k: number) => { const a = a0 + ((a1 - a0) * i) / N; return [Math.cos(a) * RAD * k, -50 + Math.sin(a) * RAD * k * 1.9] as const }
    g.lineCap = 'round'
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 0.9
    for (let i = 0; i <= N; i++) { const [x, y] = pt(i, 1); g.beginPath(); g.moveTo(0, -50); g.lineTo(x, y); g.stroke() }
    g.lineWidth = 0.7
    const dew: number[][] = []
    for (let k = 0.2; k <= 0.97; k += 0.13) {
      g.beginPath()
      for (let i = 0; i <= N; i++) {
        const [x, y] = pt(i, k)
        if (!i) { g.moveTo(x, y); continue }
        const [mx, my] = pt(i - 0.5, k * 0.9)
        g.quadraticCurveTo(mx, my, x, y)
        if (R() < 0.45) dew.push([mx, my, rr(R, 0.7, 1.4)])
      }
      g.strokeStyle = `rgba(255,255,255,${0.5 + k * 0.3})`; g.stroke()
    }
    for (const [x, y, s] of dew) { g.beginPath(); g.arc(x, y, s, 0, TAU); g.fillStyle = 'rgba(236,246,255,.9)'; g.fill(); g.beginPath(); g.arc(x + s * 0.3, y - s * 0.3, s * 0.4, 0, TAU); g.fillStyle = '#fff'; g.fill() }
    // the spider, on a thread of its own
    const sx = 16, sy = 2
    g.strokeStyle = rgb([34, 24, 30]); g.lineWidth = 0.8
    for (const d of [-1, 1]) for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(sx, sy - 1 + i); g.quadraticCurveTo(sx + d * 5, sy - 5 + i * 2.4, sx + d * 8.5, sy - 2.5 + i * 3.2); g.stroke() }
    form(g, oval(g, sx, sy + 1.5, 4, 4.8), sx, sy + 1.5, 5, [52, 36, 44], { hi: 0.35 })
    form(g, oval(g, sx, sy - 4, 2.4, 2.3), sx, sy - 4, 2.5, [44, 30, 38], { hi: 0.35 })
  } },
  // the shade a thing throws on the wood it sits on
  shadow: { w: 64, h: 24, ax: 0, ay: 0, paint(g) { soft(g, 0, 0, 32, 12, [22, 12, 40], 0.75) } },
} satisfies Record<string, Art>

export type ArtKind = keyof typeof ART

/** Sun on the upper-right edge of whatever is painted on `c`, and a breath of shade on its far side. */
export function rimLight(c: HTMLCanvasElement, d: number) {
  const w = c.width, h = c.height
  const t = document.createElement('canvas'); t.width = w; t.height = h
  const x = t.getContext('2d')!
  const edge = (dx: number, dy: number, col: string) => {
    x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h); x.drawImage(c, 0, 0)
    x.globalCompositeOperation = 'destination-out'; x.drawImage(c, dx, dy)
    x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, w, h)
  }
  const g = c.getContext('2d')!
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0)
  // (an edge found on a copy, laid back over the painting only where the painting is)
  g.globalCompositeOperation = 'source-atop'
  edge(LIGHT[0] * d * 3, LIGHT[1] * d * 3, rgb(VIOLET, 0.3)); g.drawImage(t, 0, 0)
  edge(-LIGHT[0] * d, -LIGHT[1] * d, rgb(WARM, 0.8)); g.drawImage(t, 0, 0)
  g.restore()
}

/** The sign at the foot of the tree: a painted board on a post, with the repo's name cut into it. */
export function paintSign(g: Ctx, text: string, R: Rand) {
  // 256 x 160, the post's foot at (128, 160)
  let gr = g.createLinearGradient(118, 0, 138, 0); gr.addColorStop(0, rgb([70, 46, 44])); gr.addColorStop(0.6, rgb([128, 88, 58])); gr.addColorStop(1, rgb([176, 128, 84]))
  g.fillStyle = gr; g.fillRect(119, 70, 18, 90)
  soft(g, 128, 88, 40, 10, [30, 16, 40], 0.5)
  const board = () => { g.beginPath(); g.roundRect(14, 14, 228, 70, 9) }
  board()
  gr = g.createLinearGradient(240, 14, 14, 84); gr.addColorStop(0, rgb([214, 164, 104])); gr.addColorStop(0.5, rgb([176, 126, 78])); gr.addColorStop(1, rgb([112, 74, 60])); g.fillStyle = gr; g.fill()
  inside(g, board, () => {
    g.lineCap = 'round'
    for (let i = 0; i < 26; i++) { const y = rr(R, 16, 82), x = rr(R, 10, 150); g.strokeStyle = rgb(R() < 0.5 ? [236, 190, 130] : [84, 54, 46], rr(R, 0.12, 0.3)); g.lineWidth = rr(R, 0.8, 2); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 30, y + rr(R, -2, 2), x + 60, y + rr(R, -2, 2), x + rr(R, 70, 120), y + rr(R, -1, 1)); g.stroke() }
    soft(g, 30, 88, 120, 22, [40, 20, 60], 0.35)
  })
  g.strokeStyle = rgb(WARM, 0.7); g.lineWidth = 2; g.beginPath(); g.moveTo(24, 15); g.lineTo(232, 15); g.quadraticCurveTo(241, 16, 241, 26); g.stroke()
  for (const x of [26, 230]) { form(g, oval(g, x, 49, 3.2, 3.2), x, 49, 3.2, [120, 110, 110], { hi: 0.6 }) }
  // the name, cut in: dark letters with a lit lower edge
  g.textAlign = 'center'; g.textBaseline = 'middle'
  let size = 34
  g.font = `600 ${size}px Fraunces, Georgia, serif`
  while (g.measureText(text).width > 190 && size > 14) { size -= 2; g.font = `600 ${size}px Fraunces, Georgia, serif` }
  g.fillStyle = 'rgba(255,226,170,.5)'; g.fillText(text, 128.8, 51.2)
  g.fillStyle = rgb([52, 30, 26]); g.fillText(text, 128, 50)
}
