// Little lives in the tree. Each one stands for something real in the year where it can (a squirrel
// moves in at the longest streak, an owl for a night-time peak, ladybugs on weeks of fixes,
// butterflies on weeks of new features, a nest in the busiest week, a hive for commits made with AI
// agents, a swing for the longest rest), and a sign at the foot of the tree says whose it is. Each
// quiet stretch leaves a keepsake on the branch that was growing when it began, in keeping with
// its weather: icicles in snow, mushrooms after rain or fog, a cobweb in a dry spell. And they keep
// to the seasons: butterflies are cocoons in winter, bees stay in from the cold and the rain, and
// the busiest week's nest holds eggs in spring and summer but a stash of acorns in autumn and winter. They're pre-painted sprites, stamped like the leaves.
import type { YearData } from '../data'
import { fmtDate, fmtHour, fmtNum } from '../data'
import { dayOfYear } from '../sim'
import type { TreeModel } from './model'
import { kindOf, seasonMix, seasonOf, type WeatherKind } from './weather'

export type CritterKind = 'squirrel' | 'owl' | 'ladybug' | 'butterfly' | 'nest' | 'hive' | 'swing' | 'mushroom' | 'icicle' | 'web' | 'sign'
export interface Critter {
  kind: CritterKind
  /** Where it sits, in tree space, on limb `limb` (or the trunk and ground, -1); it moves out as the limb lengthens. */
  bx: number; by: number; limb: number
  /** When it arrives. */
  t: number
  /** What a tap says. */
  kicker: string; title: string; quote?: string
  /** Size, in leaf units; a seed for its own motion; how many (eggs, bees). */
  size: number; seed: number; n: number; flip: boolean
}

const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
const FIX = /\b(fix|fixe[sd]|bug|crash|broken|hotfix|patch)\b/i
const FEAT = /\b(add|adds|added|feat|feature|new|implement|introduce|support)\b/i

/** Find the point of a branch that's closest to a fraction of its length. */
const along = (xs: Float32Array, ys: Float32Array, f: number) => {
  const i = Math.max(0, Math.min(xs.length - 1, Math.round(f * (xs.length - 1))))
  return [xs[i], ys[i], i] as const
}

