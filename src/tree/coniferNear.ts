// The evergreen up close (paint.ts drawSprays). A spruce's bough is needles from the trunk to its
// tip, not a stick with a tuft at the end: so in the close view every bough of every tier is
// clothed along all of its length in the same bough sprays the pulled-back tree is painted with
// (conifer.ts paintBough), painted big enough for the close view, each one laid along its piece of
// the bough, drooping outward, its hem of branchlets hanging under it. The tiers overlap as they
// do on the tree: the far boughs darker behind the trunk, the near ones lit. As the camera pulls
// back they are the cone's tiers already, so the far view's crown takes over from them.
import type { Leaf, TreeModel } from './model'
import { FAM } from './model'
import * as SP from './sprites'
import { paintBough, paintBoughSnow } from './conifer'
import type { SprayCtx } from './paint'

/** The sprays are painted this many times their size in the crown's atlas. */
const HS = 3, HR = 38 * HS, HC = 84 * HS
/** A spray's own length, base to tip, in its cell (conifer.ts sprayOf: about 1.52 R). */
const CHORD = 1.52 * HR
const bases = new Map<string, HTMLCanvasElement>()
/** Light rows 1..4 of the crown's atlas (no shade-inside row), four variants; or the snow on them. */
function atlas(fam: number, snow: boolean) {
  const key = snow ? 'snow' : String(fam)
  let c = bases.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = HC * 4; c.height = HC * (snow ? 1 : SP.SHADES - 1)
  const g = c.getContext('2d')!
  for (let v = 0; v < 4; v++) {
    if (snow) paintBoughSnow(g, v * HC + HC / 2, HC / 2, v, HR, HC)
    else for (let s = 1; s < SP.SHADES; s++) paintBough(g, v * HC + HC / 2, (s - 1) * HC + HC / 2, fam, s, SP.SHADES, v, HR, HC, FAM.deep, 1.9)
  }
  bases.set(key, c)
  return c
}

const lists = new WeakMap<TreeModel, number[]>()
/** The boughs (each tier's limb and the boughs round it), back to front, and low to high so each
 *  bough's hem hangs over the one below. */
function boughsOf(m: TreeModel) {
  let a = lists.get(m)
  if (a) return a
  const bs = m.branches
  a = []
  bs.forEach((b, i) => { if ((b.kind === 1 || b.kind === 2) && b.parent === 0 && b.limb >= 0) a!.push(i) })
  a.sort((i, j) => (Math.round(bs[i].z * 3) - Math.round(bs[j].z * 3)) || (bs[j].ys[0] - bs[i].ys[0]))
  lists.set(m, a)
  return a
}

const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
/** What `want` is asked about for a piece of bough (paint.ts drawSprays's test for a twig: in front of the trunk or behind it). */
const probe = { d: 0, ab: 0, ai: 0, x: 0, y: 0 } as unknown as Leaf

