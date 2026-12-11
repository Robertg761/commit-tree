// The evergreen (a spruce or fir): a straight trunk to a pointed leader, clothed from low on the
// trunk to the top in tiers of drooping boughs, a full clean cone. Each tier is a stretch of the
// year, as each limb is on the other trees: it leaves the trunk at the height the tree had reached
// when that stretch began, a whorl of boughs all round the trunk (one week's growth to a bough or
// more), and it reaches as far as the cone allows there and further for a stretch that did more
// of the year's work (less for a quiet one). So the cone is the tree's kind and its tiers are the
// repo's year: a great push is a tier that stands out, a lull a narrow one.
// Pulled back (the card, the finale) a tier is painted as bough sprays (paintBough), lit on its
// upper side and the sun's, in deep shade under its hem, the tiers stacked so that each one's hem
// hangs over the one below.
import type { Branch, Leaf, Limb, Style, TreeModel, Unit, Week } from './model'
import { FAM } from './model'
import { dayOfYear } from '../sim'

type Anchor = { b: number; i: number }

/** What a tier needs from the model being built (model.ts buildTree): its lists, which it adds to, and its measures. */
export interface TierCtx {
  rand: () => number
  st: Style
  branches: Branch[]; leaves: Leaf[]; limbs: Limb[]
  units: Unit[]; weeks: Week[]; unitIndex: Map<Unit, number>
  tipsOf: Anchor[][]; seatsOf: Anchor[][]; leafOf: number[][]; leafAnchor: Anchor[]; leafDay: number[]
  live: Unit[][]; gMax: number; domOf: (gi: number) => number
  zLimb: (gi: number) => number; zEnd: number; zTop: number; NT: number
  zOf: (t: number) => number; leadAt: (t: number) => number; trunkX: (z: number) => number
  clumpR: number; fill: number
  relOf: (u: Unit) => number; leafCount: (u: Unit) => number
  /** The days of a week, each as often as the square root of its commits: a leaf opens on one of them. */
  dayList: (w: Week) => string[]
  /** Per leaf (by index): its tier (the number of tiers for the spire), how near the tier's upper surface it is (0..1), and where across the tier (-1 left .. 1 right). */
  tier: number[]; top: number[]; across: number[]
  /** Per leaf: 1 if it is the shade inside a tier (painted as the atlas's darkest row, under its tier's sprays). */
  core: number[]
  /** Per leaf: 1 if it is a spray deep inside, by the trunk (always in shade). */
  dark: number[]
  /** Per tier: its height on the trunk, how far it reaches and how far its tips fall. */
  tierZ: number[]; tierR: number[]; tierD: number[]
  /** (for checking) how much each tier's sprays were scaled to fill it */
  fillK?: number[]
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/** A repo's own evergreen (coniferLook): how many more or fewer tiers than its year alone would give, and how far its boughs droop. */
interface Look { tiers: number; droop: number }
const looks = new WeakMap<Style, Look>()
/**
 * Two repos that grow an evergreen still aren't twins: each is its own of the kind, from its name.
 * A blue spruce, a Norway spruce (blue-green with greener sprays among them) or a yellow-green fir;
 * broad or slender; its tiers closer together or further apart; its boughs drooping more or less.
 */
export function coniferLook(st: Style, vr: () => number) {
  const cast = Math.floor(vr() * 3)
  // (the blue spruce's needles are painted under the lime family's number, which nothing else on an
  // evergreen uses: its new growth isn't lime)
  st.greens = cast === 0 ? [FAM.lime, FAM.lime, FAM.pine, FAM.lime] : cast === 1 ? [FAM.pine, FAM.deep, FAM.pine, FAM.pine] : [FAM.green, FAM.deep, FAM.green, FAM.green]
  st.rx *= 0.76 + 0.48 * vr()
  looks.set(st, { tiers: 0.8 + 0.45 * vr(), droop: 0.7 + 0.6 * vr() })
}

/** How many tiers: as many as the limbs of another tree would be, and never so few it isn't a conifer. */
export function tiersFor(nDays: number, nUnits: number, st?: Style) {
  const k = (st && looks.get(st)?.tiers) ?? 1
  return nDays ? Math.max(5, Math.min(8, Math.round((nDays + 2) * k))) : Math.max(5, Math.min(11, Math.round(1.2 * Math.sqrt(nUnits) * k)))
}

/** How high on the trunk the lowest tier leaves it: high enough that its tips, drooping, clear the
 *  ground (a first stretch that did most of the year's work is a great low skirt, on a taller bole). */
export function coniferBase(st: Style, shares: number[], dom0: number) {
  const big = Math.max(1e-6, ...shares), size0 = Math.sqrt(shares[0] / big)
  const R0 = st.rx * 1.2 * (0.8 + 0.24 * size0 + 0.14 * dom0)
  const step = 0.8 / Math.max(1, shares.length - 1)
  return Math.max(st.zA, 0.03 + 0.36 * R0 + 0.2 * step)
}

/** The cone's half-width at height z, before a tier's own share of the work widens or narrows it. */
function cone(E: TierCtx, z: number) {
  const zA = E.zLimb(0), HW = E.st.rx * 1.2
  return HW * Math.pow(clamp01((E.zEnd - z) / Math.max(0.1, E.zEnd - zA)), 0.92)
}

/** One tier: its main bough (the limb, which the rest of the tier lengthens with), its boughs all round the trunk, and their needles. */
export function coniferTier(E: TierCtx, grp: Unit[], gi: number) {
  const { rand, branches, limbs, live } = E
  const NL = live.length
  const gC = grp.reduce((a, u) => a + u.commits, 0)
  const size = Math.sqrt(gC / E.gMax), dg = E.domOf(gi)
  const z = E.zLimb(gi)
  const trunk = branches[0]
  const ai = Math.max(1, Math.min(E.NT - 1, Math.round((z / Math.max(E.zTop, 1e-6)) * (E.NT - 1))))
  const A: [number, number] = [trunk.xs[ai], trunk.ys[ai]]
  // the step to the next tier, and how far this one reaches: the cone, and its stretch's share
  const step = (E.zLimb(NL - 1) - E.zLimb(0)) / Math.max(1, NL - 1)
  const R = cone(E, z) * (0.8 + 0.24 * size + 0.14 * dg) + E.clumpR * 0.4
  // (its tips fall below where it leaves the trunk, the longer the further)
  // (but a low tier's tips stay clear of the ground)
  // (a broad tier's tips hang no lower than a little past the tier under it: not loose below the tree)
  const D = Math.min((R * 0.4 + step * 0.25) * (looks.get(E.st)?.droop ?? 1), step * 1.15, Math.max(0.02, z - 0.045))
  E.tierZ[gi] = z; E.tierR[gi] = R; E.tierD[gi] = D
  const side = gi % 2 ? 1 : -1
  const m = grp.length, lastU = grp[m - 1]
  // the limb: the tier's main bough, out to one side (they alternate up the trunk)
  const K = 8, LN = 12
  /** Where a bough of this reach is, u of the way out (its full reach: the wood stops short of it). */
  const yAt = (reach: number, u: number) => A[1] + reach * 0.09 * Math.sin(Math.PI * u) - D * (reach / R) * Math.pow(u, 1.7)
  const path = (theta: number, reach: number, n: number) => {
    const cx = Math.cos(theta), xs = new Float32Array(n), ys = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * WOOD
      xs[i] = A[0] + cx * reach * u
      ys[i] = yAt(reach, u)
    }
    return { xs, ys }
  }
  const th0 = side > 0 ? 0 : Math.PI
  // (the wood ends inside its needles: a bare stick past them reads as a thorn)
  const WOOD = 0.8
  const lp = path(th0, R * WOOD, LN)
  const lts = new Float32Array(LN)
  for (let i = 0; i < LN; i++) lts[i] = grp[0].t0 - 0.5 + (lastU.t0 + lastU.grow - grp[0].t0 + 0.5) * (i / (LN - 1))
  const limbIdx = branches.length
  for (let i = 0; i <= ai; i++) trunk.ts[i] = Math.min(trunk.ts[i], lts[0])
  const u0 = E.unitIndex.get(grp[0])!
  const li = limbs.length
  limbs.push({ ax: A[0], ay: A[1], tb: 0, pb: 0, lam0: 0.32 })
  const taper = (n: number, keep: number) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = 1 - (1 - keep) * Math.pow(i / (n - 1), 0.85); return a }
  // (no stouter than the rest of the whorl: it carries the tier's leaves, not a crown)
  branches.push({ xs: lp.xs, ys: lp.ys, ts: lts, taper: taper(LN, 0.22), kind: 1, parent: 0, at: ai, u0, u1: u0 + m, share: 0.35, limb: li, z: 0 })

  // the boughs: enough all round the trunk that the tier is a whorl however few weeks it holds,
  // shared out among its weeks, each week's spread round the trunk (the golden angle)
  const NB = Math.max(m, Math.round(5 + 3 * size))
  // (evenly round the trunk, the limb's place first; dealt out to the weeks a turn apart, so each
  // week's boughs are spread round the tier and every side of it is as full as the others)
  const slots = Array.from({ length: NB }, (_, q) => q + 1).sort((a, b) => ((a * 0.618034) % 1) - ((b * 0.618034) % 1))
  // (when the whorl's boughs set out and when they have reached their tips: over the tier's stretch, at least a fortnight)
  const wT0 = grp[0].t0, wT1 = Math.max(wT0 + 14, lastU.t0 + lastU.grow)
  let k = 0
  grp.forEach((u, j) => {
    const nb = Math.floor((NB * (j + 1)) / m) - Math.floor((NB * j) / m)
    const ui = E.unitIndex.get(u)!
    const rel = E.relOf(u)
    const mine: { b: number; theta: number; reach: number; n: number }[] = []
    // (the first week's needles are on the limb too)
    // (reaching no further than the boughs round it: its tip alone past them is a clump floating off the tier)
    if (j === 0) mine.push({ b: limbIdx, theta: th0, reach: R * 0.92, n: LN })
    for (let q = 0; q < nb; q++, k++) {
      let theta = th0 + (2 * Math.PI * slots[k]) / (NB + 1) + (rand() - 0.5) * 0.3
      // (more of them out to the sides than straight at us or away: those make the tier's breadth,
      // and the ones toward us and away only crowd its middle, which is full anyway)
      theta -= 0.2 * Math.sin(2 * theta)
      const reach = R * (0.86 + 0.14 * rand()) * (0.94 + 0.06 * rel)
      const { xs, ys } = path(theta, reach, K)
      const bts = new Float32Array(K)
      // (a whorl breaks bud all at once: every bough of the tier sets out as the tier's stretch
      // begins and they lengthen together over it, so a young tier is a little whorl all round the
      // trunk, not one full-length bough out to one side and the rest coming week by week)
      for (let i = 0; i < K; i++) bts[i] = wT0 + (wT1 - wT0) * (1 - Math.sqrt(1 - i / (K - 1)))
      mine.push({ b: branches.length, theta, reach, n: K })
      branches.push({ xs, ys, ts: bts, taper: taper(K, 0.25), kind: 2, parent: 0, at: ai, u0: ui, u1: ui + 1, share: 1 / nb, limb: li, z: Math.sin(theta) })
    }
    const anchors: Anchor[] = []
    const seats: Anchor[] = []
    for (const o of mine) {
      for (let i = 1; i < o.n; i++) anchors.push({ b: o.b, i })
      // (a bird sits out on a bough to the side: on one coming straight at us it sits on the trunk)
      // (and well out along it: up close, a third of the way out is still against the bark)
      if (o.b !== limbIdx && Math.abs(Math.cos(o.theta)) > 0.5) seats.push({ b: o.b, i: 4 }, { b: o.b, i: 5 }, { b: o.b, i: K - 1 })
    }
    if (!seats.length) for (const o of mine) if (o.b !== limbIdx) seats.push({ b: o.b, i: 5 }, { b: o.b, i: K - 1 })
    E.tipsOf[u.week] = anchors.slice(-4)
    E.seatsOf[u.week] = E.seatsOf[u.week].concat(seats)

    // the needles: along each bough, fanned out to either side of it (a spruce's bough is a flat
    // spray, widest toward its end), the sides of the fan drooping
    const w = E.weeks[u.week]
    const n = E.leafCount(u)
    const days = E.dayList(w)
    for (let i = 0; i < n; i++) {
      const day = days[Math.floor(rand() * days.length)] ?? w.start
      // (some of every week's needles grow on the leader, wherever its tip was that week: up close
      // the trunk's leading shoot is clothed as it climbs)
      if (i % 6 === 5 && NL > 1) {
        const tt = u.t0 + u.grow
        // (narrowing to its tip, so the young tree is a cone too, not a column with a cap)
        const q = 0.15 + 0.8 * rand()
        const zl = Math.min(E.zEnd - 0.01, E.zOf(tt) + E.leadAt(tt) * q)
        const ti = Math.max(1, Math.min(E.NT - 1, Math.floor((zl / E.zTop) * (E.NT - 1))))
        const sd = rand() < 0.5 ? -1 : 1, x = E.trunkX(zl) + sd * (0.15 + 0.5 * rand()) * E.clumpR * (1 - 0.7 * q), y = zl - (0.1 + 0.25 * rand()) * E.clumpR * (1 - q)
        let t2 = 0
        while (t2 < NL - 1 && E.zLimb(t2 + 1) <= zl) t2++
        put(E, { b: 0, i: ti }, day, x, y, E.clumpR * (0.42 + 0.6 * (1 - q)) * (0.9 + 0.2 * rand()), (rand() - 0.5) * 0.9, u.week, -1, t2, 0.6, sd * 0.3, rand)
        continue
      }
      const o = mine[Math.floor(rand() * mine.length)]
      const uu = 0.1 + 0.9 * Math.sqrt(rand())
      const cx = Math.cos(o.theta), cz = Math.sin(o.theta)
      const r = uu * o.reach
      const fan = (rand() * 2 - 1) * (0.06 + 0.3 * uu) * R
      const X = cx * r - cz * fan, Z = cz * r + cx * fan
      const yb = yAt(o.reach, uu)
      // (tidier toward the tips: the tier's edge is a clean scalloped line, not a shag)
      // (and out at the tips no spray stands above its bough: a lone one there floats off the tier)
      const vj = (rand() - 0.42) * step * 0.5 * (1 - 0.62 * uu)
      const x = A[0] + X, y = Math.max(E.clumpR * 0.9, yb + vj - (Math.abs(fan) / R) * D * 0.45)
      const ix = Math.max(1, Math.min(o.n - 1, Math.round((uu / WOOD) * (o.n - 1))))
      const top = clamp01(0.5 + vj / (step * 0.5 * (1 - 0.62 * uu)) * 0.9 - (Math.abs(fan) / R) * 0.5 + (1 - uu) * 0.1)
      // (and not every bough the same: some fuller, some slighter, so the tiers aren't rows of one pad)
      const rr = E.clumpR * (0.8 + 0.5 * rand()) * (1.18 - 0.3 * uu) * (0.92 + 0.16 * rel) * (0.8 + 0.4 * hsh(o.b * 3.17 + gi))
      put(E, { b: o.b, i: ix }, day, x, y, rr, Math.max(-1, Math.min(1, Z / R)), u.week, li, gi, top, X / R, rand)
      // every few clumps, the shade inside the tier under them: what makes a tier one solid mass of
      // needles rather than sprays with the sky between (painted first in its tier: coniferOrder)
      if (i % 3 === 0) {
        // (out most of the way to the tips: a tier's end is needles over shade too, not sprays with sky between)
        const cu = uu * 0.8
        const cxp = A[0] + (cx * cu * o.reach - cz * fan * 0.4), cyp = yAt(o.reach, cu) - (Math.abs(fan) / R) * D * 0.25 - step * 0.06
        const idx = E.leaves.length
        put(E, { b: o.b, i: Math.max(1, Math.min(o.n - 1, Math.round((cu / WOOD) * (o.n - 1)))) }, day, cxp, cyp, rr * 0.98, -0.25, u.week, li, gi, 0, (cxp - A[0]) / R, rand)
        E.core[idx] = 1
      }
    }
  })
}