export function placeCritters(m: TreeModel, data: YearData): Critter[] {
  const out: Critter[] = []
  const r = rng(m.leaves.length * 31 + m.weeks.length)
  const span = Math.max(1, m.end - m.start)
  const trunk = m.branches[0]
  const trunkX = (y: number) => {
    for (let i = 1; i < trunk.ys.length; i++) if (trunk.ys[i] >= y) { const f = (y - trunk.ys[i - 1]) / Math.max(1e-6, trunk.ys[i] - trunk.ys[i - 1]); return trunk.xs[i - 1] + (trunk.xs[i] - trunk.xs[i - 1]) * f }
    return trunk.xs[trunk.xs.length - 1]
  }
  const T = data.totals
  const who = data.repo ? data.repo.name : `@${data.owner}`
  const add = (c: Omit<Critter, 'seed' | 'n' | 'flip'> & Partial<Pick<Critter, 'n' | 'flip'>>) => out.push({ seed: r(), n: 1, flip: r() < 0.5, ...c })
  const limbsBySize = m.branches.map((b, i) => ({ b, i })).filter(({ b }) => b.kind === 1).sort((a, b) => (b.b.u1 - b.b.u0) - (a.b.u1 - a.b.u0))
  const clampT = (t: number) => Math.max(m.start + 0.5, Math.min(m.end - 0.3, t))

  // The camera is tight on the newest growth (camera.ts), so a critter that arrives far below it
  // would arrive unseen. These find where the tree is growing on a day, and a seat there.
  const posed = (bx: number, by: number, limb: number, t: number): [number, number] => {
    if (limb < 0) return [bx, by]
    const L = m.limbs[limb], k = m.lam(limb, t)
    return [L.ax + (bx - L.ax) * k, L.ay + (by - L.ay) * k]
  }
  const win = Math.max(1, Math.min(20, span * 0.06))
  /** How high the newest growth is on day t (tree space). */
  const frontY = (t: number) => {
    let sy = 0, w = 0, last: (typeof m.leaves)[number] | null = null
    for (const l of m.leaves) {
      if (l.t > t) continue
      if (!last || l.t > last.t) last = l
      if (l.t >= t - win) { sy += posed(l.bx, l.by, l.limb, t)[1]; w++ }
    }
    return w ? sy / w : last ? posed(last.bx, last.by, last.limb, t)[1] : m.trunkAt(t)
  }
  /** Is this spot near enough to the newest growth on day t to be in the frame? (drawn units) */
  const inFrame = (bx: number, by: number, limb: number, t: number) => {
    const d = (frontY(t) - posed(bx, by, limb, t)[1]) * m.scale(t)
    return d < 0.12 && d > -0.07
  }
  const taken: { b: unknown; i: number }[] = []
  /** A seat on the limb that is growing on day t, `f` of the way along what has grown of it. */
  const seat = (t: number, f: number) => {
    const limbs = m.branches.filter((b) => b.kind === 1)
    const b = limbs.filter((l) => l.ts[0] <= t).sort((p, q) => q.ts[0] - p.ts[0])[0] ?? limbs[0]
    if (!b) return null
    let end = 0
    while (end < b.ts.length - 1 && b.ts[end + 1] <= t) end++
    let i = Math.max(1, Math.min(b.xs.length - 1, Math.round(end * f)))
    // not on top of another critter
    for (let tries = 0; tries < 4 && taken.some((s) => s.b === b && Math.abs(s.i - i) < 3); tries++) i = i + 3 <= Math.max(1, end) ? i + 3 : Math.max(1, i - 3)
    taken.push({ b, i })
    return { x: b.xs[i], y: b.ys[i], limb: b.limb, t: Math.max(t, b.ts[i] + 0.3) }
  }

  // the sign at the foot of the tree, from the first day
  add({ kind: 'sign', bx: trunkX(0) + 0.2, by: 0, limb: -1, t: m.start - 1, size: 1, kicker: data.repo ? `Since ${fmtDate(data.repo.createdAt.slice(0, 10))}` : `${data.year}`, title: data.repo ? `${data.repo.fullName}` : `${who}: ${fmtNum(T.commits)} commits in ${data.year}` })

  // a squirrel moves into a knothole the day the longest streak ends
  if (T.longestStreak >= 5 && T.longestStreakEnd) {
    const t = clampT(dayOfYear(T.longestStreakEnd) + 0.5)
    const y = Math.max(0.12, Math.min(m.trunkAt(t) * 0.75, m.trunkAt(m.end) * 0.45))
    // in a knothole while the bare trunk is still in the frame; later in the year, up on the limb that's growing
    const s = inFrame(trunkX(y), y, -1, t) ? null : seat(t, 0.5)
    add({ kind: 'squirrel', bx: s ? s.x : trunkX(y), by: s ? s.y : y, limb: s ? s.limb : -1, t: s ? clampT(s.t) : t, size: 1, kicker: fmtDate(T.longestStreakEnd), title: `${T.longestStreak} days in a row: a squirrel moved in` })
  }

  // the owl keeps the hours: it comes out for a night-time peak
  const h = T.peakHour
  if (limbsBySize.length && (h >= 21 || h < 5)) {
    // on the limb that's growing when it arrives, a little past halfway through the year
    const s = seat(clampT(m.start + span * 0.55), 0.6)!
    add({ kind: 'owl', bx: s.x, by: s.y + 0.01, limb: s.limb, t: clampT(s.t), size: 1, kicker: `Busiest hour: ${fmtHour(h)}`, title: 'A night owl: most commits land after dark' })
  }

  // the busiest week builds a nest, one egg for each day of it with commits
  {
    let best = -1
    m.weeks.forEach((w, k) => { if (w.commits && (best < 0 || w.commits > m.weeks[best].commits)) best = k })
    const shoot = best >= 0 ? m.branches.find((b) => b.kind === 2 && m.units[b.u0]?.week === best) : undefined
    if (shoot) {
      const [x, y] = along(shoot.xs, shoot.ys, 0.3)
      const w = m.weeks[best]
      add({ kind: 'nest', bx: x, by: y + 0.006, limb: shoot.limb, t: clampT(shoot.ts[1] + 0.5), size: 1, n: Math.max(1, Math.min(5, w.days)), kicker: w.len === 1 ? fmtDate(w.start) : `Week of ${fmtDate(w.start)}`, title: `The busiest ${w.len === 1 ? 'day' : 'week'}: ${fmtNum(w.commits)} commits, ${stashSeason(clampT(shoot.ts[1] + 0.5)) ? 'a stash of acorns' : 'a nest'}`, quote: w.msgs[0] })
    }
  }

  // ladybugs on the leaves of weeks with fixes, butterflies on weeks of new things
  {
    const leavesOf = new Map<number, number[]>()
    m.leaves.forEach((l, i) => { if (!leavesOf.has(l.week)) leavesOf.set(l.week, []); leavesOf.get(l.week)!.push(i) })
    const pick = (re: RegExp, max: number) => {
      const hits: { k: number; msg: string }[] = []
      m.weeks.forEach((w, k) => { const msg = w.msgs.find((s) => re.test(s)); if (msg && leavesOf.get(k)?.length) hits.push({ k, msg }) })
      // spread through the year
      const step = Math.max(1, hits.length / max)
      const res: typeof hits = []
      for (let i = 0; i < hits.length && res.length < max; i += step) res.push(hits[Math.floor(i)])
      return res
    }
    for (const { k, msg } of pick(FIX, 8)) {
      const list = leavesOf.get(k)!, l = m.leaves[list[Math.floor(r() * list.length)]]
      const w = m.weeks[k]
      add({ kind: 'ladybug', bx: l.bx + (r() - 0.5) * l.r * 0.8, by: l.by + l.r * 0.3, limb: l.limb, t: l.t + 1, size: 1, kicker: w.len === 1 ? fmtDate(w.start) : `Week of ${fmtDate(w.start)}`, title: 'A bug fixed', quote: msg })
    }
    for (const { k, msg } of pick(FEAT, 5)) {
      const list = leavesOf.get(k)!, l = m.leaves[list[Math.floor(r() * list.length)]]
      const w = m.weeks[k]
      add({ kind: 'butterfly', bx: l.bx, by: l.by + l.r, limb: l.limb, t: l.t + 1.5, size: 1, kicker: w.len === 1 ? fmtDate(w.start) : `Week of ${fmtDate(w.start)}`, title: 'Something new', quote: msg })
    }
  }

  // a hive for the commits written with AI agents
  if (T.aiCommits > 0 && limbsBySize.length) {
    // under the limb that's growing on the day of the first one (or a third of the way through the year)
    const firstAi = data.repo?.msgs.filter((c) => c.ai).map((c) => c.date).sort()[0]
    const s = seat(clampT(firstAi ? dayOfYear(firstAi.slice(0, 10)) : m.start + span * 0.35), 0.45)!
    add({ kind: 'hive', bx: s.x, by: s.y - 0.012, limb: s.limb, t: clampT(s.t), size: 1, n: 3 + Math.min(4, Math.round(Math.log10(1 + T.aiCommits))), kicker: `${Math.round((100 * T.aiCommits) / Math.max(1, T.commits))}% of commits`, title: `${fmtNum(T.aiCommits)} commits made with AI agents: the hive` })
  }

  // a swing on the lowest limb for the longest rest
  {
    const low = m.branches.filter((b) => b.kind === 1).sort((a, b) => a.ys[0] - b.ys[0])[0]
    const rest = [...m.gaps].sort((a, b) => b.len - a.len)[0]
    if (low) {
      const [x, y] = along(low.xs, low.ys, 0.5)
      const t = clampT(rest ? rest.t1 : low.ts[Math.min(low.ts.length - 1, 6)] + 3)
      // on the lowest limb while that's in the frame; after a rest late in the year, on the limb that's growing
      const s = inFrame(x, y, low.limb, t) ? null : seat(t, 0.4)
      add({ kind: 'swing', bx: s ? s.x : x, by: s ? s.y : y, limb: s ? s.limb : low.limb, t: s ? clampT(s.t) : t, size: 1, kicker: rest ? `${fmtDate(dateOf(data.year, rest.t0))} to ${fmtDate(dateOf(data.year, rest.t1 - 1))}` : 'No long rests', title: rest ? `The longest rest: ${rest.len} days off` : 'Not one week off all year. Have a swing.' })
    }
  }

  // Every quiet stretch leaves a keepsake where the tree was growing when it began (which is
  // where the camera is), in keeping with its weather: icicles while it is snowed in (they
  // lengthen day by day, and melt when winter ends), mushrooms that come up in the rain or the
  // fog, a cobweb spun in a dry spell. A stretch that runs into the next season leaves one for each.
  const shoots = m.branches.filter((b) => b.kind === 2).sort((a, b) => a.ts[0] - b.ts[0])
  // what already sits in the tree: a keepsake goes where it won't be hidden behind a bird or a flower
  // (birds and the fruit are big: they count as closer than they are)
  const crowd: { bx: number; by: number; k: number }[] = [...m.flowers.map((f) => ({ bx: f.bx, by: f.by, k: 1 })), ...[...m.birds, ...(m.fruit ? [m.fruit] : [])].map((b) => ({ bx: b.bx, by: b.by + 0.012, k: 0.4 }))]
  m.gaps.slice(0, 8).forEach((g) => {
    // the last few shoots to start before the quiet began; on a bare young trunk, the trunk itself
    const recent = shoots.filter((b) => b.ts[0] <= g.t0).slice(-3).reverse()
    const range = `${fmtDate(dateOf(data.year, g.t0))} to ${fmtDate(dateOf(data.year, g.t1 - 1))}`
    const put = (kind: WeatherKind, t: number, days: number, f: number) => {
      let bx = 0, by = 0, limb = -1
      if (recent.length) {
        // the freest spot along them, the newest shoot first
        let best = -1
        recent.forEach((b, age) => {
          for (const fr of [0.3, 0.5, 0.7, 0.88]) {
            const [x, y] = along(b.xs, b.ys, fr)
            let d = Infinity
            for (const o of crowd) d = Math.min(d, Math.hypot(o.bx - x, o.by - y) * o.k)
            for (const o of out) d = Math.min(d, Math.hypot(o.bx - x, o.by - y) * 0.7)
            d = Math.min(d, 0.05) * (1 - 0.12 * age)
            if (d > best) { best = d; bx = x; by = y; limb = b.limb }
          }
        })
      } else { by = Math.max(0.04, m.trunkAt(g.t0) * (0.5 + f * 0.5)); bx = trunkX(by) }
      const what = kind === 'snow' ? 'icicle' : kind === 'dry' ? 'web' : 'mushroom'
      const said = kind === 'snow' ? `${days} quiet days, snowed in: icicles` : kind === 'dry' ? `${days} quiet days in a dry spell: a spider moved in` : `${days} quiet days ${kind === 'rain' ? 'of rain' : 'in the fog'}, and mushrooms after`
      add({ kind: what, bx, by, limb, t: clampT(t), size: 0.8 + r() * 0.4, n: Math.max(1, Math.round(days)), flip: kind === 'fog' ? true : kind === 'rain' ? false : r() < 0.5, kicker: range, title: said })
    }
    // where the season turns inside the stretch, if it does
    let turn = -1
    for (let d = g.t0 + 1; d < g.t1; d++) if (kindOf(d) !== kindOf(g.t0)) { turn = d; break }
    const first = turn < 0 ? g.len : turn - g.t0
    if (first >= 3 || turn < 0) put(kindOf(g.t0), g.t0 + Math.min(3, first / 2), first, 0.3)
    if (turn >= 0 && g.t1 - turn >= 3) put(kindOf(turn), turn + Math.min(3, (g.t1 - turn) / 2), g.t1 - turn, 0.62)
  })
  return out
}

