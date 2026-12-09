// Short-lived effects in screen space: petal bursts for releases, sparks for the golden day,
// leaves shaken loose by a tap, lanterns rising at the end of the year.
import { glowSprite, hash } from './scene'

// a release's petals are the colours of its flower, which are the colours of its season
// (rows as weather.ts SEASONS: winter, spring, summer, autumn), and so is the ring
const PETALS = [['#ffffff', '#e1eeff', '#d8424c', '#fbe6ee'], ['#ffd1e3', '#ffe4ef', '#f6a6c8', '#ffffff'], ['#ffab52', '#fff5c4', '#ff7a9c', '#ffdf5e'], ['#e2772e', '#e9a82b', '#b8405a', '#9a78d8']]
const RINGS = ['226,236,255', '255,210,230', '255,214,150', '240,170,110']

interface P { x: number; y: number; vx: number; vy: number; life: number; max: number; kind: 'petal' | 'spark' | 'leaf' | 'lantern' | 'ring'; color: string; rot: number; vr: number; size: number }

export class Fx {
  ps: P[] = []
  flash = 0
  /** How big to draw things, set by the camera: 1 when a leaf clump is about 34 px across its radius. */
  k = 1
  private n = 0
  private r() { return hash(++this.n * 1.618) }

  petals(x: number, y: number, count = 16, season = 1) {
    const cols = PETALS[season] ?? PETALS[1]
    for (let i = 0; i < count; i++) {
      const a = this.r() * Math.PI * 2, sp = (40 + this.r() * 120) * this.k
      this.ps.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60 * this.k, life: 0, max: 1.6 + this.r() * 1.2, kind: 'petal', color: cols[i % 4], rot: this.r() * 6, vr: (this.r() - 0.5) * 10, size: (3 + this.r() * 3) * this.k })
    }
    this.ps.push({ x, y, vx: 0, vy: 0, life: 0, max: 0.8, kind: 'ring', color: RINGS[season] ?? RINGS[1], rot: 0, vr: 0, size: 70 * this.k })
  }
  sparks(x: number, y: number, count = 36, color = '#ffe27a') {
    for (let i = 0; i < count; i++) {
      const a = this.r() * Math.PI * 2, sp = (80 + this.r() * 260) * this.k
      this.ps.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.8 + this.r() * 0.9, kind: 'spark', color, rot: 0, vr: 0, size: (1.5 + this.r() * 2.5) * this.k })
    }
    this.ps.push({ x, y, vx: 0, vy: 0, life: 0, max: 1.1, kind: 'ring', color: '255,220,120', rot: 0, vr: 0, size: 240 * this.k })
  }
  leaf(x: number, y: number, color: string) {
    this.ps.push({ x, y, vx: (this.r() - 0.5) * 60 * this.k, vy: (-20 - this.r() * 30) * this.k, life: 0, max: 3 + this.r() * 2, kind: 'leaf', color, rot: this.r() * 6, vr: (this.r() - 0.5) * 6, size: (5 + this.r() * 3) * this.k })
  }
  lanterns(W: number, H: number, count = 40) {
    for (let i = 0; i < count; i++) {
      this.ps.push({ x: this.r() * W, y: H * (0.75 + this.r() * 0.35), vx: (this.r() - 0.5) * 12, vy: -(18 + this.r() * 30), life: -this.r() * 4, max: 9 + this.r() * 5, kind: 'lantern', color: '255,206,120', rot: this.r() * 6, vr: 0, size: 2 + this.r() * 3 })
    }
  }

  step(dt: number) {
    this.flash = Math.max(0, this.flash - dt * 1.4)
    for (const p of this.ps) {
      p.life += dt
      if (p.life < 0) continue
      if (p.kind === 'petal' || p.kind === 'leaf') { p.vy += 60 * this.k * dt; p.vx *= 1 - dt * 0.8; p.vy = Math.min(p.vy, 70 * this.k); p.x += Math.sin(p.life * 3 + p.rot) * 20 * this.k * dt }
      if (p.kind === 'spark') { p.vx *= 1 - dt * 2.2; p.vy = p.vy * (1 - dt * 2.2) + 40 * dt }
      if (p.kind === 'lantern') p.x += Math.sin(p.life * 0.8 + p.rot) * 10 * dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt
    }
    this.ps = this.ps.filter((p) => p.life < p.max)
  }

  draw(g: CanvasRenderingContext2D, W: number, H: number) {
    for (const p of this.ps) {
      if (p.life < 0) continue
      const k = p.life / p.max, a = Math.min(1, (1 - k) * 2)
      if (p.kind === 'ring') {
        g.strokeStyle = `rgba(${p.color},${(1 - k) * 0.7})`; g.lineWidth = (3 * (1 - k) + 0.5) * Math.min(1.6, this.k)
        g.beginPath(); g.arc(p.x, p.y, p.size * (0.15 + k), 0, Math.PI * 2); g.stroke()
      } else if (p.kind === 'spark') {
        g.fillStyle = p.color; g.globalAlpha = a
        g.beginPath(); g.arc(p.x, p.y, p.size * (1 - k * 0.5), 0, Math.PI * 2); g.fill()
        g.globalAlpha = a * 0.3; g.beginPath(); g.arc(p.x, p.y, p.size * 3, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1
      } else if (p.kind === 'lantern') {
        const fl = 0.7 + 0.3 * Math.sin(p.life * 5 + p.rot)
        const al = Math.min(1, p.life) * Math.min(1, (p.max - p.life) / 2) * fl
        // a stamped glow rather than a fresh gradient for each of forty lanterns every frame
        g.globalAlpha = Math.max(0, Math.min(1, 1.2 * al)); g.drawImage(glowSprite(), p.x - p.size * 6, p.y - p.size * 6, p.size * 12, p.size * 12)
        g.globalAlpha = Math.max(0, Math.min(1, al)); g.fillStyle = 'rgb(255,240,200)'; g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1
      } else {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.abs(Math.sin(p.life * 4 + p.rot)) * 0.8 + 0.2)
        g.globalAlpha = a; g.fillStyle = p.color
        g.beginPath()
        if (p.kind === 'leaf') { g.moveTo(-p.size, 0); g.quadraticCurveTo(0, -p.size * 0.6, p.size, 0); g.quadraticCurveTo(0, p.size * 0.6, -p.size, 0) } else g.ellipse(0, 0, p.size, p.size * 0.6, 0, 0, Math.PI * 2)
        g.fill(); g.restore(); g.globalAlpha = 1
      }
    }
    if (this.flash > 0) { g.fillStyle = `rgba(255,244,210,${this.flash * 0.5})`; g.fillRect(0, 0, W, H) }
  }
}
