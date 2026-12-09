// Paints the tree as it stands on day `t`, in its meadow. Pure canvas 2D, so it also draws the share card.
import type { TreeModel, Seg, Leaf } from './model'
import { quad } from './model'
import { drawBack, drawFront, drawGround, clamp01, hash, palette, mixc, rgb, type SceneOpts } from './scene'

export interface View { s: number; x0: number; gy: number }

/** Fit the finished tree into a box, ground at `groundFrac` of the height. */
export function fit(m: TreeModel, W: number, H: number, groundFrac = 0.86, top = 0.06): View {
  const w = m.bounds.maxX - m.bounds.minX + 0.12
  const s = Math.min((W * 0.94) / w, (H * (groundFrac - top)) / (m.bounds.maxY + 0.04))
  return { s, x0: W / 2 - s * (m.bounds.minX + m.bounds.maxX) / 2, gy: H * groundFrac }
}
/** Fit a box of tree space (the tree as it stands now) into the screen box, ground fixed. */
export function fitBox(b: { minX: number; maxX: number; maxY: number }, W: number, H: number, groundFrac: number, top: number, xOff = 0): View {
  const w = b.maxX - b.minX + 0.12
  const s = Math.min((W * 0.94) / w, (H * (groundFrac - top)) / (b.maxY + 0.04))
  return { s, x0: xOff + W / 2 - s * (b.minX + b.maxX) / 2, gy: H * groundFrac }
}

/** How big the tree is on each day, for a camera that follows it as it grows. */
export function boundsTimeline(m: TreeModel) {
  const n = Math.max(1, Math.ceil(m.end - m.start) + 3)
  const box = Array.from({ length: n }, () => ({ minX: -0.06, maxX: 0.06, maxY: 0 }))
  const put = (t: number, x0: number, x1: number, y: number) => {
    const i = Math.max(0, Math.min(n - 1, Math.ceil(t - m.start)))
    const b = box[i]; b.minX = Math.min(b.minX, x0); b.maxX = Math.max(b.maxX, x1); b.maxY = Math.max(b.maxY, y)
  }
  for (const s of m.segs) put(s.t1, Math.min(s.x1, s.x2), Math.max(s.x1, s.x2), Math.max(s.y1, s.y2))
  for (const l of m.leaves) put(l.t, l.x - l.r, l.x + l.r, l.y + l.r)
  for (let i = 1; i < n; i++) { const a = box[i - 1], b = box[i]; b.minX = Math.min(a.minX, b.minX); b.maxX = Math.max(a.maxX, b.maxX); b.maxY = Math.max(a.maxY, b.maxY) }
  return (t: number) => {
    const b = box[Math.max(0, Math.min(n - 1, Math.floor(t - m.start)))]
    return { minX: b.minX, maxX: b.maxX, maxY: Math.max(b.maxY, m.trunkAt(t) + 0.03) }
  }
}

// a bark texture, made once: streaks and knots
let barkPat: CanvasPattern | null | undefined
function bark(g: CanvasRenderingContext2D) {
  if (barkPat !== undefined) return barkPat
  try {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256
    const b = c.getContext('2d')!
    for (let i = 0; i < 70; i++) {
      const x = hash(i) * 64, w = 1 + hash(i + 1) * 3
      b.strokeStyle = `rgba(0,0,0,${0.15 + hash(i + 2) * 0.35})`; b.lineWidth = w
      b.beginPath(); b.moveTo(x, -10)
      for (let y = 0; y <= 266; y += 16) b.lineTo(x + Math.sin(y * 0.05 + i) * 3, y)
      b.stroke()
    }
    for (let i = 0; i < 30; i++) { b.strokeStyle = `rgba(255,235,200,${0.08 + hash(i + 9) * 0.12})`; b.lineWidth = 1; const x = hash(i + 5) * 64; b.beginPath(); b.moveTo(x, hash(i + 6) * 256); b.lineTo(x + 1, hash(i + 6) * 256 + 20 + hash(i + 7) * 40); b.stroke() }
    for (let i = 0; i < 5; i++) { b.strokeStyle = 'rgba(0,0,0,.4)'; b.lineWidth = 2; b.beginPath(); b.ellipse(hash(i + 20) * 64, hash(i + 21) * 256, 3, 7, 0, 0, Math.PI * 2); b.stroke() }
    barkPat = g.createPattern(c, 'repeat')
  } catch { barkPat = null }
  return barkPat
}