/** Autumn and winter: the nest is a larder, not a nursery. */
const stashSeason = (t: number) => { const s = seasonOf(t); return s === 'autumn' || s === 'winter' }

// (days are counted from 0 on January 1)
const dateOf = (year: number, d: number) => {
  const t = new Date(Date.UTC(year, 0, 1) + Math.floor(d) * 86400000)
  return t.toISOString().slice(0, 10)
}

/** Where a critter is on day t, in tree space. */
export function critterAt(m: TreeModel, c: Critter, t: number): [number, number] {
  if (c.limb < 0) return [c.bx, c.by]
  const L = m.limbs[c.limb], k = m.lam(c.limb, t)
  return [L.ax + (c.bx - L.ax) * k, L.ay + (c.by - L.ay) * k]
}

/** The critter under a point in tree space, if any; `pxPerUnit` keeps tap targets finger-sized. */
export function hitCritter(m: TreeModel, t: number, x: number, y: number, pxPerUnit: number) {
  const min = 22 / Math.max(1, pxPerUnit)
  let best: Critter | null = null, bd = Infinity
  for (const c of m.critters) {
    if (t < c.t) continue
    const [cx, cy0] = critterAt(m, c, t)
    if (c.kind === 'icicle' && seasonMix(t).winter < 0.4) continue // melted
    const cy = cy0 + (c.kind === 'swing' ? -0.1 : c.kind === 'sign' || c.kind === 'mushroom' || c.kind === 'owl' ? 0.02 : c.kind === 'icicle' || c.kind === 'web' ? -0.015 : 0)
    const rad = Math.max(min, c.kind === 'sign' ? 0.06 : c.kind === 'swing' ? 0.05 : 0.025)
    const d = Math.hypot(cx - x, cy - y)
    if (d < rad && d < bd) { bd = d; best = c }
  }
  if (!best) return null
  const wrapped = best.kind === 'butterfly' && seasonMix(t).winter > 0.5
  return { kicker: best.kicker, title: wrapped ? `${best.title}, wrapped up until spring` : best.title, quote: best.quote }
}

