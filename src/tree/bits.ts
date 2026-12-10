// Small painted things that fly: a loose petal, a leaf off the tree, a mote of light, a snowflake
// close to the lens. Each is painted once into a little canvas and stamped from then on, so a
// burst of forty costs forty stamps and still has a lit side, a shaded side and a vein.
import { BLOOMS, mix, paintLeaf, rgb, type RGB } from './painters'

type Bit = HTMLCanvasElement
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

const hsl = (h: number, s: number, l: number): RGB => {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }
  return [f(0), f(8), f(4)]
}

/** The box a leaf bit is painted in: the leaf runs from its stem at LEAF.x0 to its tip, LEAF.len on. */
export const LEAF = { w: 124, h: 68, x0: 8, len: 108 }
const leaves = new Map<string, Bit>()
/** A single leaf in the colour of a leaf on the tree (`hsl(h, s%, l%)`), stem at the left, tip at the right. */
export function leafBit(color: string): Bit {
  const m = /hsl\(\s*(-?[\d.]+)[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(color)
  const h = m ? Math.round(+m[1] / 8) * 8 : 100, s = m ? +m[2] : 55, l = m ? Math.round(+m[3] / 5) * 5 : 40
  const key = `${h}|${l}`
  let c = leaves.get(key)
  if (c) return c
  if (leaves.size > 60) leaves.clear()
  c = canvas(LEAF.w, LEAF.h)
  const g = c.getContext('2d')!
  // warm colours are autumn: their dark is a wine brown, not a forest green
  const warm = h < 70 || h > 300
  const pal = {
    dark: hsl(h + (warm ? -8 : 16), s * (warm ? 1 : 0.8), l * 0.5),
    mid: hsl(h, s * (warm ? 1.05 : 0.82), l * (warm ? 1 : 0.92)),
    light: hsl(h + (warm ? 8 : -14), s * (warm ? 1.15 : 0.86), Math.min(80, l * 1.2 + 6)),
    rim: mix(hsl(h, 60, 84), [255, 244, 190], 0.5),
  }
  paintLeaf(g, LEAF.x0, LEAF.h / 2, 0, LEAF.len, pal, 0.8, 0.05)
  leaves.set(key, c)
  return c
}

export const PETAL = { w: 48, h: 36 }
const petals: (Bit | undefined)[] = []
/** One loose petal of a season's blossom (rows as weather.ts SEASONS), base at the left, tip at the right. */
export function petalBit(season: number, i: number): Bit {
  const row = BLOOMS[season] ?? BLOOMS[1], id = ((season | 0) & 3) * 4 + (i & 3)
  let c = petals[id]
  if (c) return c
  c = canvas(PETAL.w, PETAL.h)
  const g = c.getContext('2d')!, B = row[i & 3], y = PETAL.h / 2
  const shape = () => { g.beginPath(); g.moveTo(3, y); g.bezierCurveTo(10, y - 15, 40, y - 16, 45, y - 2.5); g.quadraticCurveTo(41.5, y, 45, y + 2.5); g.bezierCurveTo(40, y + 16, 10, y + 15, 3, y); g.closePath() }
  shape()
  const gr = g.createLinearGradient(3, 0, 45, 0)
  gr.addColorStop(0, rgb(B.deep)); gr.addColorStop(0.42, rgb(B.mid)); gr.addColorStop(1, rgb(B.pale))
  g.fillStyle = gr; g.fill()
  g.save(); shape(); g.clip()
  // the half turned from the light, and three faint veins
  g.beginPath(); g.ellipse(28, y + 10, 26, 8, 0, 0, Math.PI * 2); g.fillStyle = rgb(B.shade, 0.3); g.fill()
  g.strokeStyle = rgb(B.deep, 0.32); g.lineWidth = 1; g.lineCap = 'round'
  for (const q of [-0.22, 0, 0.22]) { g.beginPath(); g.moveTo(6, y); g.quadraticCurveTo(24, y + q * 20, 40, y + q * 34); g.stroke() }
  g.restore()
  g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5; g.lineCap = 'round'
  g.beginPath(); g.moveTo(20, y - 11.5); g.quadraticCurveTo(38, y - 13, 44, y - 3.5); g.stroke()
  petals[id] = c
  return c
}

const rings = new Map<string, Bit>()
/** A soft ring of light in the colour `r,g,b`: the ripple around a release or the golden day. */
export function ringBit(color: string): Bit {
  let c = rings.get(color)
  if (c) return c
  c = canvas(128, 128)
  const g = c.getContext('2d')!, gr = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, `rgba(${color},0)`); gr.addColorStop(0.55, `rgba(${color},.06)`); gr.addColorStop(0.84, `rgba(${color},.8)`); gr.addColorStop(0.9, `rgba(${color},.55)`); gr.addColorStop(1, `rgba(${color},0)`)
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  rings.set(color, c)
  return c
}

const motes = new Map<string, Bit>()
/** A mote of light: white hot in the middle, its colour around it, nothing at the edge. */
export function moteBit(color = '255,226,122'): Bit {
  let c = motes.get(color)
  if (c) return c
  c = canvas(40, 40)
  const g = c.getContext('2d')!, gr = g.createRadialGradient(20, 20, 0, 20, 20, 20)
  gr.addColorStop(0, 'rgba(255,255,244,1)'); gr.addColorStop(0.16, 'rgba(255,250,224,.95)'); gr.addColorStop(0.34, `rgba(${color},.5)`); gr.addColorStop(1, `rgba(${color},0)`)
  g.fillStyle = gr; g.fillRect(0, 0, 40, 40)
  motes.set(color, c)
  return c
}

let flake: Bit | null = null
/** A snowflake close to the lens: out of focus, brightest off centre where the light catches it. */
export function flakeBit(): Bit {
  if (flake) return flake
  flake = canvas(48, 48)
  const g = flake.getContext('2d')!, gr = g.createRadialGradient(27, 20, 1, 24, 24, 24)
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.45, 'rgba(244,248,255,.7)'); gr.addColorStop(0.8, 'rgba(214,224,246,.3)'); gr.addColorStop(1, 'rgba(214,224,246,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 48, 48)
  return flake
}