export const toPx = (v: View, x: number, y: number) => [v.x0 + x * v.s, v.gy - y * v.s] as const
export const toTree = (v: View, px: number, py: number) => [(px - v.x0) / v.s, (v.gy - py) / v.s] as const

function partial(s: Seg, p: number) {
  // the first p of the quadratic curve, as a new quadratic (de Casteljau)
  const cx = s.x1 + (s.cx - s.x1) * p, cy = s.y1 + (s.cy - s.y1) * p
  const ex = quad(s.x1, s.cx, s.x2, p), ey = quad(s.y1, s.cy, s.y2, p)
  return { cx, cy, ex, ey }
}

/** How snowy it is on day t: 1 inside a long quiet stretch, easing in and out over two days. */
export function snowAt(m: TreeModel, t: number) {
  let s = 0
  for (const gp of m.gaps) s = Math.max(s, clamp01((t - gp.t0) / 2) * clamp01((gp.t1 - t) / 2))
  return s
}

const order = new WeakMap<TreeModel, Leaf[]>()
const backToFront = (m: TreeModel) => {
  let o = order.get(m)
  if (!o) { o = [...m.leaves].sort((a, b) => a.light - b.light); order.set(m, o) }
  return o
}

export interface DrawOpts {
  snow?: boolean; time?: number; hover?: { x: number; y: number } | null; background?: boolean
  /** 0..1: the seed falls, lands, then sprouts */ plant?: number
  /** Freeze the wind and the weather (for the share card). */ still?: boolean
  /** Paint the sky and seasons as if it were this day (the card uses a golden evening). */ sceneT?: number
  /** Extra wind, from scrolling fast or a tap on the tree. */ gust?: number
}