// ---------- sprites ----------

const CELL = 128
// The atlas is painted at 1 or 2 pixels per unit: 2 for the close camera (set by draw.ts each frame).
let KC = 1
export function setCritterDetail(k: number) { KC = k }
const KINDS = ['hole', 'squirrel', 'owl', 'ladybug', 'wing', 'nest', 'egg', 'seat', 'mushroom', 'hive', 'bee', 'mushroom2', 'chrysalis', 'icicle', 'web', 'acorn'] as const
type Cell = (typeof KINDS)[number]
const atlases = new Map<number, HTMLCanvasElement>()
const cellOf = (k: Cell) => KINDS.indexOf(k)

function paintAtlas() {
  const c = document.createElement('canvas')
  c.width = CELL * KC * KINDS.length; c.height = CELL * KC
  const g = c.getContext('2d')!
  g.scale(KC, KC)
  const at = (k: Cell, f: () => void) => { g.save(); g.translate(cellOf(k) * CELL + CELL / 2, CELL / 2); f(); g.restore() }
  const ell = (x: number, y: number, rx: number, ry: number, fill: string, rot = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill() }

  // a knothole: a ring of bark around a dark hollow
  at('hole', () => { ell(0, 0, 40, 52, '#5b3f2a'); ell(0, 2, 33, 45, '#3c2819'); ell(0, 6, 27, 38, '#1a0f0a') })
  // a squirrel peeking out, tail over its back
  at('squirrel', () => {
    ell(26, -10, 22, 34, '#b8642c', 0.5); ell(30, -16, 14, 24, '#d9894a', 0.5) // tail
    ell(0, 22, 26, 24, '#c0703a') // shoulders
    ell(0, 0, 24, 21, '#c97a40') // head
    ell(-15, -19, 7, 11, '#a85c2a', -0.3); ell(15, -19, 7, 11, '#a85c2a', 0.3) // ears
    ell(-15, -18, 3.5, 6, '#e8a8a0', -0.3); ell(15, -18, 3.5, 6, '#e8a8a0', 0.3)
    ell(0, 9, 13, 10, '#f1d3ae') // muzzle
    ell(-9, -2, 4.5, 5.5, '#1b120c'); ell(9, -2, 4.5, 5.5, '#1b120c')
    ell(-7.5, -4, 1.6, 1.6, '#ffffff'); ell(10.5, -4, 1.6, 1.6, '#ffffff')
    ell(0, 6, 3.6, 2.6, '#3a221a')
    ell(-6, 26, 6, 5, '#f1d3ae'); ell(6, 26, 6, 5, '#f1d3ae') // paws on the rim
  })
  // an owl: round, big eyes, ear tufts
  at('owl', () => {
    ell(0, 10, 30, 40, '#7a5a3e')
    ell(0, 18, 20, 28, '#c9a77c')
    for (let i = 0; i < 6; i++) { g.strokeStyle = '#9a7a56'; g.lineWidth = 2; g.beginPath(); g.arc(-8 + (i % 3) * 8, 10 + Math.floor(i / 3) * 12, 4, 0.2, Math.PI - 0.2); g.stroke() }
    g.fillStyle = '#5e4330'; g.beginPath(); g.moveTo(-26, -20); g.lineTo(-20, -44); g.lineTo(-8, -26); g.fill(); g.beginPath(); g.moveTo(26, -20); g.lineTo(20, -44); g.lineTo(8, -26); g.fill()
    ell(0, -18, 28, 20, '#8a6646')
    ell(-12, -18, 11, 11, '#f6ecd2'); ell(12, -18, 11, 11, '#f6ecd2')
    ell(-12, -18, 6, 6, '#f0a92a'); ell(12, -18, 6, 6, '#f0a92a')
    ell(-12, -18, 3.4, 3.4, '#140c08'); ell(12, -18, 3.4, 3.4, '#140c08')
    g.fillStyle = '#e8a33a'; g.beginPath(); g.moveTo(-4, -10); g.lineTo(4, -10); g.lineTo(0, -2); g.fill()
    ell(-9, 50, 6, 3, '#e8a33a'); ell(9, 50, 6, 3, '#e8a33a')
  })
  // a ladybug, seen from above
  at('ladybug', () => {
    ell(0, -30, 16, 13, '#1d1512')
    ell(0, 6, 36, 40, '#d8312a'); ell(-10, -6, 14, 10, 'rgba(255,255,255,.22)', -0.4)
    g.strokeStyle = '#1d1512'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -30); g.lineTo(0, 46); g.stroke()
    for (const [x, y, s] of [[-17, -6, 7], [17, -6, 7], [-20, 20, 6], [20, 20, 6], [-8, 34, 5], [8, 34, 5]]) ell(x, y, s, s, '#1d1512')
    ell(-6, -34, 3, 3, '#ffffff'); ell(6, -34, 3, 3, '#ffffff')
  })
  // a butterfly wing pair (one side; mirrored and flapped when drawn)
  at('wing', () => {
    ell(26, -16, 30, 24, '#f39a3c', -0.5); ell(22, 22, 20, 16, '#f6b24a', 0.4)
    ell(34, -22, 12, 9, '#fff1c8', -0.5); ell(26, 24, 7, 6, '#fff1c8')
    g.strokeStyle = '#3a2416'; g.lineWidth = 3; g.beginPath(); g.ellipse(26, -16, 30, 24, -0.5, 0, Math.PI * 2); g.stroke()
    g.beginPath(); g.ellipse(22, 22, 20, 16, 0.4, 0, Math.PI * 2); g.stroke()
  })
  // a nest: a woven bowl
  at('nest', () => {
    ell(0, 10, 54, 26, '#6e4a2c')
    ell(0, 2, 44, 14, '#3b2717')
    g.strokeStyle = '#9b7148'; g.lineWidth = 3
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI; g.beginPath(); g.ellipse(0, 12, 50 - (i % 3) * 4, 18, (i % 2 ? 0.08 : -0.08), a * 0.2, Math.PI - a * 0.2); g.stroke() }
    g.strokeStyle = '#b58a5a'; g.lineWidth = 2
    for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(-52 + i * 15, 8 + (i % 2) * 6); g.lineTo(-40 + i * 15, 22 - (i % 2) * 6); g.stroke() }
  })
  at('egg', () => { ell(0, 0, 22, 28, '#bfe3ea'); ell(-7, -9, 6, 9, 'rgba(255,255,255,.6)', -0.3); for (const [x, y] of [[6, 4], [-5, 12], [10, 15]]) ell(x, y, 2.4, 2, '#7fa6ad') })
  // the swing's seat
  at('seat', () => {
    g.fillStyle = '#8a5a34'; g.fillRect(-56, -8, 112, 16)
    g.fillStyle = '#a8744a'; g.fillRect(-56, -8, 112, 6)
    g.fillStyle = '#5a3a22'; g.fillRect(-48, -12, 6, 24); g.fillRect(42, -12, 6, 24)
  })
  const shroom = (cap: string, dots: string) => () => {
    g.fillStyle = '#efe4cf'; g.beginPath(); g.moveTo(-10, 50); g.quadraticCurveTo(-14, 10, -8, -4); g.lineTo(8, -4); g.quadraticCurveTo(14, 10, 10, 50); g.fill()
    g.fillStyle = cap; g.beginPath(); g.moveTo(-44, 0); g.quadraticCurveTo(-40, -44, 0, -46); g.quadraticCurveTo(40, -44, 44, 0); g.quadraticCurveTo(0, 10, -44, 0); g.fill()
    for (const [x, y, s] of [[-20, -18, 7], [8, -30, 6], [24, -12, 5], [-4, -10, 4]]) ell(x, y, s, s * 0.8, dots)
  }
  at('mushroom', shroom('#d2453a', '#fbefe0'))
  at('mushroom2', shroom('#c98a3a', '#f6e2bf'))
  // a hive hanging from its branch
  at('hive', () => {
    g.strokeStyle = '#5a3a22'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -56); g.lineTo(0, -40); g.stroke()
    const bands = ['#e9b23f', '#d79a2c', '#e9b23f', '#d79a2c', '#e9b23f']
    bands.forEach((c, i) => ell(0, -26 + i * 15, 26 + Math.sin((i / 4) * Math.PI) * 14, 11, c))
    ell(0, 30, 9, 7, '#3a2410')
    ell(-12, -24, 8, 5, 'rgba(255,255,255,.25)', -0.3)
  })
  // a cocoon on its thread: what a butterfly is in winter (pale silk, so it shows against the leaves)
  at('chrysalis', () => {
    g.strokeStyle = '#6b5a44'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -58); g.lineTo(0, -32); g.stroke()
    ell(0, -30, 6, 5, '#7a6248')
    g.fillStyle = '#b89a6a'; g.beginPath(); g.moveTo(-15, -27); g.quadraticCurveTo(-26, 6, 0, 50); g.quadraticCurveTo(26, 6, 15, -27); g.closePath(); g.fill()
    g.fillStyle = '#ead9b4'; g.beginPath(); g.moveTo(-13, -26); g.quadraticCurveTo(-23, 6, 0, 46); g.quadraticCurveTo(20, 6, 12, -26); g.closePath(); g.fill()
    g.fillStyle = '#fbf2dc'; g.beginPath(); g.moveTo(-9, -22); g.quadraticCurveTo(-17, 4, -4, 34); g.quadraticCurveTo(-6, 4, -3, -22); g.closePath(); g.fill()
    g.strokeStyle = 'rgba(140,108,64,.6)'; g.lineWidth = 2
    for (const y of [-12, 0, 12, 25]) { const w = 17 - Math.max(0, y) * 0.4; g.beginPath(); g.moveTo(-w, y); g.quadraticCurveTo(0, y + 6, w, y); g.stroke() }
  })
  // icicles under a lip of snow
  at('icicle', () => {
    for (const [x, len, w] of [[-30, 36, 9], [-11, 62, 11], [9, 46, 10], [29, 28, 8]]) {
      g.fillStyle = 'rgba(206,228,250,.96)'; g.beginPath(); g.moveTo(x - w, -50); g.lineTo(x + w, -50); g.lineTo(x + 1, -50 + len * 1.6); g.closePath(); g.fill()
      g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.moveTo(x - w * 0.55, -50); g.lineTo(x, -50); g.lineTo(x - w * 0.1, -50 + len * 1.25); g.closePath(); g.fill()
    }
    ell(0, -50, 46, 9, '#f2f7fe'); ell(-8, -53, 30, 5, '#ffffff')
  })
  // a cobweb, fanned out under its branch, and the spider that spun it
  at('web', () => {
    const R = 33, a0 = Math.PI * 0.07, a1 = Math.PI * 0.93, N = 7
    const pt = (i: number, k: number) => { const a = a0 + ((a1 - a0) * i) / N; return [Math.cos(a) * R * k, -56 + Math.sin(a) * R * k] as const }
    g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineCap = 'round'; g.lineWidth = 2
    for (let i = 0; i <= N; i++) { const [x, y] = pt(i, 1.9); g.beginPath(); g.moveTo(0, -56); g.lineTo(x, y); g.stroke() }
    g.lineWidth = 1.5
    for (let k = 0.45; k <= 1.85; k += 0.28) {
      g.beginPath()
      for (let i = 0; i <= N; i++) {
        const [x, y] = pt(i, k)
        if (!i) { g.moveTo(x, y); continue }
        const [mx, my] = pt(i - 0.5, k * 0.9)
        g.quadraticCurveTo(mx, my, x, y)
      }
      g.stroke()
    }
    ell(12, 0, 5.5, 6.5, '#2a2019'); ell(12, -7, 3.2, 3.2, '#2a2019')
    g.strokeStyle = '#2a2019'; g.lineWidth = 1.4
    for (const d of [-1, 1]) for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(12, -2 + i * 2.5); g.lineTo(12 + d * 10, -6 + i * 5); g.stroke() }
  })
  at('acorn', () => {
    ell(0, 6, 17, 22, '#b9793a'); ell(-5, 2, 5, 9, 'rgba(255,255,255,.3)', -0.2)
    g.fillStyle = '#6e4a2a'; g.beginPath(); g.ellipse(0, -10, 20, 12, 0, Math.PI, 0); g.lineTo(20, -8); g.quadraticCurveTo(0, -2, -20, -8); g.closePath(); g.fill()
    g.strokeStyle = '#4f331c'; g.lineWidth = 2; for (const x of [-10, 0, 10]) { g.beginPath(); g.moveTo(x, -20); g.lineTo(x * 1.1, -9); g.stroke() }
    g.strokeStyle = '#4f331c'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -21); g.lineTo(2, -30); g.stroke()
  })
  at('bee', () => { ell(-6, -18, 14, 10, 'rgba(230,244,255,.85)', -0.5); ell(6, -18, 14, 10, 'rgba(230,244,255,.85)', 0.5); ell(0, 0, 24, 17, '#f2c230'); for (const x of [-8, 4]) { g.fillStyle = '#21160e'; g.fillRect(x, -17, 6, 34) } ell(22, 0, 8, 8, '#21160e') })
  return c
}

