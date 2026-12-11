// The year as a tree. The trunk rises through the year, forking into a few big limbs; each week
// with commits grows a branch off the limb of its stretch of the year (longer for busier weeks),
// commits are leaves, releases are flowers, the people (or projects) arriving for the first time
// are birds, the busiest day is a golden fruit, and a long stretch with no commits leaves the
// trunk bare and brings the weather of its season (weather.ts). Every element carries the day it appears and the real fact it
// stands for. Only the shapes are invented; the counts and dates are the data.
//
// Geometry is in "tree space": the base of the trunk at (0, 0), y up, the finished tree about 1
// tall. The whole tree grows from a sapling to that size over the year (`scale(t)`), the way a
// real tree does, so positions here are where things sit on the finished tree.
import type { YearData } from '../data'
import { MONTHS, fmtDate, fmtHour, fmtNum } from '../data'
import { addDays, dayOfYear, runsAndGaps } from '../sim'
import { placeCritters, type Critter } from './critters'
import { SEASONS, seasonOf } from './weather'
import { drape } from './willowShape'
import { coniferBase, coniferFill, coniferLight, coniferLook, coniferOrder, coniferSpire, coniferTier, tiersFor, type TierCtx } from './conifer'

export type Species = 'cherry' | 'oak' | 'willow' | 'evergreen' | 'sapling'

/** A piece of wood: a polyline, the day each point is reached, and how it tapers. */
export interface Branch {
  xs: Float32Array; ys: Float32Array; ts: Float32Array
  /** Radius along the branch as a share of its base radius. */
  taper: Float32Array
  /** 0 trunk, 1 limb, 2 a week's branch, 3 twig, 4 root */
  kind: 0 | 1 | 2 | 3 | 4
  /** The branch it grows from, and where along it (point index). */
  parent: number; at: number
  /** Which units feed this branch (their commits make it thick): [from, to) into `units`. */
  u0: number; u1: number
  /** Share of that flow (twigs carry part of their week's). */
  share: number
  /** The limb this belongs to (it lengthens through the year), or -1 for the trunk and roots. */
  limb: number
  /** Toward the viewer (+1) or away (-1): back branches are painted behind the trunk. */
  z: number
}
/** A limb lengthens from `lam0` of its size when it appears to its full size at the year's end. */
export interface Limb { ax: number; ay: number; tb: number; pb: number; lam0: number }
export interface Leaf {
  x: number; y: number; r: number; a: number; t: number; hue: number; light: number; week: number
  /** How lit this clump is with the sun on the left / on the right, 0..1. */
  sl: number; sr: number
  /** Toward the viewer (+1) or away (-1). */
  d: number
  /** Fixed per-leaf randoms: colour family, autumn turn, sprite variant. */
  h1: number; h2: number; v: number
  /** Where it sits on the finished tree, and on which limb (x, y are where it is on the day last posed). */
  bx: number; by: number; limb: number
  /** The wood it grows from: the branch and the point along it. */
  ab: number; ai: number
  /** In the close view (paint.ts): 1 drawn as a twig of single leaves, 2 part of the blurred deep of the crown, 0 not drawn. */
  nk?: number
}
export interface Posed { x: number; y: number; bx: number; by: number; limb: number; /** The branch it sits on, if it sits on one, and the point along it. */ ab?: number; ai?: number }
export interface Flower extends Posed {
  t: number; label: string; date: string; v: number
  /** The season it was released in (0 winter, 1 spring, 2 summer, 3 autumn): its colours. */
  s: number
}
export interface Bird extends Posed { t: number; name: string; date: string; color: string; flip: boolean }
export interface Fruit extends Posed { t: number; date: string; n: number }
export interface Week { start: string; len: number; commits: number; days: number; msgs: string[] }
export interface Gap { t0: number; t1: number; len: number }
/** A week (or day) with commits: when it starts growing, for how long, and how much. */
export interface Unit { week: number; t0: number; grow: number; commits: number }
export interface Style {
  kind: Species
  /** The first and last limb heights on the trunk. */
  zA: number; zB: number
  /** The crown, an ellipse the limbs reach into. */
  cx: number; cy: number; rx: number; ry: number
  trunkR: number; shoot: number; droop: number; gnarl: number
  /** Leaf colours: the green families used in spring and summer, and the autumn ones (empty: no autumn). */
  greens: number[]; autumn: number[]
  /** The three colours a twig turns through in autumn (paint.ts turnFam), if not its kind's. */
  turns?: number[]
  /** A willow's own draw of its kind's looks (willow.ts: its gold, how long its curtains, how they part), 0..1. */
  seed?: number
  /** Its bark's colours in daylight (draw.ts), and what is drawn on it (bark.ts): a birch's dark marks across the grain. */
  bark?: { body: number[]; light: number[]; shadow: number[]; marks?: 'birch' | 'cherry' }
  /** The leaf of its far clumps (sprites.ts LeafShape), if not the plain broad one. */
  leaf?: 'oval' | 'small' | 'fine'
}
export interface TreeModel {
  branches: Branch[]; units: Unit[]; limbs: Limb[]
  /** How long each limb is on day t, as a share of its finished length. */
  lam: (i: number, t: number) => number
  /** Move the leaves, flowers, birds and fruit to where they are on day t (their x and y). */
  pose: (t: number) => void
  leaves: Leaf[]; flowers: Flower[]; birds: Bird[]; fruit: Fruit | null
  /** The little lives in the tree (critters.ts). */
  critters: Critter[]
  /** Leaves in painting order, back (shaded) to front (lit). */
  order: Leaf[]
  weeks: Week[]; gaps: Gap[]; start: number; end: number; height: number
  /** The finished tree's extent, in tree space. */
  bounds: { minX: number; maxX: number; maxY: number }
  /** How big the whole tree is on day t, 0..1 of its finished size. */
  scale: (t: number) => number
  /** How far up the trunk the year has reached on day t (tree space): where its newest limb leaves it. */
  trunkAt: (t: number) => number
  /** The top of the trunk's leading shoot on day t, and how long that shoot is (both tree space). */
  tipAt: (t: number) => number
  leadAt: (t: number) => number
  commitsBy: (t: number) => number
  style: Style
  total: number
  name: { title: string; why: string[]; noun: string; word: string; hour: number; hourWhy: string; nounWhy: string }
  /** How big the tree is on the first day, and why. */
  sapling: { size: number; date: string; line: string }
}

function rng(seed: string) {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19) }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const smooth01 = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u) }
const lerp = (a: number, b: number, f: number) => a + (b - a) * f

const BIRD_COLORS = ['#e8553e', '#3d7fd9', '#f2b632', '#8a4fd8', '#2fa37a', '#e27bb1', '#5b6b7a', '#ff8a3d']

// leaf colour families (indices into the sprite palette in draw.ts)
export const FAM = { lime: 0, green: 1, deep: 2, olive: 3, gold: 4, orange: 5, red: 6, crimson: 7, pine: 8, butter: 9, russet: 10 } as const

function styleFor(noun: string): Style {
  const base = { cx: 0, greens: [FAM.green, FAM.deep, FAM.green, FAM.olive], autumn: [FAM.gold, FAM.orange, FAM.red, FAM.orange] }
  switch (noun) {
    case 'Cherry': return { ...base, kind: 'cherry', zA: 0.25, zB: 0.5, cy: 0.66, rx: 0.52, ry: 0.31, trunkR: 0.05, shoot: 0.2, droop: 0, gnarl: 0.05, autumn: [FAM.orange, FAM.gold, FAM.red, FAM.orange, FAM.crimson] }
    case 'Willow': return { ...base, kind: 'willow', zA: 0.22, zB: 0.38, cy: 0.6, rx: 0.56, ry: 0.32, trunkR: 0.066, shoot: 0.26, droop: 1, gnarl: 0.07, greens: [FAM.lime, FAM.green, FAM.lime, FAM.green], autumn: [FAM.gold, FAM.butter, FAM.gold, FAM.gold] }
    case 'Evergreen': return { ...base, kind: 'evergreen', zA: 0.12, zB: 0.66, cy: 0.56, rx: 0.32, ry: 0.46, trunkR: 0.03, shoot: 0.15, droop: 0.35, gnarl: 0.02, greens: [FAM.pine, FAM.deep, FAM.pine, FAM.pine], autumn: [], bark: { body: [94, 72, 64], light: [170, 140, 120], shadow: [38, 28, 32] } }
    case 'Birch': return { ...base, kind: 'oak', zA: 0.28, zB: 0.52, cy: 0.66, rx: 0.4, ry: 0.36, trunkR: 0.042, shoot: 0.2, droop: 0.1, gnarl: 0.03, greens: [FAM.lime, FAM.green, FAM.lime, FAM.olive], autumn: [FAM.gold, FAM.gold, FAM.olive, FAM.gold] }
    case 'Honey Locust': return { ...base, kind: 'oak', zA: 0.24, zB: 0.46, cy: 0.64, rx: 0.56, ry: 0.3, trunkR: 0.052, shoot: 0.22, droop: 0.15, gnarl: 0.06, greens: [FAM.lime, FAM.green, FAM.olive, FAM.lime], autumn: [FAM.gold, FAM.gold, FAM.orange, FAM.gold] }
    case 'Sapling': return { ...base, kind: 'sapling', zA: 0.3, zB: 0.5, cy: 0.68, rx: 0.38, ry: 0.3, trunkR: 0.036, shoot: 0.18, droop: 0, gnarl: 0.04, greens: [FAM.lime, FAM.green, FAM.lime, FAM.green] }
    default: return { ...base, kind: 'oak', zA: 0.24, zB: 0.47, cy: 0.63, rx: 0.54, ry: 0.35, trunkR: 0.06, shoot: 0.22, droop: 0, gnarl: 0.08, autumn: [FAM.gold, FAM.orange, FAM.gold, FAM.red] }
  }
}