/** Add a clump of needles. */
function put(E: TierCtx, an: Anchor, day: string, x: number, y: number, r: number, d: number, week: number, limb: number, tier: number, top: number, across: number, rand: () => number) {
  const idx = E.leaves.length
  E.leafOf[week].push(idx)
  E.leafAnchor.push(an); E.leafDay.push(dayOfYear(day) + 0.3)
  // (the sprays droop outward: a clump on the right of the trunk hangs to the right)
  const v = across > 0.12 ? (rand() < 0.5 ? 0 : 2) : across < -0.12 ? (rand() < 0.5 ? 1 : 3) : Math.floor(rand() * 4)
  E.leaves.push({
    x, y, r, a: rand() * Math.PI * 2, t: 0, hue: 150, light: 30, week,
    sl: 0, sr: 0, d, h1: rand(), h2: rand(), v, bx: x, by: y, limb, ab: an.b, ai: an.i,
  })
  E.tier[idx] = tier; E.top[idx] = top; E.across[idx] = across
}

/** Every tier as full as the next: a tier that reaches far with few clumps to cover it (a quiet
 *  repo's one great stretch) has bigger sprays, a crowded one a little smaller ones. */
export function coniferFill(E: TierCtx) {
  const NL = E.live.length
  const n = E.live.map(() => 0)
  E.leaves.forEach((_, i) => { const t = E.tier[i]; if (t < NL && !E.core[i]) n[t]++ })
  const step = (E.zLimb(NL - 1) - E.zLimb(0)) / Math.max(1, NL - 1)
  const f = n.map((c, t) => {
    const area = 2 * E.tierR[t] * (E.tierD[t] + step * 0.6)
    return Math.max(0.55, Math.min(1.45, Math.pow(Math.sqrt(area / Math.max(1, c)) / E.clumpR, 0.85)))
  })
  E.fillK = f
  E.leaves.forEach((l, i) => { const t = E.tier[i]; if (t < NL) l.r *= f[t] })
  // (a spray off on its own, out past the rest of its tier with the sky between, is drawn in to the
  // nearest of the others: a tier's edge is scalloped, it doesn't break up into floating clumps)
  const byTier: number[][] = E.live.map(() => [])
  E.leaves.forEach((_, i) => { const t = E.tier[i]; if (t < NL && !E.core[i] && !E.dark[i] && E.leaves[i].limb >= 0) byTier[t].push(i) })
  for (const ids of byTier) {
    for (const i of ids) {
      const l = E.leaves[i]
      let best = -1, bd = Infinity
      for (const j of ids) { if (j === i) continue; const o = E.leaves[j], d = (o.x - l.x) ** 2 + (o.y - l.y) ** 2; if (d < bd) { bd = d; best = j } }
      if (best < 0) continue
      const o = E.leaves[best], d = Math.sqrt(bd), want = (l.r + o.r) * 0.62
      if (d <= want) continue
      const k = 1 - want / d
      l.x -= (l.x - o.x) * k; l.y -= (l.y - o.y) * k; l.bx = l.x; l.by = l.y
    }
  }
}