const signs = new Map<string, HTMLCanvasElement>()
function signSprite(text: string) {
  const key = `${KC}|${text}`
  let c = signs.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = 256 * KC; c.height = 160 * KC
  const g = c.getContext('2d')!
  g.scale(KC, KC)
  g.fillStyle = '#6a4528'; g.fillRect(120, 70, 16, 90)
  g.fillStyle = '#9a6a40'; g.beginPath(); g.roundRect(14, 14, 228, 70, 10); g.fill()
  g.fillStyle = '#b5834f'; g.beginPath(); g.roundRect(14, 14, 228, 24, 10); g.fill()
  g.strokeStyle = '#5a3a22'; g.lineWidth = 4; g.beginPath(); g.roundRect(14, 14, 228, 70, 10); g.stroke()
  g.fillStyle = '#3a2414'; g.textAlign = 'center'; g.textBaseline = 'middle'
  let size = 34
  g.font = `600 ${size}px Fraunces, Georgia, serif`
  while (g.measureText(text).width > 206 && size > 14) { size -= 2; g.font = `600 ${size}px Fraunces, Georgia, serif` }
  g.fillText(text, 128, 50)
  signs.set(key, c)
  return c
}

/** Draw the critters that sit in front of the wood (everything but the squirrel's hole, see drawKnots). */
export function drawCritters(g: CanvasRenderingContext2D, m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, unit: number, time: number, still: boolean, tinted: (c: HTMLCanvasElement) => CanvasImageSource, layer: 'trunk' | 'front', air: { cold: number; wet: number } = { cold: 0, wet: 0 }) {
  if (!m.critters.length) return
  let atlas = atlases.get(KC)
  if (!atlas) atlases.set(KC, (atlas = paintAtlas()))
  const A = tinted(atlas)
  const C = CELL * KC // a cell in the atlas
  const stamp = (k: Cell, x: number, y: number, w: number, h = w, flip = false, alpha = 1) => {
    if (alpha < 1) g.globalAlpha = alpha
    if (flip) { g.save(); g.translate(x, y); g.scale(-1, 1); g.drawImage(A, cellOf(k) * C, 0, C, C, -w / 2, -h / 2, w, h); g.restore() }
    else g.drawImage(A, cellOf(k) * C, 0, C, C, x - w / 2, y - h / 2, w, h)
    if (alpha < 1) g.globalAlpha = 1
  }
  const u = unit // about a leaf's radius, in pixels
  for (const c of m.critters) {
    if (t < c.t) continue
    // (keepsakes of quiet stretches sit on a branch, in front of the leaves; only one on a bare trunk goes with the trunk.
    // The squirrel is in the trunk's knothole, or later in the year up on a limb)
    const onTrunk = (c.kind === 'squirrel' && c.limb < 0) || c.kind === 'sign' || ((c.kind === 'mushroom' || c.kind === 'icicle' || c.kind === 'web') && c.limb < 0)
    if ((layer === 'trunk') !== onTrunk) continue
    const age = t - c.t, pop = Math.min(1, age / 1.2), e = 1 - Math.pow(1 - pop, 3)
    const [tx, ty] = critterAt(m, c, t)
    const x = X(tx, ty), y = Y(ty)
    const tm = still ? 0 : time
    switch (c.kind) {
      case 'sign': { const s = signSprite(c.title.length > 22 ? c.title.split(':')[0] : c.title); const w = u * 2.3; g.drawImage(s, x - w / 2, y - w * 0.6, w, w * 0.625); break }
      case 'mushroom': {
        // red caps after rain, tan ones after fog; a longer stretch brings up more of them, and they grow in over a few days
        const n = Math.min(3, 1 + Math.floor(c.n / 9)), up = Math.min(1, age / Math.max(1.5, Math.min(6, c.n * 0.5))), sz = c.size * (0.25 + 0.75 * (1 - Math.pow(1 - up, 2)))
        for (let i = 0; i < n; i++) { const k = 1 - 0.22 * i; stamp(c.flip ? 'mushroom2' : 'mushroom', x + (i - (n - 1) / 2) * u * 0.6 * sz, y - u * 0.4 * sz * k, u * 0.82 * sz * k) }
        break
      }
      case 'icicle': {
        // they lengthen through the quiet stretch, and melt away when winter does
        const a = Math.min(1, air.cold * 1.8)
        if (a < 0.03) break
        const grown = 0.35 + 0.65 * Math.min(1, age / Math.max(1, c.n)), w = u * 1.25 * c.size, h = w * grown
        stamp('icicle', x, y + h * 0.39, w, h, c.flip, a)
        break
      }
      case 'web': {
        const sway = still ? 0 : Math.sin(tm * 0.9 + c.seed * 8) * 0.05, w = u * 1.6 * c.size * e
        g.save(); g.translate(x, y); g.rotate(sway); stamp('web', 0, w * 0.44, w, w, c.flip, 0.92); g.restore()
        break
      }
      case 'squirrel': {
        // in its knothole in the trunk, or (later in the year) up on a limb, peeking over it
        if (c.limb < 0) stamp('hole', x, y, u * 0.95, u * 1.2)
        // it ducks in and peeks out again
        const peek = still ? 1 : Math.max(0, Math.min(1, 0.5 + 1.6 * Math.sin(tm * 0.6 + c.seed * 9)))
        if (peek > 0.02) { g.save(); g.beginPath(); g.rect(x - u * 1.6, y - u * 2.2, u * 3.2, u * 2.2 + u * 0.2); g.clip(); stamp('squirrel', x + u * 0.1, y - u * 0.25 + (1 - peek * e) * u * 1.1, u * 1.5, u * 1.5, c.flip); g.restore() }
        break
      }
      case 'owl': { const blink = !still && Math.sin(tm * 0.9 + c.seed * 7) > 0.985; stamp('owl', x, y - u * 0.75, u * 1.5 * e, u * 1.5 * e * (blink ? 0.96 : 1)); break }
      case 'ladybug': { const a = still ? 0 : Math.sin(tm * 0.7 + c.seed * 20) * 0.08; stamp('ladybug', x + a * u, y, u * 0.42 * e); break }
      case 'butterfly': {
        // no butterfly flies in winter: it hangs where it was as a chrysalis, and is out again in spring
        const tucked = Math.max(0, Math.min(1, (air.cold - 0.3) / 0.4))
        if (tucked > 0.02) {
          const sway = still ? 0 : Math.sin(tm * 1.1 + c.seed * 12) * 0.1, w = u * 0.8 * e
          g.save(); g.translate(x, y); g.rotate(sway); stamp('chrysalis', 0, w * 0.45, w, w, false, tucked); g.restore()
        }
        if (tucked > 0.98) break
        g.globalAlpha = 1 - tucked
        const ph = tm * 0.8 + c.seed * 30
        const bx = x + Math.sin(ph) * u * 1.6, by = y - u * 0.8 + Math.sin(ph * 2.3) * u * 0.6
        const flap = still ? 0.8 : 0.25 + 0.75 * Math.abs(Math.sin(tm * 9 + c.seed * 5))
        const w = u * 0.75 * e
        g.save(); g.translate(bx, by); g.rotate(Math.sin(ph) * 0.3)
        g.drawImage(A, cellOf('wing') * C, 0, C, C, 0, -w / 2, (w * flap) / 2, w)
        g.scale(-1, 1); g.drawImage(A, cellOf('wing') * C, 0, C, C, 0, -w / 2, (w * flap) / 2, w)
        g.restore()
        g.fillStyle = '#3a2416'; g.fillRect(bx - 1, by - w * 0.25, 2, w * 0.5)
        g.globalAlpha = 1
        break
      }
      case 'nest': {
        const w = u * 1.4 * e
        // eggs in spring and summer; in autumn and winter it is a stash of acorns
        const stash = stashSeason(c.t)
        for (let i = 0; i < c.n; i++) stamp(stash ? 'acorn' : 'egg', x + (i - (c.n - 1) / 2) * w * 0.2, y - w * 0.16 - (i % 2) * w * 0.04, w * 0.24)
        stamp('nest', x, y, w)
        break
      }
      case 'hive': {
        const w = u * 1.1 * e
        stamp('hive', x, y + w * 0.35, w)
        // the bees stay in when it is cold or raining
        const out = 1 - Math.max(air.cold, air.wet)
        if (!still && out > 0.05) for (let i = 0; i < c.n; i++) {
          const ph = tm * (1.3 + i * 0.17) + i * 2.1 + c.seed * 10
          stamp('bee', x + Math.cos(ph) * w * (0.6 + 0.15 * i), y + w * 0.4 + Math.sin(ph * 1.7) * w * 0.45, u * 0.22, u * 0.22, Math.cos(ph) > 0, out)
        }
        break
      }
      case 'swing': {
        const len = u * 2.6 * e
        const sw = still ? 0 : Math.sin(tm * 1.4 + c.seed * 6) * 0.18
        const sx = x + Math.sin(sw) * len, sy = y + Math.cos(sw) * len
        g.strokeStyle = 'rgba(120,96,70,.95)'; g.lineWidth = Math.max(1, u * 0.05)
        g.beginPath(); g.moveTo(x - u * 0.38, y); g.lineTo(sx - u * 0.38, sy); g.moveTo(x + u * 0.38, y); g.lineTo(sx + u * 0.38, sy); g.stroke()
        stamp('seat', sx, sy, u * 1.0, u * 1.0)
        break
      }
    }
  }
}