export function drawTree(g: CanvasRenderingContext2D, m: TreeModel, t: number, W: number, H: number, v: View, o: DrawOpts = {}) {
  const time = o.time ?? 0
  const st = o.sceneT ?? t
  const still = o.still || o.time === undefined
  const snow = o.snow === false ? 0 : snowAt(m, t)
  const pal = palette(st)
  const scene: SceneOpts = { t: st, time, W, H, gy: v.gy, cx: v.x0, snow, still }
  if (o.background !== false) { drawBack(g, scene); drawGround(g, scene) }

  // wind: the higher up, the more it moves
  const gust = 0.6 + 0.4 * Math.sin(time * 0.45) + 0.25 * Math.sin(time * 1.3) + (o.gust ?? 0) * 3
  const wx = (y: number) => still ? 0 : 0.006 * gust * y * y * Math.sin(time * 1.5 + y * 3.1)
  const P = (x: number, y: number) => toPx(v, x + wx(y), y)
  const dim = pal.dusk * 0.4
  const f = clamp01(st / 366), sunLeft = f < 0.5

  const plant = o.plant ?? 1
  const LAND = 0.28
  const sprout = clamp01((plant - 0.4) / 0.6)
  const ease = 1 - Math.pow(1 - sprout, 3)
  const [bx0, by0] = toPx(v, 0, 0)

  // the planting: a seed falls, lands in a puff of soil, and a sprout pushes up
  if (plant < 1) {
    if (plant < LAND) {
      const k = plant / LAND, y = -30 + (by0 - 6 + 30) * k * k
      const trail = g.createLinearGradient(bx0, y - 120 * k, bx0, y)
      trail.addColorStop(0, 'rgba(255,236,170,0)'); trail.addColorStop(1, 'rgba(255,236,170,.7)')
      g.strokeStyle = trail; g.lineWidth = 4; g.lineCap = 'round'
      g.beginPath(); g.moveTo(bx0, y - 120 * k); g.lineTo(bx0, y); g.stroke()
      seed(g, bx0, y, plant * 20)
    } else {
      const k = clamp01((plant - LAND) / 0.35)
      // soil mound
      g.fillStyle = `rgba(92,62,38,${1 - clamp01((plant - 0.85) / 0.15)})`
      g.beginPath(); g.ellipse(bx0, by0 + 2, 18 * Math.min(1, k * 3), 6, 0, Math.PI, 0); g.fill()
      if (plant < 0.5) seed(g, bx0, by0 - 5, 0.3)
      // dust
      for (let i = 0; i < 14; i++) {
        const a = Math.PI * (1.05 + 0.9 * hash(i + 1)), sp = 30 + 50 * hash(i + 2)
        const x = bx0 + Math.cos(a) * sp * k, y = by0 + Math.sin(a) * sp * k * 0.8 + 60 * k * k
        g.fillStyle = `rgba(120,86,52,${(1 - k) * 0.9})`; g.beginPath(); g.arc(x, y, 2 + 2 * hash(i + 3), 0, Math.PI * 2); g.fill()
      }
      // a ring of light
      const r = clamp01((plant - LAND) / 0.4)
      g.strokeStyle = `rgba(255,240,190,${(1 - r) * 0.8})`; g.lineWidth = 3
      g.beginPath(); g.ellipse(bx0, by0, 20 + r * 160, (20 + r * 160) * 0.3, 0, 0, Math.PI * 2); g.stroke()
    }
  }
  if (sprout <= 0) { if (o.background !== false) drawFront(g, scene); return }

  // trunk: a tapered, shaded column up to today's height, flaring into roots
  const th = m.trunkAt(t) * ease, tw = m.trunkWidth(t) * (0.3 + 0.7 * ease)
  const bendX = (h: number) => 0.025 * Math.sin(h * 5.3) + 0.012 * Math.sin(h * 13.1)
  const halfW = (h: number) => tw * (1 - 0.78 * (h / Math.max(th, 0.001))) + 0.003 + tw * 1.4 * Math.exp(-h / 0.025)
  const barkC = mixc([108, 74, 50], [40, 30, 45], dim)
  const barkLight = mixc(mixc([168, 122, 82], [255, 190, 130], pal.dusk * 0.5), [60, 50, 70], dim * 0.5)
  const barkDark = mixc([66, 44, 30], [25, 20, 35], dim)
  const N = 28
  const left: [number, number][] = [], right: [number, number][] = []
  for (let i = 0; i <= N; i++) {
    const h = (th * i) / N, w = halfW(h)
    left.push(P(bendX(h) - w, h) as [number, number]); right.push(P(bendX(h) + w, h) as [number, number])
  }
  g.beginPath()
  left.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  for (let i = N; i >= 0; i--) g.lineTo(right[i][0], right[i][1])
  g.closePath()
  const gw = halfW(th * 0.3) * v.s
  const shade = g.createLinearGradient(bx0 - gw, 0, bx0 + gw, 0)
  shade.addColorStop(0, rgb(sunLeft ? barkLight : barkDark)); shade.addColorStop(0.45, rgb(barkC)); shade.addColorStop(1, rgb(sunLeft ? barkDark : barkLight))
  g.fillStyle = shade; g.fill()
  // bark grain
  if (tw * v.s > 4) {
    g.save(); g.clip()
    const pat = bark(g)
    if (pat) { pat.setTransform(new DOMMatrix().translate(bx0, by0).scale(Math.max(0.5, tw * v.s / 22), Math.max(0.6, tw * v.s / 18))); g.globalAlpha = 0.55; g.fillStyle = pat; g.fillRect(bx0 - gw * 3, by0 - th * v.s - 20, gw * 6, th * v.s + 40); g.globalAlpha = 1 }
    // rim light from the sun's side
    const rim = g.createLinearGradient(bx0 - gw, 0, bx0 + gw, 0)
    const rc = `rgba(255,${200 - pal.dusk * 40},${140 - pal.dusk * 40},`
    if (sunLeft) { rim.addColorStop(0, rc + '.45)'); rim.addColorStop(0.25, rc + '0)'); rim.addColorStop(1, rc + '0)') } else { rim.addColorStop(0, rc + '0)'); rim.addColorStop(0.75, rc + '0)'); rim.addColorStop(1, rc + '.45)') }
    g.fillStyle = rim; g.fillRect(bx0 - gw * 3, by0 - th * v.s - 20, gw * 6, th * v.s + 40)
    g.strokeStyle = rgb(barkDark, 0.35); g.lineWidth = Math.max(1, tw * v.s * 0.12)
    for (let k = 0; k < 5; k++) {
      const off = (k / 4 - 0.5) * 1.4
      g.beginPath()
      for (let i = 0; i <= N; i++) { const h = (th * i) / N; const [x, y] = P(bendX(h) + off * halfW(h) + 0.002 * Math.sin(h * 40 + k), h); if (i) g.lineTo(x, y); else g.moveTo(x, y) }
      g.stroke()
    }
    g.restore()
  }

  // two baby leaves at the tip, so a sapling looks like one
  {
    const [px, py] = P(bendX(th), th)
    const r = Math.max(6, 0.022 * v.s) * ease
    const c = `hsl(105, 58%, ${46 * (1 - dim)}%)`
    leafShape(g, px - r * 0.85, py - r * 0.3, r, -0.45 - (1 - ease) * 0.8, c)
    leafShape(g, px + r * 0.85, py - r * 0.4, r, Math.PI + 0.55 + (1 - ease) * 0.8, c)
  }

  // branches, growing in over their week
  const snowC = 'rgba(250,252,255,'
  for (const s of m.segs) {
    if (t <= s.t0) continue
    const p = Math.min(1, (t - s.t0) / (s.t1 - s.t0))
    const { cx, cy, ex, ey } = partial(s, p)
    const [ax, ay] = P(s.x1, s.y1), [bx, by] = P(cx, cy), [qx, qy] = P(ex, ey)
    const lw = Math.max(1.2, (s.w1 + (s.w2 - s.w1) * p * 0.5) * v.s)
    g.lineCap = 'round'
    g.strokeStyle = rgb(barkDark); g.lineWidth = lw
    g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(bx, by, qx, qy); g.stroke()
    if (lw > 2.5) {
      g.strokeStyle = rgb(barkC); g.lineWidth = lw * 0.55
      g.beginPath(); g.moveTo(ax, ay - lw * 0.15); g.quadraticCurveTo(bx, by - lw * 0.2, qx, qy - lw * 0.1); g.stroke()
    }
    if (snow > 0.05 && lw > 1.5) {
      g.strokeStyle = snowC + snow * 0.9 + ')'; g.lineWidth = Math.max(1, lw * 0.45)
      g.beginPath(); g.moveTo(ax, ay - lw * 0.45); g.quadraticCurveTo(bx, by - lw * 0.5, qx, qy - lw * 0.4); g.stroke()
    }
  }

  // leaves pop in on their day, darker ones first so the canopy has depth
  const turn = 0.8 * clamp01((st - 262) / 55)
  for (const l of backToFront(m)) {
    if (t < l.t) continue
    const age = t - l.t
    const pop = Math.min(1, age / 1.5)
    const k = pop < 1 ? 1 + 2.7 * Math.pow(pop - 1, 3) + 1.7 * Math.pow(pop - 1, 2) : 1 // ease out, with a little overshoot
    const seedA = hash(l.a * 1000)
    const flutter = still ? 0 : 0.003 * Math.sin(time * 3 + seedA * 30) * l.y
    const [px, py] = P(l.x + flutter, l.y)
    const r = l.r * v.s * Math.max(0, k)
    if (r < 0.4) continue
    let hue = l.hue, sat = 52, li = l.light
    if (seedA < turn) { hue = 8 + hash(l.a * 77) * 40; sat = 72; li = 44 + hash(l.a * 31) * 12 }
    if (snow) { sat *= 1 - snow * 0.6; li += snow * 14 }
    li *= 1 - dim
    leafShape(g, px, py, r, l.a, `hsl(${hue}, ${sat}%, ${li}%)`, r > 4 ? `hsla(${hue}, ${sat}%, ${Math.min(90, li + 22)}%, .55)` : undefined, r > 2.5 ? `hsla(${hue - 8}, ${sat + 10}%, ${Math.min(92, li + 16)}%, .5)` : undefined)
    if (!still && age < 0.9 && seedA < 0.35) sparkle(g, px, py - r, (1 - age / 0.9) * 0.9, r * 1.6)
  }

  // flowers: releases
  for (const fl of m.flowers) {
    if (t < fl.t) continue
    const age = t - fl.t
    const pop = Math.min(1, age / 2)
    const [px, py] = P(fl.x, fl.y)
    const r = Math.max(3.5, 0.012 * v.s) * (pop < 1 ? Math.sin(pop * Math.PI * 0.6) / Math.sin(Math.PI * 0.6) : 1)
    if (age < 1.5 && !still) {
      const gl = g.createRadialGradient(px, py, 0, px, py, r * 4)
      gl.addColorStop(0, `rgba(255,220,240,${0.7 * (1 - age / 1.5)})`); gl.addColorStop(1, 'rgba(255,220,240,0)')
      g.fillStyle = gl; g.beginPath(); g.arc(px, py, r * 4, 0, Math.PI * 2); g.fill()
    }
    const rot = hash(fl.x * 999) * 6
    g.fillStyle = rgb(mixc([255, 214, 230], [120, 90, 140], dim))
    for (let k = 0; k < 5; k++) {
      const a = rot + (k / 5) * Math.PI * 2
      g.beginPath(); g.ellipse(px + Math.cos(a) * r * 0.62, py + Math.sin(a) * r * 0.62, r * 0.62, r * 0.42, a, 0, Math.PI * 2); g.fill()
    }
    g.fillStyle = rgb(mixc([255, 240, 246], [150, 120, 170], dim))
    for (let k = 0; k < 5; k++) { const a = rot + (k / 5) * Math.PI * 2; g.beginPath(); g.arc(px + Math.cos(a) * r * 0.45, py + Math.sin(a) * r * 0.45 - r * 0.08, r * 0.2, 0, Math.PI * 2); g.fill() }
    g.fillStyle = '#ffc93c'; g.beginPath(); g.arc(px, py, r * 0.28, 0, Math.PI * 2); g.fill()
  }

  // the golden fruit: the busiest day
  if (m.fruit && t >= m.fruit.t) {
    const [px, py] = P(m.fruit.x, m.fruit.y)
    const pulse = still ? 1 : 1 + 0.12 * Math.sin(time * 2.4)
    const r = Math.max(7, 0.024 * v.s) * Math.min(1, (t - m.fruit.t) / 2 + 0.2)
    const glow = g.createRadialGradient(px, py, r * 0.3, px, py, r * 3.4 * pulse)
    glow.addColorStop(0, 'rgba(255,215,90,.8)'); glow.addColorStop(1, 'rgba(255,215,90,0)')
    g.fillStyle = glow; g.beginPath(); g.arc(px, py, r * 3.4 * pulse, 0, Math.PI * 2); g.fill()
    g.strokeStyle = '#5a3d22'; g.lineWidth = Math.max(1.5, r * 0.18); g.lineCap = 'round'
    g.beginPath(); g.moveTo(px, py - r * 0.8); g.quadraticCurveTo(px + r * 0.1, py - r * 1.3, px + r * 0.25, py - r * 1.6); g.stroke()
    leafShape(g, px + r * 0.75, py - r * 1.3, r * 0.6, -0.4, '#58a63c')
    const body = g.createRadialGradient(px - r * 0.35, py - r * 0.35, r * 0.1, px, py, r)
    body.addColorStop(0, '#fff3a8'); body.addColorStop(0.35, '#ffcc2e'); body.addColorStop(1, '#e08a0c')
    g.fillStyle = body; g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill()
    if (!still) sparkle(g, px + r * 0.9 * Math.cos(time), py - r * 0.9 * Math.abs(Math.sin(time * 0.7)), 0.6 + 0.4 * Math.sin(time * 3), r * 0.9)
  }

  // birds: arrivals. They fly in, flapping, then settle and bob.
  for (const b of m.birds) {
    if (t < b.t) continue
    const fly = Math.min(1, (t - b.t) / 3)
    const e = 1 - Math.pow(1 - fly, 2)
    const [tx, ty] = P(b.x, b.y)
    const sx = tx + (1 - e) * (b.flip ? -1 : 1) * W * 0.3, sy = ty - (1 - e) * H * 0.25 - Math.sin(e * Math.PI) * H * 0.05
    const r = Math.max(5.5, 0.017 * v.s)
    const flap = fly < 1 ? Math.sin(time * 22 + b.t) : 0
    const bob = !still && fly >= 1 ? Math.abs(Math.sin(time * 1.3 + b.t)) * r * 0.12 : 0
    g.save(); g.translate(sx, sy - bob); if (b.flip) g.scale(-1, 1)
    const c = mixc(hexRGB(b.color), [40, 35, 60], dim)
    g.fillStyle = rgb(c)
    g.beginPath(); g.moveTo(-r * 0.8, -r * 0.8); g.lineTo(-r * 1.8, -r * 1.1); g.lineTo(-r * 1.5, -r * 0.45); g.fill()
    g.beginPath(); g.ellipse(0, -r * 0.7, r, r * 0.72, -0.1, 0, Math.PI * 2); g.fill()
    g.beginPath(); g.arc(r * 0.8, -r * 1.3, r * 0.52, 0, Math.PI * 2); g.fill()
    g.fillStyle = rgb(mixc(c, [255, 255, 255], 0.45))
    g.beginPath(); g.ellipse(r * 0.25, -r * 0.45, r * 0.55, r * 0.38, 0.2, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#f2a33a'; g.beginPath(); g.moveTo(r * 1.25, -r * 1.42); g.lineTo(r * 1.8, -r * 1.25); g.lineTo(r * 1.25, -r * 1.1); g.fill()
    g.fillStyle = '#fff'; g.beginPath(); g.arc(r * 0.98, -r * 1.4, r * 0.17, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#1b1722'; g.beginPath(); g.arc(r * 1.02, -r * 1.4, r * 0.1, 0, Math.PI * 2); g.fill()
    // wing
    g.fillStyle = rgb(mixc(c, [0, 0, 0], 0.25))
    g.save(); g.translate(-r * 0.1, -r * 0.85); g.rotate(-0.3 - flap * 0.9)
    g.beginPath(); g.ellipse(-r * 0.2, -r * 0.1 - Math.max(0, flap) * r * 0.5, r * 0.65, r * 0.32, -0.3, 0, Math.PI * 2); g.fill()
    g.restore()
    if (fly >= 1) { g.strokeStyle = '#5a3d22'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-r * 0.1, -r * 0.05); g.lineTo(-r * 0.1, r * 0.15); g.moveTo(r * 0.25, -r * 0.05); g.lineTo(r * 0.25, r * 0.15); g.stroke() }
    g.restore()
  }

  if (o.background !== false) drawFront(g, scene)
}

function hexRGB(c: string): [number, number, number] { return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number] }