/** The spire: above the last tier the leader is clothed to its tip, the cone narrowing to a point. */
export function coniferSpire(E: TierCtx) {
  const { rand, branches } = E
  const NL = E.live.length, trunk = branches[0]
  const z0 = E.zLimb(NL - 1), last = E.units[E.units.length - 1]
  const src = E.leafOf[last.week]
  if (!src.length) return
  const day = E.weeks[last.week].start
  const first = E.live.map(() => Infinity)
  // (when the tier's own boughs are out: not the needles on the leader that passed its height early)
  E.leaves.forEach((l, i) => { const t = E.tier[i]; if (t < NL && !E.core[i] && l.limb >= 0) first[t] = Math.min(first[t], E.leafDay[i]) })
  // the inside of the cone along the trunk, between the tiers: dark needles all the way up, so the
  // trunk goes up into its tiers and no sky shows between them by the trunk (each piece painted with
  // the tier below it, under that tier's sprays and the hem of the one above)
  for (let z = E.zLimb(0) - E.clumpR * 0.6; z < z0 + E.clumpR * 0.5; z += E.clumpR * 0.55) {
    const ai = Math.max(1, Math.min(E.NT - 1, Math.round((z / E.zTop) * (E.NT - 1))))
    let t2 = 0
    while (t2 < NL - 1 && E.zLimb(t2 + 1) <= z) t2++
    // (wide enough that the cone reads whole: its tiers are scallops on it, not discs on a pole)
    const hw = Math.min(cone(E, z) * 0.42, E.clumpR * 2.2), big = Math.max(1, hw / (E.clumpR * 1.3))
    for (const sd of [-1, 1]) {
      const x = E.trunkX(z) + sd * hw * (0.3 + 0.4 * rand()), y = z + (rand() - 0.5) * E.clumpR * 0.3
      const idx = E.leaves.length
      put(E, { b: 0, i: ai }, day, x, y, E.clumpR * (0.85 + 0.2 * rand()) * Math.pow(big, 0.6), -0.25, last.week, -1, t2, 0, sd * 0.3, rand)
      E.dark[idx] = 1
      // (it fills in as the trunk gets there and its tier is out, up toward the next tier as that one
      // comes: not a dark block standing on the newest tier while the leader runs on ahead)
      const nx = t2 + 1 < NL && first[t2 + 1] < Infinity ? first[t2 + 1] : first[t2]
      const fr = t2 + 1 < NL ? clamp01((z - E.zLimb(t2)) / Math.max(1e-6, E.zLimb(t2 + 1) - E.zLimb(t2))) : 0
      E.leafDay[idx] = Math.max(trunk.ts[ai] + 0.4, first[t2] + (nx - first[t2]) * fr * 0.9)
    }
  }
  // (the leader's own tip stands clear of its needles: a spire, not a knob)
  for (let z = z0 - E.clumpR * 0.2, q = 0; z < E.zEnd - E.clumpR * 0.35; z += E.clumpR * 0.4, q++) {
    const zz = Math.min(z, E.zEnd)
    const ai = Math.max(1, Math.min(E.NT - 1, Math.round((zz / E.zTop) * (E.NT - 1))))
    const f = clamp01((E.zEnd - zz) / Math.max(0.05, E.zEnd - z0))
    const hw = Math.max(E.clumpR * 0.15, cone(E, zz) * 0.85)
    const n = f > 0.4 ? 3 : 2
    for (let s = 0; s < n; s++) {
      const across = n === 3 ? s - 1 : s ? 0.5 : -0.5
      const x = E.trunkX(zz) + across * hw * (0.7 + 0.3 * rand()), y = zz - Math.abs(across) * hw * 0.35 + (rand() - 0.5) * E.clumpR * 0.2
      const idx = E.leaves.length
      put(E, { b: 0, i: ai }, day, x, y, E.clumpR * (0.3 + 0.5 * f) * (0.9 + 0.2 * rand()), (rand() - 0.5) * 0.6, last.week, -1, NL, 0.55 + 0.3 * (1 - Math.abs(across)), across, rand)
      // (they open as the leader gets there)
      E.leafDay[idx] = Math.max(E.leafDay[idx], trunk.ts[ai] + 0.4)
    }
  }
}