// What makes each kind of tree look like itself when it's finished, over its shape (styleFor): the
// colours it turns in autumn, its bark, and how its crown sits. Every repo's tree is a whole tree,
// so these (and its own limbs) are what tell one from another at a glance.
const LOOKS: Record<string, Pick<Style, 'turns' | 'bark' | 'leaf'> & { alt?: number[][]; rx?: number; ry?: number; cy?: number; zA?: number; trunk?: number }> = {
  // crimson and scarlet over reddish bark with a sheen, a broad rounded crown
  Cherry: { leaf: 'oval', turns: [FAM.orange, FAM.red, FAM.crimson], alt: [[FAM.gold, FAM.orange, FAM.red], [FAM.red, FAM.crimson, FAM.crimson]], bark: { body: [116, 64, 56], light: [196, 136, 116], shadow: [52, 26, 30], marks: 'cherry' } },
  // butter yellow on white bark marked with black; slender, a narrow upright crown
  Birch: { leaf: 'small', turns: [FAM.gold, FAM.butter, FAM.butter], alt: [[FAM.butter, FAM.gold, FAM.gold], [FAM.gold, FAM.orange, FAM.gold]], bark: { body: [206, 200, 190], light: [250, 246, 236], shadow: [112, 106, 118], marks: 'birch' }, rx: 0.84, ry: 1.1, cy: 0.03, zA: 0.04 },
  // clear gold, light and wide, on dark furrowed bark
  'Honey Locust': { leaf: 'fine', turns: [FAM.butter, FAM.gold, FAM.gold], alt: [[FAM.gold, FAM.orange, FAM.gold], [FAM.butter, FAM.butter, FAM.gold]], bark: { body: [86, 74, 70], light: [158, 142, 128], shadow: [36, 30, 32] }, rx: 1.08, ry: 0.9 },
  // russet and bronze, a massive spreading crown on grey bark
  'Thunder Oak': { turns: [FAM.orange, FAM.russet, FAM.russet], alt: [[FAM.gold, FAM.russet, FAM.russet], [FAM.russet, FAM.orange, FAM.russet]], bark: { body: [100, 92, 84], light: [172, 160, 142], shadow: [42, 36, 36] }, rx: 1.06, cy: -0.02 },
  // (crimson and scarlet are the cherry's alone: an oak turns ochre and orange, a thunder oak bronze)
  Oak: { turns: [FAM.gold, FAM.gold, FAM.orange], alt: [[FAM.gold, FAM.orange, FAM.gold], [FAM.gold, FAM.russet, FAM.orange]] },
  // a young tree: slim, an upright egg of a crown, gold to orange
  Sapling: { turns: [FAM.butter, FAM.gold, FAM.gold], alt: [[FAM.butter, FAM.butter, FAM.gold], [FAM.gold, FAM.orange, FAM.gold]], rx: 0.84, ry: 1.14, cy: 0.02, trunk: 0.95 },
  // lemon to gold, falling in curtains; furrowed grey-brown bark
  Willow: { turns: [FAM.butter, FAM.gold, FAM.gold], alt: [[FAM.gold, FAM.butter, FAM.gold]], bark: { body: [104, 90, 76], light: [176, 160, 136], shadow: [44, 36, 38] } },
}

/** Sample a cubic Bezier into n points. */
function bezier(p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number], n: number) {
  const xs = new Float32Array(n), ys = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), v = 1 - u
    xs[i] = v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0]
    ys[i] = v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1]
  }
  return { xs, ys }
}
const rot = (x: number, y: number, a: number): [number, number] => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
const norm = (x: number, y: number): [number, number] => { const l = Math.hypot(x, y) || 1; return [x / l, y / l] }
function taper(n: number, keep: number, pow = 1) {
  const a = new Float32Array(n)
  for (let i = 0; i < n; i++) a[i] = 1 - (1 - keep) * Math.pow(i / (n - 1), pow)
  return a
}

