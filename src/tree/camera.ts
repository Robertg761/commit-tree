// The camera during the year: close on the tree, on the part that's growing, so it climbs the
// trunk as the tree grows up and you see the leaves, birds and critters arrive. The finale pulls
// back to the whole tree (Grow.tsx).
import type { TreeModel } from './model'
import type { View } from './draw'

const fronts = new WeakMap<TreeModel, (t: number) => [number, number]>()
const leafRs = new WeakMap<TreeModel, number>()
/** typical leaf clump radius in tree units: small repos have big clumps */
const leafR = (m: TreeModel) => {
  let r = leafRs.get(m)
  if (r === undefined) {
    const rs = m.leaves.map((l) => l.r).sort((a, b) => a - b)
    r = rs.length ? rs[rs.length >> 1] : 0.05
    leafRs.set(m, r)
  }
  return r
}

/** Where the newest growth is on each day, in tree space (before the tree's growth scale), smoothed. */
function growthFront(m: TreeModel) {
  let f = fronts.get(m)
  if (f) return f
  const n = Math.max(1, Math.ceil(m.end - m.start) + 3)
  const fx = new Float32Array(n), fy = new Float32Array(n)
  const trunk = m.branches[0]
  const trunkX = (y: number) => {
    for (let i = 1; i < trunk.ys.length; i++) if (trunk.ys[i] >= y) return trunk.xs[i]
    return trunk.xs[trunk.xs.length - 1]
  }
  const win = Math.max(1, Math.min(20, (m.end - m.start) * 0.06))
  const lam = new Float32Array(m.limbs.length)
  for (let d = 0; d < n; d++) {
    const t = m.start + d
    for (let i = 0; i < lam.length; i++) lam[i] = m.lam(i, t)
    let sx = 0, sy = 0, w = 0
    for (const l of m.leaves) {
      if (l.t > t || l.t < t - win) continue
      let x = l.bx, y = l.by
      if (l.limb >= 0) { const L = m.limbs[l.limb], k = lam[l.limb]; x = L.ax + (x - L.ax) * k; y = L.ay + (y - L.ay) * k }
      sx += x; sy += y; w++
    }
    // with nothing new, look at the top of the trunk
    const top = m.trunkAt(t)
    const tx = trunkX(top)
    fx[d] = w ? sx / w : tx
    fy[d] = w ? 0.7 * (sy / w) + 0.3 * top : top
  }
  // smooth it, so the camera drifts rather than jumps between busy weeks
  const k = Math.max(1, Math.round(win * 0.6))
  const sm = (a: Float32Array) => {
    const o = new Float32Array(n)
    for (let d = 0; d < n; d++) { let s = 0, c = 0; for (let j = Math.max(0, d - k); j <= Math.min(n - 1, d + k); j++) { s += a[j]; c++ } o[d] = s / c }
    return o
  }
  const gx = sm(fx), gy = sm(fy)
  // the camera never climbs back down while the tree grows
  for (let d = 1; d < n; d++) gy[d] = Math.max(gy[d], gy[d - 1] * 0.995)
  f = (t: number) => {
    const p = Math.max(0, Math.min(n - 1.001, t - m.start)), i = Math.floor(p), u = p - i
    return [gx[i] + (gx[i + 1] - gx[i]) * u, gy[i] + (gy[i + 1] - gy[i]) * u]
  }
  fronts.set(m, f)
  return f
}

/**
 * Where the camera wants to be on day t. `box` is how big the tree is now in drawn units
 * (boundsTimeline), `whole` the view of the finished tree, which caps how close it gets.
 */
export function followTarget(m: TreeModel, t: number, box: { minX: number; maxX: number; maxY: number }, W: number, H: number, wide: boolean, whole: View): View {
  const G = m.scale(t)
  const [fxT, fyT] = growthFront(m)(t)
  const fx = fxT * G, fy = fyT * G
  const h = Math.max(0.05, box.maxY)
  // how much of the tree to show: all of a young tree, about half of a grown one
  const vis = Math.max(0.3, Math.min(h * 1.25, Math.max(h * 0.64, 0.42)))
  const Wv = wide ? W - 470 : W
  const ground = wide ? 0.86 : 0.8
  let s = Math.min((H * 0.8) / vis, (Wv * 1.15) / vis)
  s = Math.min(s, whole.s * 2.8)
  // never so close that a leaf clump radius passes ~34 px: big clumps blur, and a small tree reads better whole
  s = Math.max(whole.s, Math.min(s, 34 / (leafR(m) * Math.pow(G, 0.3))))
  // the growing part a little above the middle; the ground stays at the bottom until the camera climbs past it
  let gy = Math.max(H * 0.45 + fy * s, H * ground)
  // keep the crown's top in frame too, as long as the growing part stays well on screen
  gy = Math.max(gy, Math.min(H * 0.08 + box.maxY * s, H * 0.82 + fy * s))
  const cx = 0.6 * fx + 0.4 * ((box.minX + box.maxX) / 2)
  return { s, x0: Wv / 2 - cx * s, gy }
}