/** Light: each tier lit on its upper side and on the sun's, deep under its hem; the higher tiers in
 *  more of the sky's light, the far side in shade. Sets sl / sr (sun on the left / right). */
export function coniferLight(E: TierCtx) {
  const NL = E.live.length
  E.leaves.forEach((l, i) => {
    const tr = E.tier[i] ?? 0, top = E.top[i] ?? 0.5, ac = E.across[i] ?? 0
    const hi = tr / Math.max(1, NL)
    if (E.core[i]) { l.sl = l.sr = 0; l.light = 26; return }
    if (E.dark[i]) { l.sl = l.sr = 0.2; l.light = 31; return }
    // (each bough in a light of its own, and each spray on it a little apart: one value for them all is plastic)
    const base = 0.08 + 0.62 * top + 0.08 * l.d + 0.1 * hi + (E.rand() - 0.5) * 0.2 + (hsh(l.ab * 7.13 + tr) - 0.5) * 0.26
    // (the darkest row of the atlas is the shade inside the tiers: a spray is never darker than the next)
    l.sl = 0.2 + 0.79 * clamp01(base - 0.36 * ac)
    l.sr = 0.2 + 0.79 * clamp01(base + 0.36 * ac)
    l.light = 26 + 26 * (l.sl + l.sr) / 2
  })
}

