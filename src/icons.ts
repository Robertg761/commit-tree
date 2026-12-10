// The small painted icons beside a highlight's kicker and in the opening's key: the tree's own
// paint (painters.ts), so a blossom in the type is the blossom on the branch.
import type { Icon } from './highlights'
import type { TreeModel } from './tree/model'
import * as P from './tree/painters'

const cache = new Map<string, string>()
const SIZE = 128

/** Paint an icon onto g, in a SIZE x SIZE box. */
export function paintIcon(g: CanvasRenderingContext2D, icon: Icon, m: TreeModel | null) {
  const R = P.rng(7)
  g.save()
  if (icon === 'fruit') { g.translate(60, 10); P.paintFruit(g, 38) }
  else if (icon === 'blossom') P.paintBlossom(g, 64, 64, 46, 0.4, P.BLOOMS[1][0], R)
  else if (icon.startsWith('bird')) {
    const b = m?.birds.find((x) => x.name === icon.slice(5))
    g.translate(66, 96); P.paintBird(g, 66, P.coatOf(b ? b.color : '#e8a33a'), 1, R)
  } else if (icon === 'leaf') P.paintLeaf(g, 12, 98, -0.62, 126, { dark: [34, 96, 56], mid: [78, 156, 62], light: [168, 212, 96], rim: [255, 233, 178] }, 0.9, 0.1)
  else if (icon === 'sun') {
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 60)
    gr.addColorStop(0, 'rgba(255,250,226,1)'); gr.addColorStop(0.42, 'rgba(255,226,140,1)'); gr.addColorStop(0.5, 'rgba(255,206,110,.45)'); gr.addColorStop(1, 'rgba(255,190,90,0)')
    g.fillStyle = gr; g.fillRect(0, 0, SIZE, SIZE)
  } else if (icon === 'clock') {
    // a small moonlit clock face: cream dial, warm rim, two hands
    const gr = g.createRadialGradient(56, 52, 6, 64, 64, 50)
    gr.addColorStop(0, '#fffaf0'); gr.addColorStop(0.8, '#f6e6c8'); gr.addColorStop(1, '#d9b98a')
    g.fillStyle = 'rgba(30, 20, 40, .35)'; g.beginPath(); g.arc(66, 68, 50, 0, Math.PI * 2); g.fill()
    g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 48, 0, Math.PI * 2); g.fill()
    g.lineWidth = 6; g.strokeStyle = '#c98f3c'; g.stroke()
    g.fillStyle = '#7a5a3a'
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r0 = i % 3 ? 36 : 31; g.beginPath(); g.arc(64 + Math.sin(a) * r0, 64 - Math.cos(a) * r0, i % 3 ? 2.2 : 3.4, 0, Math.PI * 2); g.fill() }
    g.lineCap = 'round'; g.strokeStyle = '#3d2a1c'
    g.lineWidth = 7; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 - 20, 64 + 6); g.stroke()
    g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 4, 64 - 32); g.stroke()
    g.fillStyle = '#3d2a1c'; g.beginPath(); g.arc(64, 64, 6, 0, Math.PI * 2); g.fill()
  } else if (icon === 'snow') {
    // a snowflake: six arms, each with two little branches
    g.translate(64, 64); g.lineCap = 'round'
    for (const [w, col] of [[11, 'rgba(40, 60, 110, .35)'], [6.5, '#f4f9ff']] as const) {
      g.lineWidth = w; g.strokeStyle = col
      for (let i = 0; i < 6; i++) {
        g.save(); g.rotate((i / 6) * Math.PI * 2)
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -50)
        g.moveTo(0, -22); g.lineTo(-13, -34); g.moveTo(0, -22); g.lineTo(13, -34)
        g.moveTo(0, -36); g.lineTo(-9, -45); g.moveTo(0, -36); g.lineTo(9, -45)
        g.stroke(); g.restore()
      }
    }
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.fill()
  } else {
    const a = (P.ART as Record<string, P.Art>)[icon === 'butterfly' ? 'chrysalis' : icon]
    if (a) { const k = 120 / Math.max(a.w, a.h); g.translate(64, 64); g.scale(k, k); a.paint(g, R) }
  }
  g.restore()
}

/** The icon as an image URL (painted once, then cached). */
export function iconURL(icon: Icon, m: TreeModel | null): string {
  const key = icon.startsWith('bird:') ? `${icon}|${m?.birds.find((x) => x.name === icon.slice(5))?.color ?? ''}` : icon
  let url = cache.get(key)
  if (url) return url
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  paintIcon(c.getContext('2d')!, icon, m)
  url = c.toDataURL()
  cache.set(key, url)
  return url
}
