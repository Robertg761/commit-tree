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