/** Painting order: the far side first, then tier by tier from the bottom up (each tier's hem hangs
 *  over the one below), and in each tier back to front, shaded before lit. */
export function coniferOrder(E: TierCtx) {
  const idx = E.leaves.map((_, i) => i)
  const key = (i: number) => {
    const l = E.leaves[i]
    // (in a tier, its underside first and its top last: the top's needles in the light are one band
    // over the tier, the hem of each spray hanging over the shade of the one below it)
    return (l.d < -0.3 ? 0 : 1000) + (E.tier[i] ?? 0) * 10 + (E.core[i] ? -4 : (E.top[i] ?? 0.5) * 3 + l.d * 0.8)
  }
  const keys = idx.map(key)
  idx.sort((a, b) => keys[a] - keys[b])
  return idx.map((i) => E.leaves[i])
}

/**
 * The cone's light, glazed over its needles (draw.ts drawLeaves paints a layer aside, then this
 * over it, source-atop): the side away from the sun in a cool blue shade, the sun's side warmed,
 * the foot of the cone deeper than its top (the sky lights the spire), the far side all in shade.
 * In screen pixels: the tree's foot at (ox, oy), S pixels to a tree unit; `r` the region painted.
 */
export function coniferGlaze(g: CanvasRenderingContext2D, m: TreeModel, ox: number, oy: number, S: number, sunR: number, dim: number, snow: number, layer: number, r: number[]) {
  const [rx, ry, rw, rh] = r
  const x0 = ox + m.bounds.minX * S, x1 = ox + m.bounds.maxX * S, top = oy - m.bounds.maxY * S, foot = oy
  const sun = 1 - Math.min(1, dim / 0.3) * 0.55
  const right = sunR > 0.5
  g.save()
  g.globalCompositeOperation = 'source-atop'
  const across = g.createLinearGradient(right ? x0 : x1, 0, right ? x1 : x0, 0)
  const sh = (0.42 - 0.12 * snow) * (0.75 + 0.25 * sun)
  across.addColorStop(0, `rgba(30,42,96,${sh.toFixed(3)})`)
  across.addColorStop(0.32, `rgba(30,42,96,${(sh * 0.45).toFixed(3)})`)
  across.addColorStop(0.55, 'rgba(30,42,96,0)')
  across.addColorStop(0.6, 'rgba(255,214,150,0)')
  across.addColorStop(0.86, `rgba(255,214,150,${(0.1 * sun).toFixed(3)})`)
  across.addColorStop(1, `rgba(255,214,150,${(0.2 * sun).toFixed(3)})`)
  g.fillStyle = across; g.fillRect(rx, ry, rw, rh)
  const down = g.createLinearGradient(0, top, 0, foot)
  down.addColorStop(0, `rgba(190,226,236,${(0.08 * sun).toFixed(3)})`)
  down.addColorStop(0.35, 'rgba(190,226,236,0)')
  down.addColorStop(0.6, 'rgba(18,26,56,0)')
  down.addColorStop(1, 'rgba(18,26,56,0.3)')
  g.fillStyle = down; g.fillRect(rx, ry, rw, rh)
  if (layer === 0) { g.fillStyle = 'rgba(20,30,66,0.3)'; g.fillRect(rx, ry, rw, rh) }
  g.restore()
}