export function buildTree(data: YearData): TreeModel {
  const rand = rng(data.repo?.fullName ?? data.owner)
  const y = data.year, last = data.sim.lastDay
  const days = data.days
  const active = Object.keys(days).filter((d) => d.startsWith(String(y)) && d <= last && days[d] > 0).sort()
  const firstActive = active[0] ?? `${y}-01-01`
  const born = data.repo && data.repo.createdAt.startsWith(String(y)) ? data.repo.createdAt : null
  const startDate = born && born < firstActive ? born : addDays(firstActive, -3) < `${y}-01-01` ? `${y}-01-01` : addDays(firstActive, -3)
  const start = dayOfYear(startDate), end = dayOfYear(last)
  const span = Math.max(1, end - start)

  // cumulative commits by day, for the counter, the trunk's thickness and the tree's size
  const cum: number[] = []
  let acc = 0
  for (let t = 0; t <= end; t++) { acc += days[addDays(`${y}-01-01`, t)] || 0; cum[t] = acc }
  const commitsBy = (t: number) => cum[Math.max(0, Math.min(end, Math.floor(t)))] ?? 0
  const before = commitsBy(start - 1)
  const total = Math.max(1, commitsBy(end) - before)

  // the sapling: an older repo starts the year as a bigger sapling; one born this year starts as a seed
  const created = data.repo?.createdAt
  const ageDays = created && !born ? Math.max(0, dayOfYear(startDate) + (y - +created.slice(0, 4)) * 365 - dayOfYear(created)) : 0
  const sap = born ? 0.05 : data.repo ? Math.min(0.2, 0.08 + 0.035 * Math.log2(1 + ageDays / 60)) : 0.16
  const years = Math.floor(ageDays / 365), months = Math.floor((ageDays % 365) / 30.4)
  const age = years ? `${years}-year${months ? `, ${months}-month` : ''}` : `${Math.max(1, months)}-month`
  const sapling = {
    size: born ? 0.02 : sap, date: startDate,
    line: !data.repo ? `@${data.owner} starts ${y} with years of code already planted.`
      : born ? `${data.repo.name} doesn't exist yet. It's planted on ${fmtDate(created!)}.`
      : `${data.repo.name} was planted on ${fmtDate(created!)}, ${created!.slice(0, 4)}. On ${fmtDate(startDate)} it's a ${age}-old sapling.`,
  }
  // growth: a fifth by time, the rest by a smoothed commit curve so busy stretches lift smoothly without staircase jolts
  const timeF = (t: number) => clamp01((t - start) / span)
  const smoothCommit = (() => {
    const n = Math.max(2, Math.ceil(span) + 2)
    let rate = new Float64Array(n)
    for (let i = 0; i < n; i++) rate[i] = Math.max(0, commitsBy(start + i) - commitsBy(start + i - 1))
    const rad = Math.max(1, Math.min(6, Math.floor(span / 14)))
    for (let pass = 0; pass < 3; pass++) {
      const next = new Float64Array(n)
      for (let i = 0; i < n; i++) {
        let s = 0, c = 0
        for (let k = -rad; k <= rad; k++) { const j = i + k; if (j >= 0 && j < n) { s += rate[j]; c++ } }
        next[i] = s / c
      }
      rate = next
    }
    const cum = new Float64Array(n)
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + rate[i]
    const tot = cum[n - 1] || 1
    for (let i = 0; i < n; i++) cum[i] /= tot
    return cum
  })()
  const commitF = (t: number) => {
    const u = Math.max(0, Math.min(smoothCommit.length - 1, t - start))
    const i = Math.floor(u), f = u - i
    return i + 1 < smoothCommit.length ? smoothCommit[i] + (smoothCommit[i + 1] - smoothCommit[i]) * f : smoothCommit[i]
  }
  const progress = (t: number) => 0.2 * timeF(t) + 0.8 * commitF(t)
  // most of the size comes early (a young tree shoots up, a mature one fills out), so the tree
  // holds the screen all year instead of staying small until autumn
  const scale = (t: number) => sap + (1 - sap) * Math.pow(progress(t), 0.55)

  // weeks (Sunday-based, like GitHub), with the commit messages we can quote; days for a short year
  const unit = span <= 100 ? 1 : 7
  const unitStart = (d: string) => (unit === 1 ? d : weekStart(d))
  const quotes = new Map<string, string[]>()
  const addQuote = (d: string, m: string) => { const k = unitStart(d); if (!quotes.has(k)) quotes.set(k, []); quotes.get(k)!.push(m) }
  if (data.repo) for (const c of data.repo.msgs) addQuote(c.date, c.msg)
  else for (const s of data.shifts) for (const c of s.deck) addQuote(c.date, `${c.msg} (${s.name})`)
  const weeks: Week[] = []
  for (let d = unitStart(startDate); d <= last; d = addDays(d, unit)) {
    let commits = 0, n = 0
    for (let i = 0; i < unit; i++) { const v = days[addDays(d, i)] || 0; if (v && addDays(d, i) <= last) { commits += v; n++ } }
    weeks.push({ start: d, len: unit, commits, days: n, msgs: quotes.get(d) ?? [] })
  }
  const units: Unit[] = []
  weeks.forEach((w, k) => {
    if (!w.commits) return
    // (a first week that began last December starts with the year, not at day 361 of it)
    const t0 = Math.max(start, w.start.slice(0, 4) < String(data.year) ? start : dayOfYear(w.start))
    units.push({ week: k, t0, grow: unit === 1 ? 1.2 : Math.max(4, Math.min(10, w.days * 2)), commits: w.commits })
  })
  // A young repo (a few busy days) would make a stick with two twigs. Every tree is a whole tree when
  // it's finished, so its days grow enough branches for a real crown: each day (or week) its share of
  // them by its commits, one after another through that day. What the small repo keeps as its own is
  // when those days were, how they shared the work, the slimmer trunk, and the kind of tree.
  const MIN_UNITS = 14
  /** For a split young repo: which of its days (or weeks) each branch grew on. */
  const dayOf: number[] = []
  if (units.length && units.length < MIN_UNITS) {
    const tot = units.reduce((a, u) => a + u.commits, 0) || 1
    const raw = units.map((u) => (MIN_UNITS * u.commits) / tot)
    const parts = raw.map((r) => Math.max(1, Math.floor(r)))
    // (largest remainders take the rest, so the busiest days get the extra branches)
    const byRem = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0])
    for (let k = 0, left = MIN_UNITS - parts.reduce((a, b) => a + b, 0); left > 0; k++, left--) parts[byRem[k % byRem.length][1]]++
    const split: Unit[] = []
    units.forEach((u, j) => {
      const n = parts[j]
      for (let i = 0; i < n; i++) { split.push({ ...u, t0: u.t0 + (i / n) * u.grow * 0.6, commits: u.commits / n }); dayOf.push(j) }
    })
    units.splice(0, units.length, ...split)
  }
  const maxU = Math.max(1e-6, ...units.map((u) => u.commits))
  // (how big a unit is next to the biggest: split parts are measured against each other, not the whole day)
  const relOf = (u: Unit) => Math.pow(u.commits / maxU, 0.4)
  const leafCount0 = (u: Unit) => Math.max(2, Math.min(70, Math.round(2 + 3.2 * Math.sqrt(u.commits))))
  const nLeaves0 = units.reduce((a, u) => a + leafCount0(u), 0)
  // (and enough leaves to fill that crown: a small repo's leaves are as many as a mid-sized one's, a
  // little bigger each, so its crown is as full; a busy year's crown is the same size, made of more and smaller)
  const LEAF_MIN = 280
  const leafBoost = Math.max(1, LEAF_MIN / Math.max(1, nLeaves0))
  const leafCount = (u: Unit) => Math.max(2, Math.round(leafCount0(u) * leafBoost))
  const nLeaves = units.reduce((a, u) => a + leafCount(u), 0)

  // the shape of this kind of tree, a little narrower when there are fewer leaves to fill it
  const name = treeName(data)
  const st = styleFor(name.noun)
  {
    const look = LOOKS[name.noun]
    if (look) {
      // (two repos that grow the same kind of tree still aren't twins: each turns its own mix of
      // the kind's colours, and its crown is a little wider or taller)
      const vr = rng((data.repo?.fullName ?? data.owner) + '#look')
      const pick = Math.floor(vr() * (1 + (look.alt?.length ?? 0)))
      if (look.turns) st.turns = pick ? look.alt![pick - 1] : look.turns
      if (st.kind !== 'evergreen') { st.rx *= 0.93 + 0.14 * vr(); st.ry *= 0.94 + 0.12 * vr() }
      // (willows differ more: wider or narrower again, and their own curtains: willow.ts)
      if (st.kind === 'willow') { st.rx *= 0.92 + 0.16 * vr(); st.seed = vr() }
      if (look.bark) st.bark = look.bark
      if (look.leaf) st.leaf = look.leaf
      st.rx *= look.rx ?? 1; st.ry *= look.ry ?? 1; st.trunkR *= look.trunk ?? 1; st.cy += look.cy ?? 0; st.zA += look.zA ?? 0
    }
  }
  // (two evergreens aren't twins either: a blue spruce or a yellow-green fir, broad or slender, its tiers close or open: conifer.ts)
  if (st.kind === 'evergreen') coniferLook(st, rng((data.repo?.fullName ?? data.owner) + '#look'))
  const fill = clamp01(Math.log(Math.max(2, nLeaves)) / Math.log(900))
  st.rx *= 0.62 + 0.38 * fill
  st.ry *= 0.85 + 0.15 * fill
  // (the trunk still says how much grew: a few commits make a wand, five thousand a trunk)
  st.trunkR *= Math.min(1.05, 0.6 + 0.45 * Math.pow(total / 5000, 0.25))
  let lean = (rand() - 0.5) * 0.05
  // (which side the first limb leaves on: they alternate)
  const side0 = rand() < 0.5 ? -1 : 1
  // (small repos of one kind would be near twins, with little history to tell them apart: the less
  // history there is, the more each repo's own seed shapes it: its lean, how its trunk bends, how
  // high its crown starts, how wide and where it spreads. A big year is shaped by its year alone.)
  const vs = rng((data.repo?.fullName ?? data.owner) + '#shape')
  const vw = st.kind === 'evergreen' || st.kind === 'willow' ? 0 : clamp01(1.2 - 0.4 * Math.log10(Math.max(1, total)))
  const vsr = () => (vs() - 0.5) * vw
  lean += vsr() * 0.24
  const bendA = 1 + vsr() * 2.2, bendF = 6 + vsr() * 4
  { const dz = vsr() * 0.16; st.zA += dz; st.cy += dz * 0.5 }
  st.rx *= 1 + vsr() * 0.45; st.ry *= 1 + vsr() * 0.36; st.cx += vsr() * 0.14
  const spread = 1 + vsr() * 0.4

  // limbs: the active weeks in a few unbroken stretches of the year, each stretch one limb
  // (a young repo's limbs are its days: each day's work one limb, the busiest days two, so the crown
  // leans the way the work went: one big day is one big limb, an even few days an even crown)
  const nDays = dayOf.length ? dayOf[dayOf.length - 1] + 1 : 0
  const L = st.kind === 'evergreen' ? tiersFor(nDays, units.length, st) : nDays ? Math.max(3, Math.min(6, nDays)) : units.length <= 2 ? 1 : Math.max(2, Math.min(6, Math.round(1.05 * Math.sqrt(units.length))))
  const groups: Unit[][] = Array.from({ length: L }, () => [])
  if (nDays && nDays <= L) {
    const dayC = Array.from({ length: nDays }, (_, j) => units.reduce((a, u, i) => a + (dayOf[i] === j ? u.commits : 0), 0))
    const dayN = Array.from({ length: nDays }, (_, j) => dayOf.filter((d) => d === j).length)
    const per = dayC.map(() => 1)
    for (let left = L - nDays; left > 0; left--) {
      let best = -1
      for (let j = 0; j < nDays; j++) if (per[j] < dayN[j] && (best < 0 || dayC[j] / per[j] > dayC[best] / per[best])) best = j
      if (best < 0) break
      per[best]++
    }
    let gi = 0
    for (let j = 0; j < nDays; j++) {
      const mine = units.filter((_, i) => dayOf[i] === j)
      for (let k = 0; k < per[j]; k++) groups[gi++].push(...mine.slice(Math.round((k * mine.length) / per[j]), Math.round(((k + 1) * mine.length) / per[j])))
    }
  } else {
    const tot = units.reduce((a, u) => a + u.commits, 0) || 1
    let c = 0
    units.forEach((u, i) => {
      const share = 0.45 * (c / tot) + 0.55 * (i / units.length)
      let gi = Math.min(L - 1, Math.floor(share * L))
      // never leave a limb empty
      gi = Math.max(gi, L - (units.length - i))
      for (let k = 0; k < gi; k++) if (!groups[k].length) { gi = k; break }
      groups[gi].push(u)
      c += u.commits
    })
  }
  const live = groups.filter((g) => g.length)
  // The stretch (or day) that did most of the work grows the biggest limb: it reaches furthest and
  // widest, and the whole tree leans its way, so a year with one great push looks it and an even
  // year is an even dome. (0 for a limb with only its fair share, 1 for one that did it all.)
  const liveC = live.map((g) => g.reduce((a, u) => a + u.commits, 0))
  const allC = liveC.reduce((a, b) => a + b, 0) || 1
  const domOf = (gi: number) => (live.length > 1 ? clamp01((liveC[gi] / allC - 1 / live.length) / (1 - 1 / live.length)) : 0)
  const gDom = liveC.indexOf(Math.max(...liveC)), dom = domOf(gDom)
  {
    const sDom = live.length > 1 ? (gDom % 2 ? side0 : -side0) : 0
    lean += sDom * 0.07 * dom
    st.cx += sDom * 0.07 * dom
  }
  // (a conifer grows straight up: its big stretch is a tier that stands out, not a lean)
  if (st.kind === 'evergreen') { lean *= 0.15; st.cx = 0; st.zA = coniferBase(st, liveC, domOf(0)) }

  // the trunk: it climbs through the year and on up into the crown as its leader; each limb leaves
  // it at the height it had reached when that limb's stretch of the year began
  const zEnd = live.length > 1 ? (st.kind === 'willow' ? st.zB : st.cy + st.ry * 0.95) : st.zA
  // The limbs go on leaving the trunk nearly to its top (the highest are short, as on a real tree:
  // the trunk gives itself away into its limbs, it doesn't end in a bare pole). Above the last one
  // there is only the leading shoot. While the tree is still climbing that shoot runs far ahead of
  // the newest limb (AHEAD, below), so up close the trunk goes on up out of the picture.
  const LEAD = live.length > 1 ? Math.min(0.13, (zEnd - st.zA) * 0.2) : 0
  const zJoin = zEnd - LEAD
  // The limbs leave the trunk an even step apart, and the trunk reaches each one's place as that
  // limb's stretch of the year begins: so the climb is steady, a limb at a time, and the limbs are
  // spread up the trunk instead of crowding where a quiet half-year left them.
  const zLimb = (gi: number) => (live.length > 1 ? st.zA + ((zJoin - st.zA) * gi) / (live.length - 1) : zEnd)
  const begins = live.map((g) => g[0].t0)
  const zOf = (t: number) => {
    if (live.length < 2 || t <= begins[0]) return st.zA
    let i = 0
    while (i < begins.length - 1 && begins[i + 1] <= t) i++
    if (i >= begins.length - 1) return zJoin
    return zLimb(i) + (zLimb(i + 1) - zLimb(i)) * clamp01((t - begins[i]) / Math.max(1e-6, begins[i + 1] - begins[i]))
  }
  // (through most of the year it runs further ahead than that, as far as the tree's final height lets it)
  const AHEAD = live.length > 1 ? Math.min(0.42, (zEnd - st.zA) * 0.62) : 0
  const leadAt = (t: number) => { const u = clamp01((t - start) / Math.max(3, span * 0.12)); return Math.min(AHEAD * (0.12 + 0.88 * u * u * (3 - 2 * u)), zEnd - zOf(t)) }
  const zLead = (t: number) => Math.min(zEnd, zOf(t) + leadAt(t))
  const zTop = zEnd
  const bendPh = rand() * 6, bendPh2 = rand() * 6
  // Which side the first limb leaves on (they alternate). The trunk gives a little at every limb,
  // away from it, so it climbs in an easy zigzag rather than as a pole; and at the top it forks:
  // the last limb goes one way and the leading shoot leans the other.
  const sideOf = (gi: number) => (gi % 2 ? side0 : -side0)
  const KINK = live.length > 2 ? Math.min(0.015, (zJoin - st.zA) / (live.length - 1) * 0.13) : 0
  const sstep = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u) }
  const trunkX = (z: number) => {
    // (a conifer's trunk only wavers a little)
    if (st.kind === 'evergreen') return lean * z + (0.0035 * Math.sin(z * 6 + bendPh) + 0.0015 * Math.sin(z * 17 + bendPh2)) * Math.min(1, z * 8)
    let x = lean * z + 0.014 * bendA * Math.sin(z * bendF + bendPh) * Math.min(1, z * 8) + 0.006 * Math.sin(z * 17 + bendPh2) * Math.min(1, z * 8)
    if (live.length > 1) {
      for (let gi = 0; gi < live.length; gi++) x -= sideOf(gi) * KINK * (sstep((z - zLimb(gi) + 0.02) / 0.1) - 0.5)
      if (z > zJoin) x -= sideOf(live.length - 1) * (z - zJoin) * 0.42 * sstep((z - zJoin) / 0.03)
    }
    return x
  }
  const branches: Branch[] = []
  const NT = 40
  {
    const xs = new Float32Array(NT), ys = new Float32Array(NT), ts = new Float32Array(NT)
    // the day the trunk reaches each height
    let d = start
    for (let i = 0; i < NT; i++) {
      const z = (zTop * i) / (NT - 1)
      xs[i] = trunkX(z); ys[i] = z
      if (z <= st.zA + 1e-6) ts[i] = start - 1
      else { while (d < end + 1 && zLead(d) < z) d += 0.25; ts[i] = d }
    }
    // the radius is worked out each frame from what grows above each point; this is only the flare at the foot
    const tp = new Float32Array(NT)
    for (let i = 0; i < NT; i++) tp[i] = 1 + 0.6 * Math.exp(-ys[i] / 0.035)
    branches.push({ xs, ys, ts, taper: tp, kind: 0, parent: -1, at: 0, u0: 0, u1: units.length, share: 1, limb: -1, z: 0 })
  }
  // roots, flaring into the ground
  {
    const nR = 4 + Math.floor(rand() * 2)
    for (let i = 0; i < nR; i++) {
      const side = i % 2 ? 1 : -1, k = Math.floor(i / 2)
      // (a willow's are short and stout: its trunk flares into them, it doesn't stand on boards)
      const len = st.trunkR * (1.6 + rand() * 1.2) * (1 - k * 0.25) * (st.kind === 'willow' ? 0.6 : 1)
      const dx = side * (0.35 + 0.25 * k), x0 = dx * st.trunkR * 0.9
      const { xs, ys } = bezier([x0 * 0.4, 0.05], [x0, 0.018], [x0 + side * len * 0.55, -0.002], [x0 + side * len, -0.012 - rand() * 0.01], 6)
      branches.push({ xs, ys, ts: new Float32Array(6).fill(start - 1), taper: taper(6, 0.15, 0.8), kind: 4, parent: 0, at: 0, u0: 0, u1: units.length, share: 0.2 * (1 - k * 0.3), limb: -1, z: 0 })
    }
  }

  // limbs, their week branches, and the twigs and leaves on those
  const leaves: Leaf[] = []
  const limbs: Limb[] = []
  const unitIndex = new Map(units.map((u, i) => [u, i] as const))
  type Anchor = { b: number; i: number }
  const tipsOf: Anchor[][] = weeks.map(() => [])
  /** Where something could sit in each week's growth: along its branch and at the end of each of its twigs. */
  const seatsOf: Anchor[][] = weeks.map(() => [])
  const leafAnchor: Anchor[] = [], leafDay: number[] = []
  const leafOf: number[][] = weeks.map(() => [])
  const up: [number, number] = [0, 1]
  const theta0 = rand() * Math.PI * 2
  let side = side0
  const gMax = Math.max(1, ...live.map((g) => g.reduce((a, u) => a + u.commits, 0)))
  const clumpR = Math.max(0.022, Math.min(0.05, Math.sqrt((Math.PI * st.rx * st.ry * 4.4) / (Math.PI * Math.max(1, nLeaves)))))
  const phiMax = st.kind === 'evergreen' ? 1.8 : 1.5 * spread
  // (an evergreen's limbs are tiers of boughs round a straight trunk: conifer.ts)
  const E: TierCtx | null = st.kind === 'evergreen' ? {
    rand, st, branches, leaves, limbs, units, weeks, unitIndex, tipsOf, seatsOf, leafOf, leafAnchor, leafDay, live, gMax, domOf,
    zLimb, zEnd, zTop, NT, zOf, leadAt, trunkX, clumpR, fill, relOf, leafCount,
    dayList: (w) => { const out: string[] = []; for (let i = 0; i < unit; i++) { const d = addDays(w.start, i); const v = d <= last ? days[d] || 0 : 0; for (let r = 0; r < Math.ceil(Math.sqrt(v)); r++) out.push(d) } return out },
    tier: [], top: [], across: [], core: [], dark: [], tierZ: [], tierR: [], tierD: [],
  } : null
  live.forEach((grp, gi) => {
    if (E) { coniferTier(E, grp, gi); return }
    const solo = live.length === 1
    const frac = live.length > 1 ? gi / (live.length - 1) : 1
    const gC = grp.reduce((a, u) => a + u.commits, 0)
    const size = Math.sqrt(gC / gMax)
    const z = solo ? zTop : zLimb(gi)
    const ai = Math.max(1, Math.min(NT - 1, Math.round((z / Math.max(zTop, 1e-6)) * (NT - 1))))
    const A: [number, number] = [branches[0].xs[ai], branches[0].ys[ai]]
    // limbs spiral round the trunk (the golden angle, as real ones do): some reach left or right,
    // some toward us or away, which is what fills the middle of a crown seen from the side
    const theta = theta0 + gi * 2.39996
    const ct = Math.cos(theta), z3 = solo ? 0 : Math.sin(theta)
    // sides still alternate, so a crown with few limbs stays balanced
    side = -side
    const s = solo ? (rand() - 0.5) * 0.4 : side
    const dg = domOf(gi)
    const px = solo ? 1 : side * Math.max(0.5 + 0.4 * dg, Math.abs(ct))
    // the low, early limbs spread wide, later ones reach up
    const phi0 = solo ? s * 0.3 : lerp(phiMax, 0.2, Math.pow(frac, 0.85)) + (rand() - 0.5) * 0.12
    const phi = solo ? phi0 : lerp(phi0, Math.max(phi0, 1.08), dg * 0.85)
    const reach = 0.58 + 0.28 * size + 0.32 * dg + rand() * 0.06
    // (its end is on the crown's dome: a limb drawn in toward the middle reaches higher, so the
    // crown rises to a rounded top over the leader instead of ending in a flat shelf)
    const sx = Math.sin(phi) * px
    const T: [number, number] = [st.cx + st.rx * sx * reach, st.cy + st.ry * Math.sqrt(Math.max(0, 1 - sx * sx)) * reach * (1 - 0.12 * Math.abs(z3))]
    // (a willow's dome is round: the early limbs end low on its shoulders, the last near its crown)
    // (and its shoulders are round: a limb that reaches far out ends lower)
    if (st.kind === 'willow' && !solo) T[1] = st.cy + st.ry * Math.min(Math.cos(phi), Math.sqrt(Math.max(0, 1 - (sx * reach) ** 2))) * (0.86 + 0.14 * Math.min(1, reach))
    if (st.kind === 'evergreen') T[1] = Math.max(A[1] + 0.02, A[1] + (T[1] - A[1]) * 0.35)
    if (T[1] < A[1] + 0.03) T[1] = A[1] + 0.03
    const D = Math.hypot(T[0] - A[0], T[1] - A[1])
    // they sweep out of the trunk at a wide angle (wider low down), then curve up toward the crown's edge
    const willow = st.kind === 'willow'
    const a0 = solo ? s * 0.4 : s * lerp(1.22, 0.86, frac) * Math.max(0.72, Math.abs(px)) * (st.kind === 'evergreen' ? 1.1 : willow ? 0.5 : 1)
    const d0 = rot(up[0], up[1], -a0)
    const out = norm(T[0] - st.cx, T[1] - st.cy * 0.8)
    // (a willow's go up steeply and arch over at the top, a fountain: they reach their end heading out and down)
    const d1 = willow ? norm(T[0] >= A[0] ? 1 : -1, -0.3) : norm(out[0] * 0.45 + up[0] * 0.55, out[1] * 0.45 + up[1] * 0.55)
    const NL = 18
    const { xs, ys } = bezier(A, [A[0] + d0[0] * D * 0.5, A[1] + d0[1] * D * 0.5], [T[0] - d1[0] * D * 0.34, T[1] - d1[1] * D * 0.34], T, NL)
    // a little wander, so no limb is a clean curve
    const ph = rand() * 6, amp = D * st.gnarl
    for (let i = 1; i < NL; i++) {
      const u = i / (NL - 1)
      const [tx, ty] = norm(xs[Math.min(NL - 1, i + 1)] - xs[i - 1], ys[Math.min(NL - 1, i + 1)] - ys[i - 1])
      const w = amp * Math.sin(u * Math.PI * 2.2 + ph) * Math.sin(u * Math.PI)
      xs[i] += -ty * w; ys[i] += tx * w
    }
    // the limb grows out over its stretch: it reaches each week's branch as that week begins
    const m = grp.length
    const att = grp.map((_, j) => Math.max(2, Math.min(NL - 2, Math.round(lerp(0.34, 0.9, m === 1 ? 0.6 : j / (m - 1)) * (NL - 1)))))
    const ts = new Float32Array(NL)
    const lastU = grp[m - 1]
    const keys: [number, number][] = [[0, grp[0].t0 - 0.5], ...att.map((a, j) => [a, grp[j].t0] as [number, number]), [NL - 1, lastU.t0 + lastU.grow]]
    for (let i = 0; i < NL; i++) {
      let k = 0
      while (k < keys.length - 2 && keys[k + 1][0] <= i) k++
      const [i0, t0] = keys[k], [i1, t1] = keys[k + 1]
      ts[i] = i1 === i0 ? Math.max(t0, t1) : lerp(t0, Math.max(t0, t1), clamp01((i - i0) / (i1 - i0)))
      if (i && ts[i] < ts[i - 1]) ts[i] = ts[i - 1]
    }
    const limbIdx = branches.length
    const trunkTs = branches[0].ts
    for (let i = 0; i <= ai; i++) trunkTs[i] = Math.min(trunkTs[i], ts[0])
    const u0 = unitIndex.get(grp[0])!
    const li = limbs.length
    limbs.push({ ax: A[0], ay: A[1], tb: 0, pb: 0, lam0: 0.32 })
    branches.push({ xs, ys, ts, taper: taper(NL, 0.22, 0.85), kind: 1, parent: 0, at: ai, u0, u1: u0 + m, share: 1, limb: li, z: z3 })

    // a branch for each week, off alternate sides of the limb
    let wside = s >= 0 ? 1 : -1
    grp.forEach((u, j) => {
      const rel = relOf(u)
      const a = att[j]
      const [tx, ty] = norm(xs[Math.min(NL - 1, a + 1)] - xs[a - 1], ys[Math.min(NL - 1, a + 1)] - ys[a - 1])
      wside = -wside
      const isTip = j === m - 1 && m > 1 && rand() < 0.5
      const beta = isTip ? (rand() - 0.5) * 0.4 : wside * (0.5 + rand() * 0.45)
      let [dx, dy] = rot(tx, ty, beta)
      ;[dx, dy] = norm(dx + up[0] * 0.14, dy + up[1] * 0.14 - st.droop * 0.25)
      if (dy < -0.45) [dx, dy] = norm(dx, -0.45)
      const len = st.shoot * (0.35 + 0.65 * rel) * (1 - 0.25 * (a / (NL - 1))) * (0.85 + 0.3 * rand()) * (0.75 + 0.25 * fill)
      const B: [number, number] = [xs[a], ys[a]]
      const K = 8
      let bx: Float32Array, by: Float32Array
      if (st.droop > 0.6) {
        // a willow's branches arch up and out, then fall
        const E: [number, number] = [B[0] + dx * len * 0.9, B[1] + dy * len * 0.2 - len * 0.55]
        // (a willow's own arch is flatter: what rises above its curtains is the limb's, not every shoot's)
        const lift = st.kind === 'willow' ? 0.45 : 1
        ;({ xs: bx, ys: by } = bezier(B, [B[0] + dx * len * 0.35, B[1] + Math.max(0.2, dy) * len * 0.5 * lift], [B[0] + dx * len * 0.85, B[1] + len * 0.12 * lift], E, K))
      } else {
        const E: [number, number] = [B[0] + dx * len, B[1] + dy * len]
        // (it starts out along the limb and arcs away from it, lifting a little toward its end)
        const [cx1, cy1] = norm(dx * 0.55 + tx * 0.45, dy * 0.55 + ty * 0.45)
        const lift = len * (0.1 + 0.1 * rand())
        ;({ xs: bx, ys: by } = bezier(B, [B[0] + cx1 * len * 0.4, B[1] + cy1 * len * 0.4], [B[0] + dx * len * 0.72, B[1] + dy * len * 0.72 - lift * 0.5], [E[0], E[1] + lift * 0.5], K))
      }
      const bts = new Float32Array(K)
      for (let k = 0; k < K; k++) bts[k] = u.t0 + u.grow * (1 - Math.sqrt(1 - k / (K - 1)))
      const ui = unitIndex.get(u)!
      const shootIdx = branches.length
      branches.push({ xs: bx, ys: by, ts: bts, taper: taper(K, 0.25), kind: 2, parent: limbIdx, at: a, u0: ui, u1: ui + 1, share: 1, limb: li, z: z3 })
      const anchors: Anchor[] = []
      for (let k = 1; k < K; k++) anchors.push({ b: shootIdx, i: k })
      // the limb carries leaves too, near where this week's branch leaves it, which fills the crown's middle
      for (let k = Math.max(willow ? Math.round(NL * 0.45) : 3, a - 3); k <= Math.min(NL - 1, a + 1); k++) anchors.push({ b: limbIdx, i: k })
      if (j === m - 1) for (let k = NL - 3; k < NL; k++) anchors.push({ b: limbIdx, i: k })
      // the last stretch of the year also leafs out the top of the trunk
      if (gi === live.length - 1 && !solo && j >= m - 2 && !willow) for (let k = NT - 4; k < NT; k++) anchors.push({ b: 0, i: k })
      // twigs on busier weeks
      const nt = 1 + Math.round(rel * 2.2)
      let tside = rand() < 0.5 ? -1 : 1
      for (let q = 0; q < nt; q++) {
        tside = -tside
        const k = Math.min(K - 2, 2 + Math.floor(rand() * (K - 3)))
        const [ttx, tty] = norm(bx[k + 1] - bx[k - 1], by[k + 1] - by[k - 1])
        let [ex, ey] = rot(ttx, tty, tside * (0.55 + rand() * 0.4))
        // (two in five hang below their branch)
        const hang = rand() < 0.4 ? 0.5 + 0.3 * rand() : 0
        ;[ex, ey] = norm(ex, ey + 0.12 - hang - st.droop * 0.5)
        const tl = len * (0.3 + rand() * 0.3)
        const P0: [number, number] = [bx[k], by[k]]
        const E: [number, number] = [P0[0] + ex * tl, P0[1] + ey * tl - (st.droop + hang * 0.3) * tl * 0.5]
        const tw = bezier(P0, [P0[0] + ex * tl * 0.4, P0[1] + ey * tl * 0.4 + tl * 0.12], [P0[0] + ex * tl * 0.75, P0[1] + ey * tl * 0.75 + tl * 0.08 * (1 - st.droop)], E, 5)
        const tts = new Float32Array(5)
        for (let i = 0; i < 5; i++) tts[i] = bts[k] + u.grow * (0.15 + 0.6 * (i / 4))
        branches.push({ xs: tw.xs, ys: tw.ys, ts: tts, taper: taper(5, 0.3), kind: 3, parent: shootIdx, at: k, u0: ui, u1: ui + 1, share: 0.22, limb: li, z: z3 })
        for (let i = 2; i < 5; i++) anchors.push({ b: branches.length - 1, i })
      }
      tipsOf[u.week] = anchors.slice(-4)
      {
        const seats: Anchor[] = [{ b: shootIdx, i: 3 }, { b: shootIdx, i: 5 }, { b: shootIdx, i: K - 1 }]
        for (let bi = shootIdx + 1; bi < branches.length; bi++) seats.push({ b: bi, i: 4 })
        seatsOf[u.week] = seatsOf[u.week].concat(seats)
      }

      // leaves: more commits, more leaves; each appears on a day of that week, weighted by its commits
      const w = weeks[u.week]
      const n = leafCount(u)
      const dayList: string[] = []
      for (let i = 0; i < unit; i++) { const d = addDays(w.start, i); const v = d <= last ? days[d] || 0 : 0; for (let r = 0; r < Math.ceil(Math.sqrt(v)); r++) dayList.push(d) }
      const spread = clumpR * (1.1 + 1.6 * Math.sqrt(Math.min(n, 90) / 70)) * (st.droop > 0.6 ? 0.8 : 1)
      for (let i = 0; i < n; i++) {
        // some of every week's leaves grow on the leader, wherever its tip was that week
        const zl = zOf(u.t0 + u.grow) + leadAt(u.t0 + u.grow) * (0.3 + 0.62 * rand())
        const onLeader = live.length > 1 && i % 6 === 5 && zl > st.cy - st.ry * 0.65 && !willow
        const an = onLeader ? { b: 0, i: Math.max(1, Math.min(NT - 1, Math.floor(Math.min(zEnd - 0.01, zl) / zTop * (NT - 1)))) } : anchors[Math.floor(rand() * anchors.length)]
        const ab = branches[an.b]
        // leaves on the leader near the top round off the crown
        const sp = onLeader ? spread * (an.i >= NT - 3 ? 1.5 : 1.3) : spread
        const ang = rand() * Math.PI * 2, d = Math.sqrt(rand()) * sp
        let lx = ab.xs[an.i] + Math.cos(ang) * d, ly = ab.ys[an.i] + Math.sin(ang) * d * 0.8 + sp * 0.25
        // (a willow's strands hang from here: willow.ts paints them)
        if (willow) { lx = ab.xs[an.i] + Math.cos(ang) * d * 0.6; ly = ab.ys[an.i] + Math.sin(ang) * d * 0.35 }
        // keep the crown's outline soft but never far past it
        const ex = (lx - st.cx) / (st.rx * 1.12), ey = (ly - st.cy) / (st.ry * 1.18)
        const e = Math.hypot(ex, ey)
        if (e > 1 && ly > st.zA) { lx = st.cx + (lx - st.cx) / Math.pow(e, 0.6); ly = st.cy + (ly - st.cy) / Math.pow(e, 0.6) }
        const day = dayList[Math.floor(rand() * dayList.length)] ?? w.start
        leafOf[u.week].push(leaves.length)
        leafAnchor.push(an); leafDay.push(dayOfYear(day) + 0.3)
        leaves.push({
          x: lx, y: ly, r: clumpR * (0.8 + rand() * 0.45) * (0.9 + 0.25 * rel), a: rand() * Math.PI * 2,
          t: 0, hue: 98 + rand() * 30, light: 30 + rand() * 16, week: u.week,
          sl: 0, sr: 0, d: Math.max(-1, Math.min(1, branches[an.b].z * 0.85 + (rand() - 0.5) * 0.5)), h1: rand(), h2: rand(), v: Math.floor(rand() * 4), bx: lx, by: ly, limb: branches[an.b].limb, ab: an.b, ai: an.i,
        })
      }
    })
  })

  // (a willow's curtain hangs all round, in front of its trunk too: willow.ts)
  if (st.kind === 'willow' && live.length > 1) drape(leaves, st, branches)
  if (E) { coniferFill(E); coniferSpire(E) }
  // A broadleaf crown's outline is a dome of lobes, not the box its limbs happened to fill: over its
  // top and sides the outermost leaves move in from corners and out into notches, toward a rounded
  // outline with a few lumps of its own (the leaves inside stay where they grew).
  if (live.length > 1 && st.droop < 0.6 && !E && leaves.length > 40) {
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity
    for (const l of leaves) { mnX = Math.min(mnX, l.x); mxX = Math.max(mxX, l.x); mnY = Math.min(mnY, l.y); mxY = Math.max(mxY, l.y) }
    const hx = (mnX + mxX) / 2, hy = (mnY + mxY) / 2, hrx = Math.max(1e-3, (mxX - mnX) / 2), hry = Math.max(1e-3, (mxY - mnY) / 2)
    const NB = 40, bmax = new Float32Array(NB)
    const polar = (l: Leaf) => { const ex = (l.x - hx) / hrx, ey = (l.y - hy) / hry; return [Math.hypot(ex, ey), Math.atan2(ey, ex)] }
    const binOf = (a: number) => ((Math.floor(((a + Math.PI) / (Math.PI * 2)) * NB) % NB) + NB) % NB
    for (const l of leaves) { const [e, a] = polar(l), k = binOf(a); if (e > bmax[k]) bmax[k] = e }
    // (the outline as it is, smoothed over its neighbours so a lone stray doesn't set it)
    const out = new Float32Array(NB)
    for (let k = 0; k < NB; k++) out[k] = Math.max(0.3, (bmax[(k + NB - 1) % NB] + 2 * bmax[k] + bmax[(k + 1) % NB]) / 4)
    const up: number[] = []
    for (let k = 0; k < NB; k++) { const a = -Math.PI + ((k + 0.5) / NB) * Math.PI * 2; if (Math.sin(a) > -0.3) up.push(out[k]) }
    up.sort((p, q) => p - q)
    const Rm = Math.max(1, Math.min(1.12, up[Math.floor(up.length / 2)] ?? 1))
    const ph1 = rand() * 6.28, ph2 = rand() * 6.28, ph3 = rand() * 6.28
    for (const l of leaves) {
      const [e, a] = polar(l)
      // (the underside rests on its limbs: only the top and the sides are shaped)
      const w = smooth01((Math.sin(a) + 0.3) / 0.5)
      if (w <= 0 || e < 1e-3) continue
      const k = binOf(a), f = e / out[k]
      if (f < 0.55) continue
      // (higher in the middle than at its shoulders: a wide crown is a dome, not a loaf)
      const sa = Math.max(0, Math.sin(a)), dome = 0.09 * sa * sa * sa - 0.05 * Math.pow(Math.sin(2 * a), 2) * sa
      const target = Rm * (1 + dome + 0.05 * Math.sin(3 * a + ph1) + 0.035 * Math.sin(5 * a + ph2) + 0.02 * Math.sin(8 * a + ph3))
      const ratio = Math.max(0.82, Math.min(1.22, target / out[k]))
      const g = 1 + (ratio - 1) * w * smooth01((f - 0.55) / 0.45)
      const nx = hx + (l.x - hx) * g, ny = hy + (l.y - hy) * g
      l.x = l.bx = nx; l.y = l.by = ny
    }
  }

  // the crown's inner foliage: bigger, darker clumps deeper in the tree, so a crown reads as one
  // mass with depth instead of separate tufts with sky between them
  const inner = new Set<number>()
  if (live.length > 1 && st.droop < 0.6 && !E) {
    const nOuter = leaves.length
    // (a copy of a copy would grow again: capped, or a chain of them across the heart ends in clumps five times the size)
    const addInner = (i: number, x: number, y: number, k: number) => {
      const l = leaves[i]
      inner.add(leaves.length)
      leafAnchor.push(leafAnchor[i]); leafDay.push(leafDay[i] + 0.5)
      leaves.push({ ...l, x, y, bx: x, by: y, r: Math.min(l.r * k, clumpR * 1.3), a: rand() * Math.PI * 2, d: -0.6 - rand() * 0.4, h1: rand(), h2: rand(), v: Math.floor(rand() * 4) })
    }
    for (let i = 0; i < nOuter; i++) {
      if (rand() > 0.15) continue
      const l = leaves[i], f = 0.25 + rand() * 0.35
      const tx = st.cx + (rand() - 0.5) * st.rx * 0.7, ty = st.cy + (rand() - 0.3) * st.ry * 0.5
      addInner(i, l.x + (tx - l.x) * f, l.y + (ty - l.y) * f, 1.05 + rand() * 0.2)
    }
    // and wherever the heart of the crown is still open, foliage from the nearest leaves fills it
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity
    for (let i = 0; i < nOuter; i++) { const l = leaves[i]; mnX = Math.min(mnX, l.x); mxX = Math.max(mxX, l.x); mnY = Math.min(mnY, l.y); mxY = Math.max(mxY, l.y) }
    const hx = (mnX + mxX) / 2, hy = (mnY + mxY) / 2 + (mxY - mnY) * 0.06, hrx = (mxX - mnX) * 0.36, hry = (mxY - mnY) * 0.34
    const stepG = clumpR * 1.3, cap = Math.ceil(nOuter * 0.3), dome = 1.3
    let added = 0
    for (let gy = hy - hry * dome; gy <= hy + hry * dome && added < cap; gy += stepG) {
      for (let gx = hx - hrx * dome; gx <= hx + hrx * dome && added < cap; gx += stepG) {
        const px = gx + (rand() - 0.5) * stepG * 0.8, py = gy + (rand() - 0.5) * stepG * 0.8
        // the heart of the crown always fills; further out, only notches between clumps close up
        const e = ((px - hx) / hrx) ** 2 + ((py - hy) / hry) ** 2
        if (e > dome * dome) continue
        let best = -1, bd = Infinity
        for (let i = 0; i < leaves.length; i++) { const d = (leaves[i].x - px) ** 2 + (leaves[i].y - py) ** 2; if (d < bd) { bd = d; best = i } }
        if (bd < (clumpR * 1.5) ** 2 || (e > 1 && bd > (clumpR * 3) ** 2)) continue
        addInner(best, px, py, 1.05 + rand() * 0.2)
        added++
      }
    }
  }

  // The trunk goes up into the crown, not on up through it as a pole: from the second-highest limb
  // up, leaves on the near side of it, a few to either side, so it disappears into its foliage
  // (they come with the last stretch, as the trunk reaches there).
  const veil = new Set<number>()
  if (live.length > 2 && st.droop < 0.6 && !E) {
    const zv = Math.min(zLimb(live.length - 2) + clumpR * 0.6, st.cy - st.ry * 0.1), lastU = units[units.length - 1], src = leafOf[lastU.week]
    let q = 0
    for (let z = zv; z < zEnd + clumpR * 0.4 && src.length; z += clumpR * 0.55, q++) {
      const ai = Math.max(1, Math.min(NT - 1, Math.round((Math.min(z, zEnd) / zTop) * (NT - 1))))
      const tl = leaves[src[q % src.length]]
      for (const sd of [-1, 1]) {
        if (rand() < 0.08) continue
        // (close over the trunk itself: a clump either side of it with the bark showing between is a pole still)
        const x = trunkX(Math.min(z, zEnd)) + sd * clumpR * (0.08 + 0.4 * rand()), y = z + (rand() - 0.5) * clumpR * 0.6
        veil.add(leaves.length)
        leafAnchor.push({ b: 0, i: ai }); leafDay.push(Math.max(branches[0].ts[ai], leafDay[src[q % src.length]]) + 0.4)
        leaves.push({ ...tl, x, y, bx: x, by: y, r: clumpR * (1.05 + 0.3 * rand()), a: rand() * Math.PI * 2, d: 0.35 + 0.4 * rand(), h1: rand(), h2: rand(), v: Math.floor(rand() * 4), limb: -1, ab: 0, ai })
        leafOf[lastU.week].push(leaves.length - 1)
      }
    }
  }

  // nothing grows before the point it grows from is there, and a leaf waits for its twig
  for (const b of branches) {
    if (b.parent < 0) continue
    const at = branches[b.parent].ts[b.at]
    for (let i = 0; i < b.ts.length; i++) if (b.ts[i] < at) b.ts[i] = at
  }
  const anchorT = (a: Anchor) => branches[a.b].ts[a.i]
  for (const b of branches) if (b.kind === 1) { const L = limbs[b.limb]; L.tb = b.ts[0]; L.pb = progress(b.ts[0]) }
  const lam = (i: number, t: number) => {
    if (i < 0) return 1
    const L = limbs[i]
    const q = clamp01((progress(t) - L.pb) / Math.max(0.04, 1 - L.pb))
    return L.lam0 + (1 - L.lam0) * Math.pow(q, 0.75)
  }
  // (the leaves that waited for their twig don't all open in the same moment: one after another over
  // the next couple of days, so a shoot leafs out rather than a whole spray appearing at once)
  leaves.forEach((l, i) => {
    const ready = anchorT(leafAnchor[i]) + 0.4
    l.t = leafDay[i] >= ready ? leafDay[i] : Math.max(ready, Math.min(end - 0.2, ready + 2.2 * (((Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1 + 1) % 1)))
  })

  // light: each clump is lit on the sun's side of its own mass, and of the crown as a whole
  {
    const mass = new Map<number, { x: number; y: number; r: number }>()
    for (const [k, list] of leafOf.entries()) {
      if (!list.length) continue
      let mx = 0, my = 0
      for (const i of list) { mx += leaves[i].x; my += leaves[i].y }
      mx /= list.length; my /= list.length
      let r = 0
      for (const i of list) r = Math.max(r, Math.hypot(leaves[i].x - mx, leaves[i].y - my))
      mass.set(k, { x: mx, y: my, r: Math.max(r, clumpR) })
    }
    const lit = (l: Leaf, sx: number) => {
      const m = mass.get(l.week)!
      const [Lx, Ly] = norm(sx, 1.1)
      const lx = (l.x - m.x) / m.r, ly = (l.y - m.y) / m.r
      const cx = (l.x - st.cx) / st.rx, cy = (l.y - st.cy) / st.ry
      const v = 0.5 + 0.34 * (lx * Lx + ly * Ly) + 0.28 * (cx * Lx + cy * Ly) + 0.16 * l.d + 0.1 * (rand() - 0.5)
      return clamp01(v)
    }
    leaves.forEach((l, i) => {
      const k = inner.has(i) ? 0.45 : 1
      l.sl = lit(l, -0.75) * k; l.sr = lit(l, 0.75) * k
      // (the trunk's veil is in front of it: lit enough to be in the front layer, the crown's light does the rest)
      if (veil.has(i)) { l.sl = Math.max(l.sl, 0.46); l.sr = Math.max(l.sr, 0.46) }
      l.light = 26 + 26 * (l.sl + l.sr) / 2
    })
  // a week's leaves mostly share a colour and turn together, like a real branch does
  {
    const wk = weeks.map(() => [rand(), rand()])
    for (const l of leaves) {
      const [a, b] = wk[l.week]
      // (only mostly: a limb all one colour against the rest of the crown reads as a bush pasted on)
      if (rand() < 0.5) l.h1 = (a + (rand() - 0.5) * 0.15 + 1) % 1
      l.h2 = Math.max(0, Math.min(0.999, b * 0.45 + l.h2 * 0.55))
    }
  }
  if (E) coniferLight(E)
  }
  // A late limb that grows out past an open notch leaves a bite of sky in the crown's top half, which
  // reads as a hole in the tree on the finale and the card: any spot well inside the crown's outline,
  // above its forks, with no leaf near it is closed over by the foliage nearest to it.
  // (after everything that draws on rand() leaf by leaf, and on its own hash: the rest of the tree, its
  // blossoms and birds come out exactly as they did; each patch takes its light and colour from its leaf)
  if (live.length > 1 && st.droop < 0.6 && !E && leaves.length > 40) {
    const hsh = (n: number) => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s) }
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity
    for (const l of leaves) { mnX = Math.min(mnX, l.x); mxX = Math.max(mxX, l.x); mnY = Math.min(mnY, l.y); mxY = Math.max(mxY, l.y) }
    const hx = (mnX + mxX) / 2, hy = (mnY + mxY) / 2, hrx = Math.max(1e-3, (mxX - mnX) / 2), hry = Math.max(1e-3, (mxY - mnY) / 2)
    const NB = 48, bmax = new Float32Array(NB)
    const binOf = (a: number) => ((Math.floor(((a + Math.PI) / (Math.PI * 2)) * NB) % NB) + NB) % NB
    for (const l of leaves) { const ex = (l.x - hx) / hrx, ey = (l.y - hy) / hry, e = Math.hypot(ex, ey), k = binOf(Math.atan2(ey, ex)); if (e > bmax[k]) bmax[k] = e }
    // (the outline at its tightest over three neighbouring directions: only what is truly inside it fills)
    const rim = new Float32Array(NB)
    for (let k = 0; k < NB; k++) rim[k] = Math.min(bmax[(k + NB - 1) % NB], bmax[k], bmax[(k + 1) % NB])
    const stepG = clumpR * 0.9, cap = Math.ceil(leaves.length * 0.15)
    let added = 0
    for (let gy = mxY; gy >= hy - hry * 0.5 && added < cap; gy -= stepG) {
      for (let gx = mnX; gx <= mxX && added < cap; gx += stepG) {
        const ex = (gx - hx) / hrx, ey = (gy - hy) / hry
        if (Math.hypot(ex, ey) > rim[binOf(Math.atan2(ey, ex))] * 0.9) continue
        let best = -1, bd = Infinity
        for (let i = 0; i < leaves.length; i++) { const d = (leaves[i].x - gx) ** 2 + (leaves[i].y - gy) ** 2; if (d < bd) { bd = d; best = i } }
        if (best < 0 || bd < (clumpR * 1.1) ** 2) continue
        const l = leaves[best], j = leaves.length
        leaves.push({ ...l, x: gx, y: gy, bx: gx, by: gy, t: l.t + 0.5, r: Math.min(l.r * (1.05 + 0.2 * hsh(j)), clumpR * 1.3), a: hsh(j + 0.31) * Math.PI * 2, v: Math.floor(hsh(j + 0.11) * 4) })
        added++
      }
    }
  }

  // back to front: depth first, then shaded before lit
  const order = E ? coniferOrder(E) : [...leaves].sort((a, b) => a.d * 0.9 + (a.sl + a.sr) * 0.35 - (b.d * 0.9 + (b.sl + b.sr) * 0.35))

  const weekOf = (d: string) => weeks.findIndex((w) => w.start === unitStart(d))
  const nearestWeek = (d: string, list: unknown[][]) => {
    let k = weekOf(d)
    if (k < 0) k = d < (weeks[0]?.start ?? '') ? 0 : weeks.length - 1
    let j = k
    while (j > 0 && !list[j]?.length) j--
    if (!list[j]?.length) { j = k; while (j < list.length - 1 && !list[j]?.length) j++ }
    return list[j]?.length ? j : -1
  }
  const trunkTop = () => ({ x: trunkX(zTop), y: zTop, t: start, limb: -1, ab: 0, ai: NT - 1 })
  // Whatever sits in the tree keeps its distance from whatever sat down before it: no two birds on
  // one twig, no fruit hanging in front of a bird. (Finished-tree units: a bird is about 0.045 long
  // in the close view.)
  const spots: { x: number; y: number; k: number }[] = []
  /** A place in or near that week's growth for something to sit, at least `room` clear of the rest where there is such a place. */
  /** (`dy`: how far above its perch the middle of the thing is, or below it: that is what keeps its distance.) */
  const perch = (d: string, room = 0.11, outer = false, dy = 0.012, late = 0.08, seen = 0.7) => {
    const k = nearestWeek(d, seatsOf)
    if (k < 0) return trunkTop()
    const day = dayOfYear(d)
    let best: Anchor | null = null, bd = -Infinity
    // this week's wood first, then the weeks before it (it would arrive late on a later one)
    for (const dk of [0, -1, -2, 1, -3, -4, 2]) {
      const list = seatsOf[k + dk]
      if (!list?.length) continue
      for (const a of list) {
        // (`outer`: out along the week's branch or at a twig's end, not near where the branch begins)
        if (outer && branches[a.b].kind === 2 && a.i < 5) continue
        const x = branches[a.b].xs[a.i], y = branches[a.b].ys[a.i]
        let free = room
        for (const s of spots) free = Math.min(free, Math.hypot(s.x - x, (s.y - y - dy) * 1.15) / s.k)
        // Where it can be seen arriving: the camera is on the trunk, leaning toward the growth, and sees
        // about a fifth of the tree's height to either side. So not far out along a limb (measured
        // where the limb has got to that day), not at the very top of the crown (the climb ends
        // looking there, and a bird half out of the picture is no bird), and on wood that is there
        // by the day itself, so it arrives on its day.
        const lb = branches[a.b].limb, at = Math.max(day, anchorT(a)), q = lb >= 0 ? lam(lb, at) : 1
        const xp = lb >= 0 ? limbs[lb].ax + (x - limbs[lb].ax) * q : x, yp = lb >= 0 ? limbs[lb].ay + (y - limbs[lb].ay) * q : y
        const out = Math.max(0, Math.abs(xp - trunkX(Math.min(zEnd, yp))) - 0.13)
        const score = free - Math.abs(dk) * room * 0.06 + rand() * room * 0.05 - Math.max(0, y - (zEnd - 0.01)) * 1.2 - out * seen - Math.min(1.2, Math.max(0, anchorT(a) - day) * late) * room
        if (score > bd) { bd = score; best = a }
      }
      if (bd >= room * 0.9) break
    }
    const a = best!
    const p = { x: branches[a.b].xs[a.i], y: branches[a.b].ys[a.i], t: anchorT(a), limb: branches[a.b].limb, ab: a.b, ai: a.i }
    spots.push({ x: p.x, y: p.y + dy, k: 1 })
    return p
  }

  // flowers: real release dates (repo releases, or the tagged versions of Robert's projects), on the leaves of their week
  const rel = data.repo ? data.repo.releases.map((r) => ({ date: r.date, label: r.tag }))
    : data.shifts.flatMap((s) => s.tags.map((t) => ({ date: t.date, label: `${s.name} ${t.name}` })))
  const flowers: Flower[] = rel.filter((r) => r.date >= startDate && r.date <= last).map((r) => {
    const k = nearestWeek(r.date, leafOf)
    const s = SEASONS.indexOf(seasonOf(dayOfYear(r.date)))
    if (k < 0) { const p = trunkTop(); return { x: p.x, y: p.y, bx: p.x, by: p.y, limb: -1, t: dayOfYear(r.date), label: r.label, date: r.date, v: Math.floor(rand() * 4), s } }
    const l = leaves[leafOf[k][Math.floor(rand() * leafOf[k].length)]]
    // out toward the light, so blossoms sit on the crown's surface
    const [ox, oy] = norm(l.x - st.cx, l.y - st.cy + 0.15)
    const x = l.x + ox * l.r * 0.6, y = l.y + oy * l.r * 0.6
    return { x, y, bx: x, by: y, limb: l.limb, t: Math.max(dayOfYear(r.date), l.t), label: r.label, date: r.date, v: Math.floor(rand() * 4), s }
  })

  // the golden fruit: the busiest day, hanging under its week's branch. It takes its place first (the
  // birds keep clear of it): on wood that is there that day, where the camera is looking.
  const big = data.totals.biggestDay
  const fp = data.totals.biggestDayCount ? perch(big, 0.11, true, -0.03, 0.25, 2) : null
  const fruit = fp ? { x: fp.x, y: fp.y - 0.028, bx: fp.x, by: fp.y - 0.028, limb: fp.limb, ab: fp.ab, ai: fp.ai, t: Math.max(dayOfYear(big), fp.t) + 0.5, date: big, n: data.totals.biggestDayCount } : null

  // birds: each person (or project) arrives on their first commit of the year
  const birds: Bird[] = data.shifts.filter((s) => s.first && s.first <= last).map((s, i) => {
    const p = perch(s.first!)
    return { x: p.x, y: p.y + 0.008, bx: p.x, by: p.y + 0.008, limb: p.limb, ab: p.ab, ai: p.ai, t: Math.max(dayOfYear(s.first!), p.t), name: s.name, date: s.first!, color: BIRD_COLORS[i % BIRD_COLORS.length], flip: p.x < 0 }
  })

  const { gaps } = runsAndGaps(days, last)
  const winter = gaps.filter((g) => g.len >= 7 && g.start > firstActive).map((g) => ({ t0: dayOfYear(g.start), t1: dayOfYear(g.end) + 1, len: g.len }))

  // the year ends on its last day, so whatever that last stretch grows has to have grown by then:
  // the tail of the timeline is eased in to finish just before the end
  {
    let tmax = end
    for (const u of units) tmax = Math.max(tmax, u.t0 + u.grow)
    for (const b of branches) for (let i = 0; i < b.ts.length; i++) tmax = Math.max(tmax, b.ts[i])
    for (const p of [...leaves, ...flowers, ...birds, ...(fruit ? [fruit] : [])]) tmax = Math.max(tmax, p.t)
    const win = Math.max(1, Math.min(7, (end - start) * 0.1)), a = end - win
    if (tmax > end - 0.05) {
      const k = (win - 0.05) / (tmax - a)
      const f = (t: number) => (t <= a ? t : a + (t - a) * k)
      for (const u of units) { const e = f(u.t0 + u.grow); u.t0 = f(u.t0); u.grow = Math.max(0.05, e - u.t0) }
      for (const b of branches) for (let i = 0; i < b.ts.length; i++) b.ts[i] = f(b.ts[i])
      for (const p of [...leaves, ...flowers, ...birds, ...(fruit ? [fruit] : [])]) p.t = f(p.t)
      for (const L of limbs) { L.tb = f(L.tb); L.pb = progress(L.tb) }
    }
  }

  let minX = -0.1, maxX = 0.1, maxY = zTop
  for (const b of branches) for (let i = 0; i < b.xs.length; i++) { minX = Math.min(minX, b.xs[i]); maxX = Math.max(maxX, b.xs[i]); maxY = Math.max(maxY, b.ys[i]) }
  for (const l of leaves) { minX = Math.min(minX, l.x - l.r); maxX = Math.max(maxX, l.x + l.r); maxY = Math.max(maxY, l.y + l.r) }

  // Autumn comes down the crown from the top (paint.ts turnFam); the lowest twigs are the last, but
  // none is still green when the crown has turned (by about day 288): no green sprigs under a gold crown.
  for (const l of leaves) {
    const lim = (0.68 - 0.6 * (1 - clamp01(l.by / Math.max(0.2, maxY)))) / 0.4
    if (l.h2 > lim) l.h2 = Math.max(0, lim) * (0.9 + 0.1 * l.h2)
  }

  // pose: everything on a limb moves out with it as the limb lengthens
  const posed: Posed[] = [...leaves, ...flowers, ...birds, ...(fruit ? [fruit] : [])]
  const lamNow = new Float32Array(limbs.length)
  let posedAt = NaN
  const pose = (t: number) => {
    if (t === posedAt) return
    posedAt = t
    for (let i = 0; i < limbs.length; i++) lamNow[i] = lam(i, t)
    for (const p of posed) {
      if (p.limb < 0) { p.x = p.bx; p.y = p.by; continue }
      const L = limbs[p.limb], k = lamNow[p.limb]
      p.x = L.ax + (p.bx - L.ax) * k; p.y = L.ay + (p.by - L.ay) * k
    }
  }
  pose(end + 1)

  const model: TreeModel = {
    branches, units, limbs, lam, pose, leaves, order, flowers, birds, fruit, critters: [], weeks, gaps: winter, start, end, height: 1,
    bounds: { minX, maxX, maxY }, scale, trunkAt: (t) => Math.min(zTop, zOf(t)), tipAt: (t) => zLead(t), leadAt, commitsBy, style: st, total, name, sapling,
  }
  model.critters = placeCritters(model, data)
  // A clearing in the near side of the crown round each creature that lives on the wood, and the
  // golden fruit: pulled back, the crown would otherwise hide the branch it sits on and it would
  // float on the leaves. (Small: about a clump across, so the crown still reads as full.)
  {
    // (the fourth number: 1 for what sits on a bough or hangs from one, not in a hollow of the trunk)
    const holes: [number, number, number, number][] = []
    for (const c of model.critters) {
      if (c.limb < 0 && c.kind !== 'owl' && c.kind !== 'squirrel') continue
      const hang = c.kind === 'hive' || c.kind === 'swing' ? -0.022 : c.kind === 'nest' || c.kind === 'owl' || c.kind === 'squirrel' ? 0.012 : NaN
      if (Number.isNaN(hang)) continue
      holes.push([c.bx, c.by + hang, clumpR * (c.kind === 'swing' ? 1.35 : 1.05), c.kind === 'nest' || c.kind === 'swing' ? 1 : 0])
    }
    if (fruit) holes.push([fruit.bx, fruit.by, clumpR * 0.9, 1])
    if (holes.length) for (const l of leaves) {
      // (a conifer's clearing is only in its near sprays: the dark inside of the cone stays behind the creature)
      if (l.d < (st.kind === 'evergreen' ? 0 : -0.3)) continue
      // (the trunk's veil opens only right round the creature: a wider hole there is a bare pole)
      // (and not at all for what hangs or sits out on a limb: a swing or a nest is no reason to bare the trunk)
      const k = l.limb === -1 ? 0.55 : 1
      // (and in a conifer, round what sits on a bough only above that bough: its sprays stay under
      // it, and the tier isn't cut through to the dark inside of the cone)
      const ev = st.kind === 'evergreen'
      // (a willow's strands hang from above it: those stay, or the dome has a slot cut down to it; willow.ts parts them)
      // (a conifer's sprays are broad: one whose centre is past the clearing can still cover it)
      for (const [hx, hy, hr, sit] of holes) {
        const rr = ev ? hr * (sit ? 0.85 : 1) + l.r * 0.5 : hr * (l.limb === -1 && sit ? 0 : k)
        if ((l.bx - hx) ** 2 + (l.by - hy) ** 2 < rr * rr && !(ev && sit && l.by < hy - hr * 0.25) && !(st.kind === 'willow' && l.by > hy - hr * 0.2)) { l.t = Infinity; break }
      }
    }
  }
  return model
}

