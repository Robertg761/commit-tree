// Paints the tree as it stands on day `t`. Pure canvas 2D, so it also draws the share card.
import type { TreeModel, Seg } from './model'
import { quad } from './model'

export interface View { s: number; x0: number; gy: number }

/** Fit the finished tree into a box, ground at `groundFrac` of the height. */
export function fit(m: TreeModel, W: number, H: number, groundFrac = 0.86, top = 0.06): View {
  const w = m.bounds.maxX - m.bounds.minX + 0.12
  const s = Math.min((W * 0.94) / w, (H * (groundFrac - top)) / (m.bounds.maxY + 0.04))
  return { s, x0: W / 2 - s * (m.bounds.minX + m.bounds.maxX) / 2, gy: H * groundFrac }
}
export const toPx = (v: View, x: number, y: number) => [v.x0 + x * v.s, v.gy - y * v.s] as const
export const toTree = (v: View, px: number, py: number) => [(px - v.x0) / v.s, (v.gy - py) / v.s] as const

// sky through the year: winter blue, spring green, summer blue, autumn gold, December dusk
const SKY: [number, string, string][] = [
  [0, '#b9c8e0', '#e8eef7'], [90, '#bfe6d0', '#f3fbef'], [180, '#8fd0ff', '#e6f6ff'], [270, '#f2c38c', '#fff0dc'], [340, '#9d97cf', '#f1d9e6'], [366, '#9d97cf', '#f1d9e6'],
]
function mix(a: string, b: string, f: number) {
  const p = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
  const x = p(a), y = p(b)
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * f)).join(',')})`
}
function sky(t: number): [string, string] {
  let i = 0
  while (i < SKY.length - 2 && SKY[i + 1][0] <= t) i++
  const [d0, a0, b0] = SKY[i], [d1, a1, b1] = SKY[i + 1]
  const f = Math.max(0, Math.min(1, (t - d0) / (d1 - d0)))
  return [mix(a0, a1, f), mix(b0, b1, f)]
}

function partial(s: Seg, p: number) {
  // the first p of the quadratic curve, as a new quadratic (de Casteljau)
  const cx = s.x1 + (s.cx - s.x1) * p, cy = s.y1 + (s.cy - s.y1) * p
  const ex = quad(s.x1, s.cx, s.x2, p), ey = quad(s.y1, s.cy, s.y2, p)
  return { cx, cy, ex, ey }
}

export interface DrawOpts { snow?: boolean; time?: number; hover?: { x: number; y: number } | null; background?: boolean; /** 0..1: the seed falls, then sprouts */ plant?: number }

export function drawTree(g: CanvasRenderingContext2D, m: TreeModel, t: number, W: number, H: number, v: View, o: DrawOpts = {}) {
  const winter = m.gaps.find((x) => t >= x.t0 && t < x.t1)
  // sky and ground
  if (o.background !== false) {
    const [top, bottom] = sky(t)
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, winter ? mix(top.startsWith('#') ? top : '#b9c8e0', '#9aa3b5', 0.6) : top)
    bg.addColorStop(1, bottom)
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    if (winter) { g.fillStyle = 'rgba(120,130,150,.25)'; g.fillRect(0, 0, W, H) }
    g.fillStyle = winter ? '#e9eef3' : '#7cb45b'
    g.beginPath(); g.ellipse(W / 2, v.gy + H * 0.2, W * 0.75, H * 0.22, 0, 0, Math.PI * 2); g.fill()
    g.fillStyle = winter ? '#d5dde6' : '#6aa24c'
    g.beginPath(); g.ellipse(W / 2, v.gy + H * 0.24, W * 0.6, H * 0.2, 0, 0, Math.PI * 2); g.fill()
  }

  // trunk: a tapered column up to today's height, thicker as commits pile up
  const plant = o.plant ?? 1
  const sprout = Math.max(0, Math.min(1, (plant - 0.35) / 0.65))
  const ease = 1 - Math.pow(1 - sprout, 3)
  const th = m.trunkAt(t) * ease, tw = m.trunkWidth(t) * (0.3 + 0.7 * ease)
  // the seed drops in before anything grows
  if (plant < 0.5) {
    const f = Math.min(1, plant / 0.35)
    const [sx, sy] = toPx(v, 0, 0)
    const yy = sy - (1 - f * f) * H * 0.5
    g.fillStyle = '#8a5a33'; g.beginPath(); g.ellipse(sx, yy - 6, 7, 10, 0.4, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#b07a4c'; g.beginPath(); g.ellipse(sx - 2, yy - 9, 2.5, 4, 0.4, 0, Math.PI * 2); g.fill()
  }
  if (sprout <= 0) return
  const bark = '#6b4a32'
  g.fillStyle = bark
  g.beginPath()
  const N = 24
  const pts: [number, number][] = []
  for (let i = 0; i <= N; i++) { const h = (th * i) / N; pts.push([0.025 * Math.sin(h * 5.3) + 0.012 * Math.sin(h * 13.1), h]) }
  pts.forEach(([x, h], i) => { const w = tw * (1 - 0.8 * (h / Math.max(th, 0.001))) + 0.003; const [px, py] = toPx(v, x - w, h); if (i) g.lineTo(px, py); else g.moveTo(px, py) })
  for (let i = N; i >= 0; i--) { const [x, h] = pts[i]; const w = tw * (1 - 0.8 * (h / Math.max(th, 0.001))) + 0.003; const [px, py] = toPx(v, x + w, h); g.lineTo(px, py) }
  g.closePath(); g.fill()
  // roots
  const [rx, ry] = toPx(v, 0, 0)
  g.strokeStyle = bark; g.lineCap = 'round'
  for (const d of [-1, 1]) { g.lineWidth = Math.max(2, tw * v.s * 0.9); g.beginPath(); g.moveTo(rx, ry - 2); g.quadraticCurveTo(rx + d * tw * v.s * 1.5, ry, rx + d * tw * v.s * 3, ry + tw * v.s * 0.6); g.stroke() }

  // two baby leaves at the tip, so a sapling looks like one
  {
    const [px, py] = toPx(v, 0.025 * Math.sin(th * 5.3) + 0.012 * Math.sin(th * 13.1), th)
    const r = Math.max(5, 0.02 * v.s) * ease
    g.fillStyle = winter ? '#a8b48a' : '#58b043'
    g.beginPath(); g.ellipse(px - r * 0.9, py - r * 0.2, r, r * 0.45, -0.5, 0, Math.PI * 2); g.fill()
    g.beginPath(); g.ellipse(px + r * 0.9, py - r * 0.35, r, r * 0.45, 0.6, 0, Math.PI * 2); g.fill()
  }

  // branches, growing in over their week
  for (const s of m.segs) {
    if (t <= s.t0) continue
    const p = Math.min(1, (t - s.t0) / (s.t1 - s.t0))
    const { cx, cy, ex, ey } = partial(s, p)
    const [ax, ay] = toPx(v, s.x1, s.y1), [bx, by] = toPx(v, cx, cy), [qx, qy] = toPx(v, ex, ey)
    g.strokeStyle = bark; g.lineWidth = Math.max(1, (s.w1 + (s.w2 - s.w1) * p * 0.5) * v.s)
    g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(bx, by, qx, qy); g.stroke()
  }

  // leaves pop in on their day
  for (const l of m.leaves) {
    if (t < l.t) continue
    const pop = Math.min(1, (t - l.t) / 1.5)
    const [px, py] = toPx(v, l.x, l.y)
    const r = l.r * v.s * (pop < 1 ? pop * 1.15 : 1)
    g.fillStyle = winter ? `hsl(${l.hue - 60}, 30%, ${l.light + 10}%)` : `hsl(${l.hue}, 55%, ${l.light}%)`
    g.beginPath(); g.ellipse(px, py, r, r * 0.55, l.a, 0, Math.PI * 2); g.fill()
  }

  // flowers: releases
  for (const f of m.flowers) {
    if (t < f.t) continue
    const pop = Math.min(1, (t - f.t) / 2)
    const [px, py] = toPx(v, f.x, f.y)
    const r = Math.max(3, 0.011 * v.s) * pop
    g.fillStyle = '#ffd1e3'
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.arc(px + Math.cos(a) * r * 0.7, py + Math.sin(a) * r * 0.7, r * 0.55, 0, Math.PI * 2); g.fill() }
    g.fillStyle = '#f59bbd'; g.beginPath(); g.arc(px, py, r * 0.35, 0, Math.PI * 2); g.fill()
  }

  // the golden fruit: the busiest day
  if (m.fruit && t >= m.fruit.t) {
    const [px, py] = toPx(v, m.fruit.x, m.fruit.y)
    const r = Math.max(6, 0.022 * v.s) * Math.min(1, (t - m.fruit.t) / 2 + 0.2)
    const glow = g.createRadialGradient(px, py, r * 0.3, px, py, r * 2.6)
    glow.addColorStop(0, 'rgba(255,215,90,.75)'); glow.addColorStop(1, 'rgba(255,215,90,0)')
    g.fillStyle = glow; g.beginPath(); g.arc(px, py, r * 2.6, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#f4b818'; g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(px - r * 0.35, py - r * 0.35, r * 0.3, 0, Math.PI * 2); g.fill()
    g.strokeStyle = '#5a3d22'; g.lineWidth = Math.max(1.5, r * 0.18); g.beginPath(); g.moveTo(px, py - r); g.lineTo(px + r * 0.2, py - r * 1.5); g.stroke()
  }

  // birds: arrivals
  for (const b of m.birds) {
    if (t < b.t) continue
    const fly = Math.min(1, (t - b.t) / 3)
    const [tx, ty] = toPx(v, b.x, b.y)
    const sx = tx + (1 - fly) * (b.flip ? -1 : 1) * W * 0.25, sy = ty - (1 - fly) * H * 0.2
    const r = Math.max(5, 0.016 * v.s)
    g.save(); g.translate(sx, sy); if (b.flip) g.scale(-1, 1)
    g.fillStyle = b.color
    g.beginPath(); g.ellipse(0, -r * 0.7, r, r * 0.7, 0, 0, Math.PI * 2); g.fill()
    g.beginPath(); g.arc(r * 0.8, -r * 1.25, r * 0.5, 0, Math.PI * 2); g.fill()
    g.beginPath(); g.moveTo(-r * 0.8, -r * 0.8); g.lineTo(-r * 1.7, -r * 1.2); g.lineTo(-r * 1.4, -r * 0.4); g.fill()
    g.fillStyle = '#f2a33a'; g.beginPath(); g.moveTo(r * 1.25, -r * 1.35); g.lineTo(r * 1.75, -r * 1.2); g.lineTo(r * 1.25, -r * 1.05); g.fill()
    g.fillStyle = '#1b1722'; g.beginPath(); g.arc(r * 0.95, -r * 1.35, r * 0.11, 0, Math.PI * 2); g.fill()
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(-r * 0.1, -r * 0.75, r * 0.6, r * 0.32, -0.3, 0, Math.PI * 2); g.fill()
    g.restore()
  }

  // snow in a long quiet stretch
  if (winter && o.snow !== false) {
    const time = o.time ?? 0
    g.fillStyle = 'rgba(255,255,255,.9)'
    for (let i = 0; i < 90; i++) {
      const x = ((i * 97.3 + time * 18 * (1 + (i % 3))) % W + W) % W
      const yy = ((i * 53.7 + time * 40 * (1 + (i % 4) * 0.3)) % H + H) % H
      g.beginPath(); g.arc(x, yy, 1.5 + (i % 3), 0, Math.PI * 2); g.fill()
    }
  }
}
