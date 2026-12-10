// The thick wood as it stands on screen this frame: the points of every branch wide enough to
// paint (bark.ts), kept from when they are laid out until each is painted in its turn. Whatever
// sits on the wood (critters.ts, life.ts) can ask where the nearest branch is and how it runs.
// No imports, so anything may import this.

/** Points on screen: x, y and the radius there. */
export let WX = new Float32Array(1024), WY = new Float32Array(1024), WR = new Float32Array(1024)
let used = 0
/** Per kept branch, KS numbers: its index, where its points start, how many, the first that shows,
 *  its group (0 behind the trunk, 1 the trunk and roots, 2 in front), how many drawn points there
 *  are to each point of the model's branch, how far it has grown (in the model's points), and over
 *  how many drawn points its foot fades into the wood it grows from (0: it comes out from behind it). */
export const KEPT: number[] = []
export const KS = 8

export function resetWood() { used = 0; KEPT.length = 0; found.clear() }

export function keepWood(bi: number, n: number, from: number, group: number, px: Float32Array, py: Float32Array, pr: Float32Array, sub = 1, grown = n - 1, fade = 0) {
  if (used + n > WX.length) {
    const grow = (a: Float32Array) => { const b = new Float32Array((used + n) * 2); b.set(a); return b }
    WX = grow(WX); WY = grow(WY); WR = grow(WR)
  }
  WX.set(px.subarray(0, n), used); WY.set(py.subarray(0, n), used); WR.set(pr.subarray(0, n), used)
  // (and the box round it, so a search for the wood near a point passes over the branches far from it)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = Math.max(0, from); i < n; i++) { const r = pr[i]; if (px[i] - r < x0) x0 = px[i] - r; if (px[i] + r > x1) x1 = px[i] + r; if (py[i] - r < y0) y0 = py[i] - r; if (py[i] + r > y1) y1 = py[i] + r }
  const kb = KEPT.length / KS * 4
  if (kb + 4 > BOX.length) { const b = new Float32Array(BOX.length * 2); b.set(BOX); BOX = b }
  BOX[kb] = x0; BOX[kb + 1] = y0; BOX[kb + 2] = x1; BOX[kb + 3] = y1
  KEPT.push(bi, used, n, from, group, sub, grown, fade)
  used += n
  if (found.size) found.clear()
}
let BOX = new Float32Array(1024)

/**
 * The painted wood nearest a point on screen (as of the frame being drawn, once the wood is laid
 * out): the point of its centre line closest to (px, py), the way the branch runs there (radians,
 * toward its tip) and its radius in pixels. Null when no painted wood is within reach: thin twigs
 * are not kept.
 */
export function woodAt(px: number, py: number, reach = 14): { x: number; y: number; a: number; r: number } | null {
  // (asked again in the same frame about the same place, to the pixel: the same answer, without searching all the wood again)
  const key = ((Math.round(px) + 8192) * 32768 + (Math.round(py) + 8192)) * 512 + Math.min(511, Math.round(reach * 2))
  const was = found.get(key)
  if (was !== undefined) return was
  const w = search(px, py, reach)
  if (found.size < 4096) found.set(key, w)
  return w
}
/** This frame's answers to woodAt, by place and reach. */
const found = new Map<number, { x: number; y: number; a: number; r: number } | null>()
function search(px: number, py: number, reach: number): { x: number; y: number; a: number; r: number } | null {
  let best = Infinity, bx = 0, by = 0, ba = 0, br = 0
  for (let k = 0, kb = 0; k < KEPT.length; k += KS, kb += 4) {
    if (px < BOX[kb] - reach || px > BOX[kb + 2] + reach || py < BOX[kb + 1] - reach || py > BOX[kb + 3] + reach) continue
    const o = KEPT[k + 1], n = KEPT[k + 2]
    for (let i = Math.max(0, KEPT[k + 3]); i < n - 1; i++) {
      const x0 = WX[o + i], y0 = WY[o + i], dx = WX[o + i + 1] - x0, dy = WY[o + i + 1] - y0
      const l2 = dx * dx + dy * dy || 1e-6
      const f = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / l2))
      const r = WR[o + i] + (WR[o + i + 1] - WR[o + i]) * f
      const cx = x0 + dx * f, cy = y0 + dy * f
      // (how far outside the bark it is: inside any branch counts as on it, the thinnest first)
      const d = Math.max(0, Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy)) - r) + r * 0.001
      if (d < best) { best = d; bx = cx; by = cy; ba = Math.atan2(dy, dx); br = r }
    }
  }
  return best <= reach ? { x: bx, y: by, a: ba, r: br } : null
}