// ---------- the bough sprays (sprites.ts paints the atlases with these) ----------

/** Small seeded random, so every shade of a variant has the same arrangement. */
function srng(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822507); s = Math.imul(s ^ (s >>> 13), 3266489909); s ^= s >>> 16; return (s >>> 0) / 4294967296 }
}
const hsh = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h.toFixed(1)},${Math.max(0, Math.min(100, s)).toFixed(1)}%,${Math.max(0, Math.min(100, l)).toFixed(1)}%,${a})`

/** The spray's shape, the same for every shade of a variant: its body (an arching crescent, the
 *  shade inside it), its wood, and its needles in tufts. Each needle: x0, y0, x1, y1 and which
 *  part of the spray it is: 0 the far flank (in shade), 1 the hem hanging under it, 2 the body,
 *  3 the upper side (lit), 4 the new growth at the tips. */
interface Spray { top: number[]; bot: number[]; wood: number[][]; needles: number[] }
const sprays = new Map<number, Spray>()
function sprayOf(variant: number, R: number): Spray {
  const key = variant * 1000 + R
  let sp = sprays.get(key)
  if (sp) return sp
  const r = srng(9173 + variant * 7331)
  // the axis: from the trunk's side (left) out to its tip (right), arching, its end drooping
  const x0 = -R * 0.8, y0 = -R * (0.2 + 0.05 * r()), x2 = R * 0.72, y2 = R * (0.1 + 0.08 * r()), x1 = -R * 0.04, y1 = -R * (0.36 + 0.06 * r())
  const at = (u: number) => { const v = 1 - u; return [v * v * x0 + 2 * v * u * x1 + u * u * x2, v * v * y0 + 2 * v * u * y1 + u * u * y2] as const }
  const dirAt = (u: number) => { const v = 1 - u; return Math.atan2(2 * v * (y1 - y0) + 2 * u * (y2 - y1), 2 * v * (x1 - x0) + 2 * u * (x2 - x1)) }
  // how far its branchlets hang below it: furthest two thirds of the way out
  const below = (u: number) => R * (0.16 + 0.34 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.88 + 0.1)), 1.1))
  const above = (u: number) => R * (0.04 + 0.06 * Math.sin(Math.PI * u))
  const top: number[] = [], bot: number[] = []
  for (let i = 0; i <= 14; i++) { const u = i / 14, [x, y] = at(u); top.push(x, y - above(u)); bot.push(x + R * 0.06, y + below(u) * 0.8) }
  const needles: number[] = []
  /** A tuft: n needles fanned about angle a from (x, y), len long. */
  const tuft = (x: number, y: number, a: number, len: number, n: number, spread: number, part: number) => {
    for (let i = 0; i < n; i++) {
      const b = a + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0) + (r() - 0.5) * 0.25
      const l = len * (0.7 + 0.45 * r())
      const ox = x + (r() - 0.5) * len * 0.15, oy = y + (r() - 0.5) * len * 0.15
      needles.push(ox, oy, ox + Math.cos(b) * l, oy + Math.sin(b) * l, part)
    }
  }
  const DOWN = Math.PI / 2
  // (painted big, for the close view (coniferNear.ts), it has more tufts: the same spray, fuller)
  const M = R > 60 ? 2 : 1
  const wood: number[][] = []
  { const a: number[] = []; for (let i = 0; i <= 10; i++) { const [x, y] = at(i / 10); a.push(x, y) } wood.push(a) }
  // the far flank: tufts just above the axis, leaning back toward the trunk a little, in shade
  for (let i = 0; i < 11 * M; i++) {
    const u = 0.04 + 0.92 * (i / (11 * M - 1)) + (r() - 0.5) * 0.04, [x, y] = at(u), d = dirAt(u)
    tuft(x, y - above(u) * 0.4, d - 0.9 - 0.3 * r(), R * (0.15 + 0.06 * (1 - u)), 4, 0.9, 0)
  }
  // the body: tufts all over the spray, out and down along the bough (its needles, not a fill, are
  // what the spray is made of: the upper ones in the light, part 3, the lower ones in shade, part 2)
  for (let i = 0; i < 30 * M; i++) {
    const u = 0.05 + 0.9 * r(), [x, y] = at(u), d = dirAt(u), f = Math.pow(r(), 0.8)
    tuft(x + (r() - 0.5) * R * 0.06, y - above(u) * 0.5 + (below(u) * 0.75 + above(u) * 0.5) * f, d + 0.35 + 0.75 * f + (r() - 0.5) * 0.3, R * (0.14 + 0.05 * r()), 4, 0.8, f < 0.4 ? 3 : 2)
  }
  // the hem: branchlet ends hanging under the bough, in scallops (each a drooping finger of needles)
  const nh = 11 + 4 * (M - 1)
  for (let i = 0; i < nh; i++) {
    const u = 0.06 + 0.9 * (i / (nh - 1)) + (r() - 0.5) * 0.04, [x, y] = at(u), d = dirAt(u)
    const dep = below(u) * (0.75 + 0.25 * r())
    const hx = x + dep * (0.25 + 0.2 * u), hy = y + dep
    wood.push([x, y, hx, hy])
    // (the finger: needles all down its length, then its tip, pointing down and out)
    const a = DOWN - 0.5 + d * 0.4 + (r() - 0.5) * 0.25
    for (let s = 0; s < 3; s++) { const f = (s + 0.5) / 3; tuft(x + (hx - x) * f, y + (hy - y) * f, a + (s % 2 ? 0.75 : -0.75), R * 0.11, 2, 0.5, 1) }
    tuft(hx, hy, a, R * (0.13 + 0.05 * r()), 5, 0.7, 5)
  }
  // the upper side: needles standing out along the top of the bough, in the light
  for (let i = 0; i < 8 * M; i++) {
    const u = 0.08 + 0.84 * (i / (13 * M)) + (r() - 0.5) * 0.04, [x, y] = at(u), d = dirAt(u)
    tuft(x, y - above(u) * (0.3 + 0.5 * r()), d - 0.25 + (r() - 0.5) * 0.4, R * (0.13 + 0.05 * r()), 3, 0.8, 3)
  }
  // the new growth at the end, and at the ends of the branchlets out toward it
  { const [x, y] = at(1), d = dirAt(1); tuft(x, y, d + 0.1, R * 0.16, 6, 1.3, 4) }
  for (let i = 0; i < 4; i++) { const u = 0.62 + 0.3 * r(), [x, y] = at(u), d = dirAt(u); tuft(x + R * 0.04, y - above(u) * 0.6, d - 0.2 + (r() - 0.5) * 0.5, R * 0.11, 3, 0.9, 4) }
  sp = { top, bot, wood, needles }
  sprays.set(key, sp)
  return sp
}

/** A family's colours in a spray at light k (0 deep shade .. 1 full sun): the spruce's deep blue-green, the fir's a little greener. */
function tones(fam: number, k: number, deepFam: number) {
  // (a fir's yellow-green, FAM.green, well away from the spruce's blue-green; a blue spruce's
  // silvery blue, FAM.lime here, greyer and paler at its tips)
  const h = fam === deepFam ? -12 : fam === FAM.green ? -44 : fam === FAM.lime ? 16 : 0
  const sk = fam === FAM.lime ? 0.68 : fam === FAM.green ? 1.12 : 1, lk = fam === FAM.lime ? 3 : fam === FAM.green ? 1.5 : 0
  return {
    body: hsl(194 + h * 0.5, 40 * sk, 8 + 9 * k),
    far: hsl(194 + h, 36 * sk, 10 + 11 * k + lk * 0.5),
    near: hsl(174 + h, 38 * sk, 13 + 14 * k + lk),
    hem: hsl(188 + h, 38 * sk, 11 + 12 * k + lk * 0.5),
    hemTip: hsl(178 + h, 36 * sk, 15 + 15 * k + lk),
    lit: hsl(164 + h, 38 * sk, 17 + 19 * k + lk * 1.5),
    // (the tips and the sun on them only a little lighter than the needles under them: a pale rim
    // round every spray reads as plastic)
    tip: hsl(152 + h, 40 * sk, 21 + 18 * k + lk * 2.5),
    sun: `rgba(255,236,176,${(0.05 + 0.22 * k * k).toFixed(3)})`,
  }
}

/**
 * A bough spray of a spruce or fir: a drooping axis with branchlets off both flanks, every one
 * clothed in short needles, the far flank in shade, the near one hanging under it, the upper
 * needles lit and the new growth at the tips lighter still. Variants: 0 and 2 droop to the right,
 * 1 and 3 (the same two, mirrored) to the left. `fam` is the colour family, `deepFam` the one that
 * reads as a fir's greener needles.
 */
export function paintBough(g: CanvasRenderingContext2D, cx: number, cy: number, fam: number, shade: number, shades: number, variant: number, R: number, cell: number, deepFam: number, lw = 1) {
  if (shade === 0) { paintCore(g, cx, cy, fam, variant, R, cell, deepFam); return }
  const k = (shade - 1) / (shades - 2)
  const sp = sprayOf(variant >> 1, R)
  const T = tones(fam, k, deepFam)
  g.save()
  g.beginPath(); g.rect(cx - cell / 2, cy - cell / 2, cell, cell); g.clip()
  g.translate(cx, cy)
  if (variant & 1) g.scale(-1, 1)
  g.lineCap = 'round'; g.lineJoin = 'round'
  // the shade inside the spray: soft, and inside its needles (a solid blob stamped hundreds of times is a lattice)
  g.beginPath(); g.moveTo(sp.top[0], sp.top[1])
  for (let i = 2; i < sp.top.length; i += 2) g.lineTo(sp.top[i], sp.top[i + 1])
  for (let i = sp.bot.length - 2; i >= 0; i -= 2) g.lineTo(sp.bot[i], sp.bot[i + 1] - R * 0.08)
  g.closePath(); g.fillStyle = T.body; g.fill()
  const stroke = (part: number, col: string, w: number, dx = 0, dy = 0) => {
    const nd = sp.needles
    g.beginPath()
    for (let i = 0; i < nd.length; i += 5) if (nd[i + 4] === part) { g.moveTo(nd[i] + dx, nd[i + 1] + dy); g.lineTo(nd[i + 2] + dx, nd[i + 3] + dy) }
    g.strokeStyle = col; g.lineWidth = w * lw; g.stroke()
  }
  stroke(0, T.far, 1.5)
  // the wood, thin and mostly hidden
  g.beginPath()
  for (const p of sp.wood) { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]) }
  g.strokeStyle = hsl(16, 24, 9 + 9 * k); g.lineWidth = 1.2 * lw; g.stroke()
  stroke(2, T.near, 1.5)
  stroke(1, T.hem, 1.4)
  stroke(5, T.hemTip, 1.3)
  stroke(3, T.lit, 1.3)
  stroke(4, T.tip, 1.2)
  // the sun on the upper needles
  if (k > 0.3) { stroke(3, T.sun, 1, 0, -0.5); stroke(4, T.sun, 1, 0, -0.4) }
  g.restore()
}

/**
 * The shade inside a tier (the atlas's darkest row): a dark mass of needles the shape of a spray's
 * underside, deep blue-green, its edge all needle tips. Its tier's sprays are stamped over it.
 */
function paintCore(g: CanvasRenderingContext2D, cx: number, cy: number, fam: number, variant: number, R: number, cell: number, deepFam: number) {
  const r = srng(613 + variant * 97)
  const h = fam === deepFam ? -10 : fam === FAM.green ? -30 : fam === FAM.lime ? 10 : 0
  g.save()
  g.beginPath(); g.rect(cx - cell / 2, cy - cell / 2, cell, cell); g.clip()
  g.translate(cx, cy)
  if (variant & 1) g.scale(-1, 1)
  // a lumpy crescent, drooping outward
  const pts: number[] = []
  const N = 22
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    const rx = R * 0.78, ry = R * 0.42
    const lump = 1 + 0.12 * Math.sin(a * 3 + variant * 1.7) + 0.08 * Math.sin(a * 5 + variant)
    const x = Math.cos(a) * rx * lump, y = Math.sin(a) * ry * lump + (Math.cos(a) * R * 0.16) + R * 0.04
    pts.push(x, y)
  }
  const body = (col: string, s: number, dy: number) => {
    g.beginPath()
    for (let i = 0; i < pts.length; i += 2) { const x = pts[i] * s, y = pts[i + 1] * s + dy; if (i) g.lineTo(x, y); else g.moveTo(x, y) }
    g.closePath(); g.fillStyle = col; g.fill()
  }
  // (its edge soft, in steps: where a clearing shows it, a hard dark shape reads as a cut-out wedge)
  g.globalAlpha = 0.3; body(hsl(190 + h, 30, 12), 1.14, -R * 0.02)
  g.globalAlpha = 0.45; body(hsl(190 + h, 30, 12), 1.06, -R * 0.01)
  g.globalAlpha = 1
  body(hsl(190 + h, 30, 12), 0.96, 0)
  body(hsl(196 + h, 32, 9.5), 0.72, R * 0.05)
  // its edge in needle tips, all round (no smooth outline: it shows between the sprays)
  g.lineCap = 'round'
  g.beginPath()
  for (let i = 0; i < pts.length; i += 2) {
    for (let q = 0; q < 3; q++) {
      const j = (i + 2) % pts.length, f = (q + r()) / 3
      const x = pts[i] + (pts[j] - pts[i]) * f, y = pts[i + 1] + (pts[j + 1] - pts[i + 1]) * f
      const a = Math.atan2(y - R * 0.1, x) + (r() - 0.5) * 0.9 + (y > 0 ? 0.4 : 0)
      const l = R * (0.06 + 0.06 * r())
      g.moveTo(x - Math.cos(a) * l * 0.4, y - Math.sin(a) * l * 0.4); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
    }
  }
  g.strokeStyle = hsl(186 + h, 28, 14); g.lineWidth = 1.4; g.stroke()
  g.restore()
}

/** Snow lying along the upper side of a spray (paintBough's, same variants), blue where it thins. */
export function paintBoughSnow(g: CanvasRenderingContext2D, cx: number, cy: number, variant: number, R: number, cell: number) {
  const sp = sprayOf(variant >> 1, R)
  g.save()
  g.beginPath(); g.rect(cx - cell / 2, cy - cell / 2, cell, cell); g.clip()
  g.translate(cx, cy)
  if (variant & 1) g.scale(-1, 1)
  const a = sp.top, n = a.length / 2
  // a ridge along the spray's top, thickest in the middle, thinning to nothing at either end
  const ridge = (dy: number, col: string, w: number) => {
    g.beginPath()
    for (let i = 0; i < n; i++) { const u = i / (n - 1); const y = a[i * 2 + 1] - R * (0.02 + 0.12 * Math.pow(Math.sin(Math.PI * u), 0.8)) * w + dy; if (i) g.lineTo(a[i * 2], y); else g.moveTo(a[i * 2], y) }
    for (let i = n - 1; i >= 0; i--) { const u = i / (n - 1); g.lineTo(a[i * 2], a[i * 2 + 1] + R * 0.05 * Math.sin(Math.PI * u) + dy) }
    g.closePath(); g.fillStyle = col; g.fill()
  }
  ridge(R * 0.04, 'rgba(168,186,218,.92)', 1)
  ridge(0, 'rgba(247,250,255,.98)', 0.88)
  g.restore()
}
