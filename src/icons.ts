// The tree's own pictures, used as icons: on the share card, beside each highlight, in the opening's key.
// They are painted by the same painters as the things on the tree, so an icon and its thing match.
import { ART, BLOOMS, coatOf, paintBird, paintBlossom, paintFruit, paintLeaf, rng } from './tree/painters'

export type IconKind = 'leaf' | 'fruit' | 'blossom' | 'bird' | 'sprout' | 'squirrel' | 'owl' | 'hive' | 'nest' | 'ladybug' | 'mushroom' | 'icicle' | 'web'

const GREEN = { dark: [34, 96, 56], mid: [78, 156, 62], light: [168, 212, 96], rim: [255, 233, 178] }
const YOUNG = { dark: [60, 120, 50], mid: [120, 184, 70], light: [200, 230, 120], rim: [255, 240, 190] }

/** One of the tree's pictures, painted into a square of side s at (x, y). `color` is a bird's own colour. */
export function paintIcon(g: CanvasRenderingContext2D, kind: IconKind, x: number, y: number, s: number, color = '#e8a33a') {
  const R = rng(7)
  g.save(); g.translate(x, y); g.scale(s / 128, s / 128)
  if (kind === 'fruit') { g.translate(60, 8); paintFruit(g, 38) }
  else if (kind === 'blossom') paintBlossom(g, 64, 66, 46, 0.4, BLOOMS[1][0], R)
  else if (kind === 'bird') { g.translate(70, 92); paintBird(g, 62, coatOf(color), 1, R) }
  else if (kind === 'leaf') paintLeaf(g, 14, 96, -0.62, 124, GREEN, 0.9, 0.1)
  else if (kind === 'sprout') { paintLeaf(g, 62, 112, -1.2, 92, YOUNG, 0.95, 0.12); paintLeaf(g, 66, 112, -1.95, 80, YOUNG, 0.9, -0.1) }
  else { const a = ART[kind], k = 120 / Math.max(a.w, a.h); g.translate(64, 64); g.scale(k, k); a.paint(g, R) }
  g.restore()
}

const urls = new Map<string, string>()
/** The same picture as an image address, for the page (painted once, at 192 px). */
export function iconUrl(kind: IconKind, color?: string) {
  const key = `${kind}|${color ?? ''}`
  let u = urls.get(key)
  if (!u) {
    const c = document.createElement('canvas'); c.width = c.height = 192
    paintIcon(c.getContext('2d')!, kind, 0, 0, 192, color)
    u = c.toDataURL(); urls.set(key, u)
  }
  return u
}
