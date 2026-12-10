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
/** The part of a cell the spray and its snow fill (measured: -0.82..0.92 R across, -0.54..0.45 R
 *  down, the snow's ridge a little above): only that is drawn, not the empty rest of the cell. */
const CX0 = Math.floor(HC / 2 - 0.88 * HR), CY0 = Math.floor(HC / 2 - 0.76 * HR), CW = Math.ceil(1.85 * HR), CH = Math.ceil(1.28 * HR)
const bases = new Map<string, HTMLCanvasElement>()
/** Light rows 1..4 of the crown's atlas (no shade-inside row), its two unmirrored variants (0 and
 *  2, in columns 0 and 1: a stamp mirrors itself); or the snow on them. */
function atlas(fam: number, snow: boolean) {
  const key = snow ? 'snow' : String(fam)
  let c = bases.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = HC * 2; c.height = HC * (snow ? 1 : SP.SHADES - 1)
  const g = c.getContext('2d')!
  for (let col = 0; col < 2; col++) {
    const v = col * 2
    if (snow) paintBoughSnow(g, col * HC + HC / 2, HC / 2, v, HR, HC)
    else for (let s = 1; s < SP.SHADES; s++) paintBough(g, col * HC + HC / 2, (s - 1) * HC + HC / 2, fam, s, SP.SHADES, v, HR, HC, FAM.deep, 1.9)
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
  const piece = c.leaf * 2.6
  const pad = c.leaf * 3
  const sway = c.still ? 0 : 0.035 * Math.min(1.5, c.gust)
  /** Stamp spray column `v` (0 or 1) of family `fam`, row `row`, centred at (cx, cy), `len` long, at angle `ang` (in its own frame, mirrored by `flip`). */
  const stamp = (fam: number, cx: number, cy: number, len: number, ang: number, flip: number, row: number, v: number) => {
    // (the needles stay dark under the snow on them, as they do pulled back: draw.ts drawLeaves)
    const sp = sprites[fam] ?? (sprites[fam] = SP.tinted(atlas(fam, false), `nb|${fam}`, snowA ? { dim: c.tint.dim, snow: c.tint.snow * 0.4 } : c.tint))
    const sc = len / CHORD, co = Math.cos(ang) * sc, si = Math.sin(ang) * sc
    // translate to the piece, mirror to droop outward, turn along it, scale
    const a = co * flip, bq = si, cq = -si * flip, d = co
    g.setTransform(tf.a * a + tf.c * bq, tf.b * a + tf.d * bq, tf.a * cq + tf.c * d, tf.b * cq + tf.d * d, tf.a * cx + tf.c * cy + tf.e, tf.b * cx + tf.d * cy + tf.f)
    g.drawImage(sp, v * HC + CX0, row * HC + CY0, CW, CH, CX0 - HC / 2, CY0 - HC / 2, CW, CH)
    if (sn) { const a0 = g.globalAlpha; g.globalAlpha = a0 * snowA; g.drawImage(sn, v * HC + CX0, CY0, CW, CH, CX0 - HC / 2, CY0 - HC / 2, CW, CH); g.globalAlpha = a0 }
  }
  // The trunk between the tiers, and the leader above them: short sprays all up it on both sides,
  // behind it (the boughs of the whorls coming round from the back, the leader's own needles), so
  // the climb is up a spruce's stem in its needles, not a bare pole; smaller toward the top.
  probe.d = -0.5; probe.ab = 0
  const tr = bs[0], NT = tr.xs.length
  let zLow = Infinity
  for (const bi of boughsOf(m)) zLow = Math.min(zLow, bs[bi].ys[0])
  let tip = 0
  while (tip < NT - 1 && tr.ts[tip + 1] <= to) tip++
  // (a sapling, all of it still below where the lowest bough will be, is a little spruce in its
  // needles too, from a third of the way up, not a bare pole with a tuft on top; and keeps them)
  let sap = 0
  while (sap < NT - 1 && tr.ts[sap + 1] <= m.start + 1) sap++
  zLow = Math.min(zLow, tr.ys[0] + (tr.ys[sap] - tr.ys[0]) * 0.32)
  // (the sapling's own whorls come round in front of its stem too: on the start screen it was a
  // brown pole in front of every spray. Only early in the year, on the stem it had before it: up
  // the grown trunk the climb keeps the bark, and whatever sits on it, in view)
  const backT = want(probe), sapF = clamp01(1 - (t - m.start) / 30)
  if (Number.isFinite(zLow) && (backT || sapF > 0)) {
    const tipY = Y(tr.ys[tip]), stepPx = c.leaf * 0.56
    // (each spray numbered from the foot of the stem, the same in every frame: numbered from the
    // first piece of stem in view they all changed as the camera climbed past one; and the long
    // ones long on both sides, the missing ones and those in front taken in turn from each side,
    // so a sapling's few don't all fall on one side and lean it)
    let acc = 0, q = 0, nMiss = 0, nF = 0
    for (let i = 1; i <= tip; i++) {
      if (tr.ys[i] < zLow - 0.01) continue
      const xa = X(tr.xs[i - 1], tr.ys[i - 1]), ya = Y(tr.ys[i - 1]), xb = X(tr.xs[i], tr.ys[i]), yb = Y(tr.ys[i])
      const seg = Math.hypot(xb - xa, yb - ya)
      const off = Math.max(ya, yb) < by0 - pad || Math.min(ya, yb) > by1 + pad
      for (; acc < seg; acc += stepPx, q++) {
        const long = hash(q * 9.1 + 4.4) > 0.68, hq = hash(q * 3.7)
        const miss = hash(q * 5.3 + 0.7) < 0.32 ? (nMiss++ % 2 ? 1 : -1) : 0
        const fSd = hash(q * 2.9 + 0.3) < 0.7 ? (nF++ % 2 ? -1 : 1) : 0
        if (off) continue
        const f = acc / Math.max(1e-6, seg), x = xa + (xb - xa) * f, y = ya + (yb - ya) * f
        // (the sapling's stem, there before the year begins, has its needles from the first frame)
        const ts = tr.ts[i - 1] + (tr.ts[i] - tr.ts[i - 1]) * f, open = ts <= m.start + 1 ? m.start - 30 : ts + 1
        if (open > to || open <= from) continue
        const grow = c.still ? 1 : clamp01((t - open) / c.popDur), g2 = grow * grow * (3 - 2 * grow)
        if (g2 < 0.05) continue
        // (shorter toward the leader's tip: it narrows to a point)
        const up = clamp01((y - tipY) / (c.leaf * 5))
        for (const sd of [-1, 1]) {
          const h = hq * 0.65 + 0.35 * hash(q * 3.7 + sd), h2 = hash(q * 5.3 + sd * 2.1)
          // (not a tidy column: some longer, reaching out of the trunk's shade, a few missing)
          if (sd === miss && up > 0.5) continue
          const inF = ts <= m.start + 1 && sd === fSd && hash(q * 4.1 + 2.2) < sapF
          if (inF === backT) continue
          const len = c.leaf * (0.6 + 1.1 * up) * (0.7 + 0.35 * h + (long ? 0.36 + 0.24 * h2 : 0)) * (0.5 + 0.5 * g2)
          const ang = 0.05 + 0.45 * h + 0.25 * (1 - up) + sway * Math.sin(c.time * 1.5 + q + sd)
          const cx = x + sd * len * 0.42 * Math.cos(ang), cy = y + len * 0.42 * Math.sin(ang) - c.leaf * 0.1
          if (cx + len < bx0 || cx - len > bx1 || cy + len < by0 || cy - len > by1) continue
          const sun = sd > 0 ? c.sunR * 2 - 1 : 1 - c.sunR * 2
          const row = Math.min(SP.SHADES - 2, Math.floor(clamp01(0.22 + 0.18 * sun + 0.3 * (1 - up) + 0.2 * h + (inF ? 0.15 : 0)) * (SP.SHADES - 1)))
          stamp(greens[Math.floor(hash(q * 1.3 + sd * 0.7) * greens.length)], cx, cy, len, ang, sd, row, h < 0.5 ? 0 : 1)
        }
      }
      acc -= seg
    }
  }
  // which pass this is: the twigs in front of the wood, or those behind it (paint.ts drawSprays's
  // `want`, asked about a twig on a week's bough well clear of the trunk)
  const list = boughsOf(m), k2 = list.find((i) => bs[i].kind === 2) ?? 0
  probe.d = 1; probe.ab = k2; probe.ai = 1; probe.x = 1e4; probe.y = 0.5
  const frontPass = k2 > 0 && want(probe)
  for (const bi of list) {
    const b = bs[bi]
    if (b.ts[0] > to) continue
    const n = b.xs.length, lb = m.limbs[b.limb], q = c.lam[b.limb]
    const sx = (i: number) => { const wx = lb.ax + (b.xs[i] - lb.ax) * q, wy = lb.ay + (b.ys[i] - lb.ay) * q; return X(wx, wy) }
    const sy = (i: number) => Y(lb.ay + (b.ys[i] - lb.ay) * q)
    const x0 = sx(0), y0 = sy(0), x1 = sx(n - 1), y1 = sy(n - 1)
    if (Math.max(x0, x1) < bx0 - pad || Math.min(x0, x1) > bx1 + pad || Math.max(y0, y1) < by0 - pad || Math.min(y0, y1) > by1 + pad) continue
    // (the boughs going away from us are mostly hidden behind the trunk and the near ones: those
    // right behind it not drawn, the rest in fewer, longer pieces)
    if (b.z < -0.8) continue
    const Ls = Math.hypot(x1 - x0, y1 - y0)
    // (a bough on our side in several short sprays, so those clear of the trunk are in front of it
    // and its wood is in its needles: in one long one, begun at the trunk, it all went behind and the
    // bough in front was a bare horn)
    const front = b.z > -0.25
    const k = front ? Math.max(Ls > c.leaf * 1.6 ? 2 : 1, Math.min(8, Math.round(Ls / (c.leaf * 1.05)))) : Math.max(1, Math.min(7, Math.round(Ls / (piece * (b.z < -0.3 ? 1.7 : 1)))))
    // (and a few of those coming straight at us hang across the trunk, in front of it)
    const cross = b.z > 0.7 && hash(bi * 7.7 + 1.3) < 0.5
    // (which way it droops: out from the trunk, the way the bough goes)
    const flip = b.xs[n - 1] - b.xs[0] >= 0 ? 1 : -1
    const fam = greens[Math.floor(hash(bi * 1.37) * greens.length)]
    for (let j = 0; j < k; j++) {
      // its piece of the bough: from a little way out from the trunk to the tip
      const ua = 0.1 + 0.9 * (j / k), ub = 0.1 + 0.9 * ((j + 1) / k), um = (ua + ub) / 2
      const fa = ua * (n - 1), fb = ub * (n - 1), fm = um * (n - 1)
      // (it opens as the bough reaches it: a growing bough's tip is in its needles, not a bare point)
      const im = Math.min(n - 2, Math.floor(fa)), fr = fa - im
      const open = b.ts[im] + (b.ts[im + 1] - b.ts[im]) * fr
      if (open > to || open <= from) continue
      const grow = c.still ? 1 : clamp01((t - open) / c.popDur)
      const g2 = grow * grow * (3 - 2 * grow)
      if (g2 < 0.05) continue
      const at = (f: number) => { const i = Math.min(n - 2, Math.floor(f)), u = f - i; return [sx(i) + (sx(i + 1) - sx(i)) * u, sy(i) + (sy(i + 1) - sy(i)) * u] }
      const [ax, ay] = at(fa), [bx, by] = at(fb), [cx, cy] = at(fm)
      // (seen end on, a bough toward us or away is still a spray, a smaller one)
      const len = Math.max(Math.hypot(bx - ax, by - ay) * 1.38, c.leaf * 1.5)
      if (cx + len < bx0 || cx - len > bx1 || cy + len < by0 || cy - len > by1) continue
      // the test for in front of the trunk or behind it, as for a twig there
      // (a bough's needles hide its own wood: any piece of it not behind the trunk, or hanging across
      // it, is painted with the twigs in front of the wood; a bough's bare wood standing out of its
      // needles is a horn)
      // (asked where the piece begins, its end toward the trunk: a spray whose middle is clear of the
      // trunk still reaches back over it, over the squirrel's hole and the owl's)
      // (a bough on our side, asked where its piece's middle is: its pieces are short enough that the
      // spray reaches back only to the trunk's edge)
      const ia = Math.min(n - 1, Math.floor(front ? fm : fa)), iu = front ? Math.min(1, fm - ia) : 0, ib = Math.min(n - 1, ia + 1)
      probe.d = 1; probe.ab = k2; probe.ai = ia
      probe.x = lb.ax + (b.xs[ia] + (b.xs[ib] - b.xs[ia]) * iu - lb.ax) * q; probe.y = lb.ay + (b.ys[ia] + (b.ys[ib] - b.ys[ia]) * iu - lb.ay) * q
      const clear = cross || (frontPass ? want(probe) : !want(probe))
      if ((front && clear) !== frontPass) continue
      const dx = (bx - ax) * flip, dy = by - ay
      let ang = Math.hypot(dx, dy) > 2 ? Math.atan2(dy, dx) - 0.2 : 0.15
      ang = Math.max(-0.55, Math.min(0.85, ang)) + sway * Math.sin(c.time * 1.7 + bi * 1.3 + j * 2.1)
      // its light: the near boughs and the sun's side lit, the far ones and the inside of the tree in shade, lighter out toward the tips
      const sun = flip > 0 ? c.sunR * 2 - 1 : 1 - c.sunR * 2
      const lit = clamp01(0.38 + 0.32 * b.z + 0.16 * sun + 0.22 * um + (hash(bi * 3.1 + j) - 0.5) * 0.2)
      const row = Math.min(SP.SHADES - 2, Math.floor(lit * (SP.SHADES - 1)))
      const v = hash(bi * 5.7 + j * 1.9) < 0.5 ? 0 : 1
      stamp(fam, cx, cy, len * (0.45 + 0.55 * g2), ang, flip, row, v)
    }
  }
  g.setTransform(tf)
}

/**
 * The leader's tip of a spruce (paint.ts drawTuft, lead 2): a tiny spruce of its own, a whorl of
 * short drooping sprays at each step up the shoot, smaller toward the top, and the leader's own
 * bud of needles at the tip. Not a fan of long leaves: the opening sapling is a spruce from its first frame.
 */
export function drawSpruceTip(g: CanvasRenderingContext2D, c: SprayCtx, x: number, y: number, ang: number, size: number, fam: number, row: number) {
  const tf = g.getTransform(), dev = Math.hypot(tf.a, tf.b) || 1
  const k = Math.max(1, Math.min(2, Math.ceil(((c.leaf * 1.1 * dev) / SP.LEAF_L) * 2) / 2))
  const cw = Math.ceil(SP.LEAF_CW * k), ch = Math.ceil(SP.LEAF_CH * k)
  const atlas = SP.singles(fam, 'needle', c.tint, k)
  const flut = c.still ? 0 : 0.04 + 0.06 * Math.min(1.5, c.gust)
  const co0 = Math.cos(ang), si0 = Math.sin(ang), L = c.leaf * size
  const stamp = (px: number, py: number, a: number, len: number, r: number, v: number) => {
    const co = Math.cos(a), si = Math.sin(a), fl = si * c.lx - co * c.ly < 0 ? -1 : 1, sc = len / SP.LEAF_L
    g.setTransform(tf.a * co + tf.c * si, tf.b * co + tf.d * si, (-tf.a * si + tf.c * co) * fl, (-tf.b * si + tf.d * co) * fl, tf.a * px + tf.c * py + tf.e, tf.b * px + tf.d * py + tf.f)
    g.drawImage(atlas, (v % SP.LEAF_VARIANTS) * cw, r * ch, cw, ch, -SP.LEAF_STEM * sc, (-SP.LEAF_CH / 2) * sc, SP.LEAF_CW * sc, SP.LEAF_CH * sc)
  }
  if (c.alpha < 1) g.globalAlpha = c.alpha
  // [how far back down the shoot, how long its sprays]: the whorls, bottom up
  const W = [[1.05, 0.6], [0.74, 0.5], [0.47, 0.39], [0.24, 0.28]]
  W.forEach(([back, len], i) => {
    const px = x - co0 * L * back, py = y - si0 * L * back
    for (const sd of [-1, 1]) {
      // (out from the shoot and drooping: a spruce's whorl, not leaves held up)
      const a = ang + sd * (Math.PI / 2 + 0.42 - 0.08 * i) + flut * Math.sin(c.time * 1.9 + i * 1.7 + sd)
      stamp(px, py, a, L * len, Math.max(0, row - (i === 0 ? 1 : 0)), i * 2 + (sd > 0 ? 1 : 0))
    }
  })
  // the leader's own bud of needles
  stamp(x - co0 * L * 0.12, y - si0 * L * 0.12, ang + flut * 0.5 * Math.sin(c.time * 2.3), L * 0.3, Math.min(SP.SHADES - 1, row + 1), 3)
  g.setTransform(tf)
  g.globalAlpha = 1
}

/**
 * An evergreen's twig up close (paint.ts drawSprays): a short spray of the boughs' own needles, out
 * from where it leaves its wood (ax, ay) toward its clump (tx, ty), drooping as they do; not a fan of
 * single pale needles beside them, a second needle style on the same tree.
 */
export function drawNearTwig(g: CanvasRenderingContext2D, c: SprayCtx, ax: number, ay: number, tx: number, ty: number, fam: number, row0: number, seed: number, grow: number) {
  const tf = g.getTransform()
  const snowA = c.tint.snow > 0.05 ? c.tint.snow : 0
  const sp = SP.tinted(atlas(fam, false), `nb|${fam}`, snowA ? { dim: c.tint.dim, snow: c.tint.snow * 0.4 } : c.tint)
  const dx = tx - ax, dy = ty - ay, d = Math.hypot(dx, dy)
  const flip = dx >= 0 ? 1 : -1
  const len = Math.min(c.leaf * 1.7, Math.max(c.leaf * 0.9, d * 0.85)) * (0.45 + 0.55 * grow)
  let ang = d > 2 ? Math.atan2(dy, dx * flip) - 0.15 : 0.3
  ang = Math.max(-0.6, Math.min(0.9, ang)) + (c.still ? 0 : 0.03 * Math.min(1.5, c.gust) * Math.sin(c.time * 1.6 + seed))
  const co = Math.cos(ang), si = Math.sin(ang)
  const cx = ax + co * flip * len * 0.5, cy = ay + si * len * 0.5
  if (cx + len < 0 || cx - len > c.W || cy + len < 0 || cy - len > c.H) return
  const sc = len / CHORD, a = co * sc * flip, bq = si * sc, cq = -si * sc * flip, dd = co * sc
  g.setTransform(tf.a * a + tf.c * bq, tf.b * a + tf.d * bq, tf.a * cq + tf.c * dd, tf.b * cq + tf.d * dd, tf.a * cx + tf.c * cy + tf.e, tf.b * cx + tf.d * cy + tf.f)
  const row = Math.max(0, Math.min(SP.SHADES - 2, row0 - 1)), v = hash(seed * 1.9) < 0.5 ? 0 : 1
  g.drawImage(sp, v * HC + CX0, row * HC + CY0, CW, CH, CX0 - HC / 2, CY0 - HC / 2, CW, CH)
  if (snowA) {
    const sn = SP.tinted(atlas(FAM.pine, true), 'nb|snow', { dim: c.tint.dim, snow: 0 })
    const a0 = g.globalAlpha; g.globalAlpha = a0 * snowA; g.drawImage(sn, v * HC + CX0, CY0, CW, CH, CX0 - HC / 2, CY0 - HC / 2, CW, CH); g.globalAlpha = a0
  }
  g.setTransform(tf)
}