function weekStart(d: string) { const day = new Date(d + 'T00:00:00Z').getUTCDay(); return addDays(d, -day) }

/** The hour words: when most commits land, as the time of day it names. */
const HOUR_WORDS: [number, string][] = [[3, 'Midnight'], [5, 'Sleepless'], [8, 'Dawn'], [11, 'Morning'], [14, 'Noonday'], [17, 'Sunlit'], [19, 'Sunset'], [21, 'Dusk'], [22, 'Starlit'], [24, 'Moonlit']]
export const hourWord = (h: number) => HOUR_WORDS.find(([to]) => h < to)![1]

/** A name for the finished tree, and the real numbers behind each word. `why` is the short form
 *  (the share card), `say` the sentence the finale reads out, `nounWhy` and `hourWhy` its two halves. */
export function treeName(data: YearData) {
  const t = data.totals
  const h = t.peakHour
  const r = data.repo
  const releases = r ? r.releases.length : t.releases
  const { gaps } = runsAndGaps(data.days, data.sim.lastDay)
  // (a rest is time the repo was there and quiet: the months before it was created don't count)
  const made = r && r.createdAt.slice(0, 10) > `${data.year}-01-01` ? r.createdAt.slice(0, 10) : ''
  const longGap = gaps.filter((g) => g.end < data.sim.lastDay).reduce((a, g) => {
    const s = g.start < made ? made : g.start
    return Math.max(a, s > g.end ? 0 : Math.round((Date.parse(g.end) - Date.parse(s)) / 86400000) + 1)
  }, 0)
  const bigShare = t.biggestDayCount / Math.max(1, t.commits)
  const its = r ? 'its' : 'the year\'s'
  const word = hourWord(h)
  // a repo planted this year and grown in a few weeks; one mostly made with AI agents (the hive's tree)
  const active = Object.keys(data.days).filter((d) => data.days[d] > 0).sort()
  const grown = active.length ? Math.round((Date.parse(active.at(-1)!) - Date.parse(active[0])) / 86400000) + 1 : 0
  const born = !!r && r.createdAt.startsWith(String(data.year))
  const aiShare = r ? r.ai / Math.max(1, r.sampleSize) : t.aiCommits / Math.max(1, t.commits)
  const noun: [string, string, string] = releases >= 10 ? ['Cherry', `${fmtNum(releases)} releases in bloom`, `for ${fmtNum(releases)} releases in bloom`]
    : born && grown <= 7 && grown > 0 ? ['Birch', `grown from seed in ${grown} ${grown === 1 ? 'day' : 'days'}`, `for growing from a seed in ${grown} ${grown === 1 ? 'day' : 'days'}`]
    : aiShare >= 0.6 && (r ? r.sampleSize : t.commits) >= 20 ? ['Honey Locust', `${Math.round(aiShare * 100)}% of ${its} commits made with AI`, `for the hive: ${Math.round(aiShare * 100)}% of ${its} commits made with AI`]
    : bigShare >= 0.2 && t.biggestDayCount >= 15 ? ['Thunder Oak', `${fmtNum(t.biggestDayCount)} of ${fmtNum(t.commits)} commits in one day`, `for ${fmtNum(t.biggestDayCount)} of ${its} ${fmtNum(t.commits)} commits in one storm, on ${fmtDate(t.biggestDay)}`]
    : longGap >= 30 ? ['Willow', `a ${longGap}-day rest`, `for a ${longGap}-day rest`]
    : t.longestStreak >= 14 ? ['Evergreen', `${t.longestStreak} days in a row`, `for ${t.longestStreak} days in a row`]
    : t.activeDays >= 100 ? ['Oak', `${t.activeDays} days of growth`, `for ${t.activeDays} days of growth`]
    : ['Sapling', `${t.activeDays} days of growth`, `for ${t.activeDays} days of growth`]
  return {
    title: `The ${word} ${noun[0]}`, why: [`${word}: busiest hour ${fmtHour(h)}`, `${noun[0]}: ${noun[1]}`], noun: noun[0],
    word, hour: h, hourWhy: `because the busiest hour is ${fmtHour(h)}.`, nounWhy: `${noun[2]}.`,
  }
}

export const monthOf = (t: number, year: number) => MONTHS[new Date(Date.UTC(year, 0, 1) + t * 86400000).getUTCMonth()]