/** Clothe the boughs that pass `want`, between `from` and `to` (the days their pieces grew), in needles. */
export function drawNearBoughs(g: CanvasRenderingContext2D, c: SprayCtx, want: (l: Leaf) => boolean, from: number, to: number, bx0: number, by0: number, bx1: number, by1: number) {
  const { m, t, X, Y } = c
  const bs = m.branches, greens = m.style.greens
  const tf = g.getTransform()
  const snowA = c.tint.snow > 0.05 ? c.tint.snow : 0
  const sn = snowA ? SP.tinted(atlas(FAM.pine, true), 'nb|snow', { dim: c.tint.dim, snow: 0 }) : null
  const sprites: (SP.Sprite | undefined)[] = []
  // a piece of bough this long on screen carries one spray
  const piece = c.leaf * 2.3
  const pad = c.leaf * 3
  const sway = c.still ? 0 : 0.035 * Math.min(1.5, c.gust)
  for (const bi of boughsOf(m)) {
    const b = bs[bi]
    if (b.ts[0] > to) continue
    const n = b.xs.length, lb = m.limbs[b.limb], q = c.lam[b.limb]
    const sx = (i: number) => { const wx = lb.ax + (b.xs[i] - lb.ax) * q, wy = lb.ay + (b.ys[i] - lb.ay) * q; return X(wx, wy) }
    const sy = (i: number) => Y(lb.ay + (b.ys[i] - lb.ay) * q)
    const x0 = sx(0), y0 = sy(0), x1 = sx(n - 1), y1 = sy(n - 1)
    if (Math.max(x0, x1) < bx0 - pad || Math.min(x0, x1) > bx1 + pad || Math.max(y0, y1) < by0 - pad || Math.min(y0, y1) > by1 + pad) continue
    const Ls = Math.hypot(x1 - x0, y1 - y0)
    const k = Math.max(1, Math.min(7, Math.round(Ls / piece)))
    // (which way it droops: out from the trunk, the way the bough goes)
    const flip = b.xs[n - 1] - b.xs[0] >= 0 ? 1 : -1
    const fam = greens[Math.floor(hash(bi * 1.37) * greens.length)]
    const sp = sprites[fam] ?? (sprites[fam] = SP.tinted(atlas(fam, false), `nb|${fam}`, c.tint))
    for (let j = 0; j < k; j++) {
      // its piece of the bough: from a little way out from the trunk to the tip
      const ua = 0.1 + 0.9 * (j / k), ub = 0.1 + 0.9 * ((j + 1) / k), um = (ua + ub) / 2
      const fa = ua * (n - 1), fb = ub * (n - 1), fm = um * (n - 1)
      const im = Math.min(n - 2, Math.floor(fm)), fr = fm - im
      const open = b.ts[im] + (b.ts[im + 1] - b.ts[im]) * fr
      if (open > to || open <= from) continue
      const grow = c.still ? 1 : clamp01((t - open) / c.popDur)
      const g2 = grow * grow * (3 - 2 * grow)
      if (g2 < 0.05) continue
      const at = (f: number) => { const i = Math.min(n - 2, Math.floor(f)), u = f - i; return [sx(i) + (sx(i + 1) - sx(i)) * u, sy(i) + (sy(i + 1) - sy(i)) * u] }
      const [ax, ay] = at(fa), [bx, by] = at(fb), [cx, cy] = at(fm)
      // (seen end on, a bough toward us or away is still a spray, a smaller one)
      const len = Math.max(Math.hypot(bx - ax, by - ay) * 1.5, c.leaf * 1.5)
      if (cx + len < bx0 || cx - len > bx1 || cy + len < by0 || cy - len > by1) continue
      // the test for in front of the trunk or behind it, as for a twig there
      probe.d = b.z; probe.ab = bi; probe.ai = Math.round(fm); probe.x = lb.ax + (b.xs[im] - lb.ax) * q; probe.y = lb.ay + (b.ys[im] - lb.ay) * q
      if (!want(probe)) continue
      const dx = (bx - ax) * flip, dy = by - ay
      let ang = Math.hypot(dx, dy) > 2 ? Math.atan2(dy, dx) - 0.2 : 0.15
      ang = Math.max(-0.55, Math.min(0.85, ang)) + sway * Math.sin(c.time * 1.7 + bi * 1.3 + j * 2.1)
      // its light: the near boughs and the sun's side lit, the far ones and the inside of the tree in shade, lighter out toward the tips
      const sun = flip > 0 ? c.sunR * 2 - 1 : 1 - c.sunR * 2
      const lit = clamp01(0.38 + 0.32 * b.z + 0.16 * sun + 0.22 * um + (hash(bi * 3.1 + j) - 0.5) * 0.2)
      const row = Math.min(SP.SHADES - 2, Math.floor(lit * (SP.SHADES - 1)))
      const v = (hash(bi * 5.7 + j * 1.9) < 0.5 ? 0 : 2)
      const sc = (len / CHORD) * (0.45 + 0.55 * g2)
      const co = Math.cos(ang) * sc, si = Math.sin(ang) * sc
      // translate to the piece, mirror to droop outward, turn along it, scale
      const a = co * flip, bq = si, cq = -si * flip, d = co
      g.setTransform(tf.a * a + tf.c * bq, tf.b * a + tf.d * bq, tf.a * cq + tf.c * d, tf.b * cq + tf.d * d, tf.a * cx + tf.c * cy + tf.e, tf.b * cx + tf.d * cy + tf.f)
      g.drawImage(sp, v * HC, row * HC, HC, HC, -HC / 2, -HC / 2, HC, HC)
      if (sn) { const a0 = g.globalAlpha; g.globalAlpha = a0 * snowA; g.drawImage(sn, v * HC, 0, HC, HC, -HC / 2, -HC / 2, HC, HC); g.globalAlpha = a0 }
    }
  }
  g.setTransform(tf)
}
