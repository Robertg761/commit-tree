// Short-lived effects in screen space: petal bursts for releases, sparks for the golden day,
// leaves shaken loose by a tap, lanterns rising at the end of the year.
// Petals and leaves are the painted ones from bits.ts, the size they are on the tree.
import { LEAF, PETAL, leafBit, moteBit, petalBit, ringBit } from './bits'
import { glowSprite, hash } from './scene'


/** At most this many loose petals in the air at once. */
const PETALS_MAX = 12

interface P { x: number; y: number; vx: number; vy: number; life: number; max: number; kind: 'petal' | 'spark' | 'leaf' | 'lantern' | 'ring'; color: string; rot: number; vr: number; size: number; img?: HTMLCanvasElement }

export class Fx {
  ps: P[] = []
  flash = 0
  /** where the last burst of sparks was: a flash is light from there, not a white screen */
  private fx0 = NaN; private fy0 = NaN
  /** The radius of a leaf clump on screen, in px, set by the camera: everything here is sized from it. */
  cr = 34
  /** How far and fast things fly: 1 at the old far view. Capped, so a burst stays a burst when the camera is close. */
  private get k() { return Math.min(2.6, Math.max(0.8, this.cr / 34)) }
  private n = 0
  private r() { return hash(++this.n * 1.618) }
  /** Seconds since this was made, and when the last release let its petals go. */
  private clock = 0
  private lastBurst = -9
  /** A box on screen (CSS px) that the lanterns don't cross, the finale's words say: over it they fade
   *  out, over a margin of 48 px. Set it to null when there are no words. */
  keepOut: { x0: number; y0: number; x1: number; y1: number } | null = null
  /** The screen, as of the last frame drawn. */
  private W = Infinity
  private H = Infinity