/** A pointed leaf with a midrib. */
function leafShape(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, fill: string, rib?: string, sheen?: string) {
  const c = Math.cos(a), s = Math.sin(a)
  const p = (u: number, w: number) => [x + u * c - w * s, y + u * s + w * c] as const
  const [x0, y0] = p(-r, 0), [x1, y1] = p(r, 0), [ua, va] = p(0, -r * 0.62), [ub, vb] = p(0, r * 0.62)
  g.fillStyle = fill
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(ua, va, x1, y1); g.quadraticCurveTo(ub, vb, x0, y0); g.fill()
  // the half that catches the light
  if (sheen) { g.fillStyle = sheen; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(ua, va, x1, y1); g.closePath(); g.fill() }
  if (rib) { g.strokeStyle = rib; g.lineWidth = Math.max(0.6, r * 0.09); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke() }
}

function sparkle(g: CanvasRenderingContext2D, x: number, y: number, a: number, s: number) {
  if (a <= 0) return
  g.fillStyle = `rgba(255,252,220,${a})`
  g.beginPath()
  g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s * 0.35, y); g.quadraticCurveTo(x, y, x, y + s)
  g.quadraticCurveTo(x, y, x - s * 0.35, y); g.quadraticCurveTo(x, y, x, y - s); g.fill()
}

function seed(g: CanvasRenderingContext2D, x: number, y: number, spin: number) {
  const gl = g.createRadialGradient(x, y, 0, x, y, 26)
  gl.addColorStop(0, 'rgba(255,230,150,.75)'); gl.addColorStop(1, 'rgba(255,230,150,0)')
  g.fillStyle = gl; g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.fill()
  g.save(); g.translate(x, y); g.rotate(Math.sin(spin) * 0.6)
  const b = g.createLinearGradient(-7, -10, 7, 10)
  b.addColorStop(0, '#c08a55'); b.addColorStop(1, '#6e4524')
  g.fillStyle = b; g.beginPath(); g.ellipse(0, 0, 7, 10, 0.3, 0, Math.PI * 2); g.fill()
  g.fillStyle = 'rgba(255,240,210,.6)'; g.beginPath(); g.ellipse(-2, -4, 2, 4, 0.3, 0, Math.PI * 2); g.fill()
  g.restore()
}

/** The view the tree is actually drawn in, for hit tests and effects. The camera view, until the tree scales itself. */
export const treeView = (_m: TreeModel, _t: number, v: View): View => v