  /** A year with hundreds of releases would snow petals all autumn: a few loose ones at a time, a
   *  breath between bursts, and the ones off screen let go of nothing. */
  petals(x: number, y: number, count = 16, season = 1) {
    if (x < -40 || y < -40 || x > this.W + 40 || y > this.H + 40) return
    // (a scroll past a run of releases lets the petals of one go at a time)
    if (this.clock - this.lastBurst < 0.7) return
    this.lastBurst = this.clock
    let loose = 0
    for (const p of this.ps) if (p.kind === 'petal') loose++
    count = Math.max(0, Math.min(Math.round(count * 0.5), PETALS_MAX - loose))
    const k = this.k, bloom = Math.max(4.2, this.cr / 6)
    for (let i = 0; i < count; i++) {
      const a = this.r() * Math.PI * 2, sp = (40 + this.r() * 120) * k
      // a petal as long as the ones on the blossom it came from
      this.ps.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60 * k, life: 0, max: 1.6 + this.r() * 1.2, kind: 'petal', color: '', img: petalBit(season, i), rot: this.r() * 6, vr: (this.r() - 0.5) * 10, size: Math.max(3.2, (0.3 + this.r() * 0.2) * bloom) })
    }
    // (no ring of light round it: on the painted tree a ring reads as a soap bubble)
  }
  sparks(x: number, y: number, count = 18, color = '255,226,122') {
    const k = this.k
    this.fx0 = x; this.fy0 = y
    for (let i = 0; i < count; i++) {
      const a = this.r() * Math.PI * 2, sp = (50 + this.r() * 130) * k
      this.ps.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.6 + this.r() * 0.7, kind: 'spark', color, rot: 0, vr: 0, size: (1.2 + this.r() * 1.8) * k })
    }
  }
  /** A leaf shaken off the tree, in that leaf's colour (`hsl(h, s%, l%)`) and about its size. */
  leaf(x: number, y: number, color: string) {
    const k = this.k
    this.ps.push({ x, y, vx: (this.r() - 0.5) * 60 * k, vy: (-20 - this.r() * 30) * k, life: 0, max: 3 + this.r() * 2, kind: 'leaf', color, img: leafBit(color), rot: this.r() * 6, vr: (this.r() - 0.5) * 6, size: Math.max(5, (0.24 + this.r() * 0.1) * this.cr) })
  }
  lanterns(W: number, H: number, count = 40) {
    for (let i = 0; i < count; i++) {
      this.ps.push({ x: this.r() * W, y: H * (0.75 + this.r() * 0.35), vx: (this.r() - 0.5) * 12, vy: -(18 + this.r() * 30), life: -this.r() * 4, max: 9 + this.r() * 5, kind: 'lantern', color: '255,206,120', rot: this.r() * 6, vr: 0, size: 2 + this.r() * 3 })
    }
  }

  step(dt: number) {
    const k = this.k
    this.clock += dt
    this.flash = Math.max(0, this.flash - dt * 1.4)
    for (const p of this.ps) {
      p.life += dt
      if (p.life < 0) continue
      if (p.kind === 'petal' || p.kind === 'leaf') { p.vy += 60 * k * dt; p.vx *= 1 - dt * 0.8; p.vy = Math.min(p.vy, 70 * k); p.x += Math.sin(p.life * 3 + p.rot) * 20 * k * dt }
      if (p.kind === 'spark') { p.vx *= 1 - dt * 2.2; p.vy = p.vy * (1 - dt * 2.2) + 40 * dt }
      if (p.kind === 'lantern') p.x += Math.sin(p.life * 0.8 + p.rot) * 10 * dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt
    }
    this.ps = this.ps.filter((p) => p.life < p.max)
  }

  draw(g: CanvasRenderingContext2D, W: number, H: number) {
    this.W = W; this.H = H
    for (const p of this.ps) {
      if (p.life < 0) continue
      const k = p.life / p.max, a = Math.min(1, (1 - k) * 2)
      if (p.kind === 'ring') {
        // a soft ripple of light opening out, not a drawn circle
        const r = p.size * (0.15 + k) * 1.12
        g.globalAlpha = (1 - k) * (1 - k) * 0.6; g.drawImage(ringBit(p.color), p.x - r, p.y - r, r * 2, r * 2); g.globalAlpha = 1
      } else if (p.kind === 'spark') {
        const r = p.size * (1 - k * 0.5) * 3.2
        g.globalAlpha = a; g.drawImage(moteBit(p.color), p.x - r, p.y - r, r * 2, r * 2); g.globalAlpha = 1
      } else if (p.kind === 'lantern') {
        const fl = 0.7 + 0.3 * Math.sin(p.life * 5 + p.rot)
        let al = Math.min(1, p.life) * Math.min(1, (p.max - p.life) / 2) * fl
        const ko = this.keepOut
        if (ko) {
          const dx = Math.max(ko.x0 - p.x, 0, p.x - ko.x1), dy = Math.max(ko.y0 - p.y, 0, p.y - ko.y1), d = Math.hypot(dx, dy) / 48
          if (d < 1) al *= d * d * (3 - 2 * d)
        }
        if (al <= 0.005) continue
        // a stamped glow rather than a fresh gradient for each of forty lanterns every frame
        g.globalAlpha = Math.max(0, Math.min(1, 1.2 * al)); g.drawImage(glowSprite(), p.x - p.size * 6, p.y - p.size * 6, p.size * 12, p.size * 12)
        g.globalAlpha = Math.max(0, Math.min(1, al)); g.fillStyle = 'rgb(255,240,200)'; g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1
      } else if (p.img) {
        // tumbling: it turns its face to us and away, so its width breathes
        const turn = Math.sin(p.life * 4 + p.rot), box = p.kind === 'leaf' ? LEAF : PETAL
        const w = p.size * 2 * (box.w / (p.kind === 'leaf' ? LEAF.len : 42)), h = w * (box.h / box.w)
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, (turn < 0 ? -1 : 1) * (Math.abs(turn) * 0.8 + 0.2))
        g.globalAlpha = a; g.drawImage(p.img, -w / 2, -h / 2, w, h)
        g.restore(); g.globalAlpha = 1
      }
    }
    if (this.flash > 0) {
      // a warm bloom of light around what flashed (the golden fruit), never the whole screen
      const x = Number.isFinite(this.fx0) ? this.fx0 : W / 2, y = Number.isFinite(this.fy0) ? this.fy0 : H / 2
      const r = Math.min(W, H) * (0.09 + 0.06 * (1 - this.flash)), a = 0.4 * this.flash
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, a)
      g.drawImage(glowSprite(), x - r, y - r, r * 2, r * 2)
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
    }
  }
}
