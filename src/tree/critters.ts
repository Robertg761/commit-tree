// Little lives in the tree. Each one stands for something real in the year where it can (a squirrel
// moves in at the longest streak, an owl for a night-time peak, ladybugs on weeks of fixes,
// butterflies on weeks of new features, a nest in the busiest week, a hive for commits made with AI
// agents, a swing for the longest rest), and a sign at the foot of the tree says whose it is. Each
// quiet stretch leaves a keepsake on the branch that was growing when it began, in keeping with
// its weather: icicles in snow, mushrooms after rain or fog, a cobweb in a dry spell. And they keep
// to the seasons: butterflies are cocoons in winter, bees stay in from the cold and the rain, and
// the busiest week's nest holds eggs in spring and summer but a stash of acorns in autumn and winter. They're pre-painted sprites, stamped like the leaves.
import { arrive } from './clock'
import type { YearData } from '../data'
import { fmtDate, fmtHour, fmtNum } from '../data'
import { dayOfYear } from '../sim'
import type { TreeModel } from './model'
import { kindOf, seasonMix, seasonOf, type WeatherKind } from './weather'
import { ART, paintSign, rimLight, rng as seeded, type Art, type ArtKind } from './painters'
import { seatOn } from './seat'
import { pinned, seen, stepsOut, type Spot } from './room'

export type CritterKind = 'squirrel' | 'owl' | 'ladybug' | 'butterfly' | 'nest' | 'hive' | 'swing' | 'mushroom' | 'icicle' | 'web' | 'sign'
export interface Critter {
  kind: CritterKind
  /** Where it sits, in tree space, on limb `limb` (or the trunk and ground, -1); it moves out as the limb lengthens. */
  bx: number; by: number; limb: number
  /** The branch it sits on (the close view keeps that wood drawn as far as it), and the point along it. */
  ab?: number; ai?: number
  /** The way that branch runs there on screen, left to right (radians): what hangs from thin wood hangs true to it. */
  slope?: number
  /** Where it is in the close view, if not at (bx, by): there only some of the wood is drawn (paint.ts nearOf), and a ladybird or a butterfly keeps to that. */
  near?: { bx: number; by: number; limb: number; slope: number }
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
  // Nothing sits down on top of what is there already (the birds and the fruit, which the model
  // placed first, and the critters before it): of the places it could go, each takes the clearest.
  const big = [...m.birds, ...(m.fruit ? [m.fruit] : [])]
  const ROOM = 0.085
  const clear = (x: number, y: number) => {
    let d = ROOM
    for (const o of big) d = Math.min(d, Math.hypot(o.bx - x, o.by + 0.01 - y) * 0.85)
    for (const o of out) if (o.kind !== 'sign') d = Math.min(d, Math.hypot(o.bx - x, o.by - y))
    return d
  }
  /** The way a branch runs at point i, as an angle on screen (y down), left to right. */
  const slopeAt = (b: { xs: Float32Array; ys: Float32Array }, i: number) => {
    const a = Math.max(0, i - 1), z = Math.min(b.xs.length - 1, i + 1)
    let dx = b.xs[z] - b.xs[a], dy = -(b.ys[z] - b.ys[a])
    if (dx < 0) { dx = -dx; dy = -dy }
    return Math.atan2(dy, dx || 1e-6)
  }
  /** A seat on the limb that is growing on day t, about `f` of the way along what has grown of it. */
  const seat = (t: number, f: number, age = 0) => {
    const limbs = m.branches.filter((b) => b.kind === 1)
    // (`age`: on a limb at least that many days old, if there is one: stout enough to hang something from)
    const old = limbs.filter((l) => l.ts[0] <= t - age)
    const b = (old.length ? old : limbs.filter((l) => l.ts[0] <= t)).sort((p, q) => q.ts[0] - p.ts[0])[0] ?? limbs[0]
    if (!b) return null
    let end = 0
    while (end < b.ts.length - 1 && b.ts[end + 1] <= t) end++
    const i0 = Math.max(1, Math.min(b.xs.length - 1, Math.round(end * f)))
    let i = i0, best = -1
    for (const d of [0, 2, -2, 4, -4, 6, -6, 8]) {
      const j = i0 + d
      if (j < 1 || j > Math.max(1, end)) continue
      const c = clear(b.xs[j], b.ys[j]) - Math.abs(d) * 0.0015
      if (c > best) { best = c; i = j }
    }
    return { x: b.xs[i], y: b.ys[i], limb: b.limb, t: Math.max(t, b.ts[i] + 0.3), ab: m.branches.indexOf(b), ai: i, slope: slopeAt(b, i) }
  }
  /** The clearest of a few places along a branch (fractions of its length). */
  const spotOn = (b: { xs: Float32Array; ys: Float32Array; ts: Float32Array }, fs: number[]) => {
    let pick = along(b.xs, b.ys, fs[0]), best = -1
    fs.forEach((f, n) => { const p = along(b.xs, b.ys, f), c = clear(p[0], p[1]) - n * 0.002; if (c > best) { best = c; pick = p } })
    return { x: pick[0], y: pick[1], i: pick[2], t: b.ts[pick[2]], slope: slopeAt(b, pick[2]) }
  }
  const shootOf = (week: number) => m.branches.findIndex((b) => b.kind === 2 && m.units[b.u0]?.week === week)

  // the sign at the foot of the tree, from the first day
  add({ kind: 'sign', bx: trunkX(0) + 0.2, by: 0, limb: -1, t: m.start - 1, size: 1, kicker: data.repo ? `Since ${fmtDate(data.repo.createdAt.slice(0, 10))}` : `${data.year}`, title: data.repo ? `${data.repo.fullName}` : `${who}: ${fmtNum(T.commits)} commits in ${data.year}` })

  // a squirrel moves into a knothole the day the longest streak ends
  if (T.longestStreak >= 5 && T.longestStreakEnd) {
    // (a streak still running on the last day would move in after its own stop: be there a couple of days early)
    const t = Math.max(m.start + 0.5, Math.min(m.end - 2.2, dayOfYear(T.longestStreakEnd) + 0.5))
    const y = Math.max(0.12, Math.min(m.trunkAt(t) * 0.75, m.trunkAt(m.end) * 0.45))
    // in a knothole while the bare trunk is still in the frame; later in the year, up on the limb that's growing
    const s = inFrame(trunkX(y), y, -1, t) ? null : seat(t, 0.5)
    add({ kind: 'squirrel', bx: s ? s.x : trunkX(y), by: s ? s.y : y, limb: s ? s.limb : -1, ab: s?.ab, ai: s?.ai, slope: s?.slope, t: s ? clampT(s.t) : t, size: 1, kicker: fmtDate(T.longestStreakEnd), title: `${T.longestStreak} days in a row: a squirrel moved in` })
  }

  // the owl keeps the hours: it comes out for a night-time peak
  const h = T.peakHour
  if (limbsBySize.length && (h >= 21 || h < 5)) {
    // on the limb that's growing when it arrives, a little past halfway through the year
    const s = seat(clampT(m.start + span * 0.55), 0.6)!
    add({ kind: 'owl', bx: s.x, by: s.y + 0.01, limb: s.limb, ab: s.ab, ai: s.ai, slope: s.slope, t: clampT(s.t), size: 1, kicker: `Busiest hour: ${fmtHour(h)}`, title: 'A night owl: most commits land after dark' })
  }

  // the busiest week builds a nest, one egg for each day of it with commits
  {
    let best = -1
    m.weeks.forEach((w, k) => { if (w.commits && (best < 0 || w.commits > m.weeks[best].commits)) best = k })
    const si = best >= 0 ? shootOf(best) : -1, shoot = si >= 0 ? m.branches[si] : undefined
    if (shoot) {
      const { x, y, slope, i: ai } = spotOn(shoot, [0.3, 0.45, 0.18, 0.6])
      const w = m.weeks[best]
      add({ kind: 'nest', bx: x, by: y + 0.006, limb: shoot.limb, ab: si, ai, slope, t: clampT(shoot.ts[1] + 0.5), size: 1, n: Math.max(1, Math.min(5, w.days)), kicker: w.len === 1 ? fmtDate(w.start) : `Week of ${fmtDate(w.start)}`, title: `The busiest ${w.len === 1 ? 'day' : 'week'}: ${fmtNum(w.commits)} commits, ${stashSeason(clampT(shoot.ts[1] + 0.5)) ? 'a stash of acorns' : 'a nest'}`, quote: w.msgs[0] })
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
    // (both keep to the wood of their week: a ladybird walks its branch, a butterfly flutters about the
    // branch's end, and hangs from it as a chrysalis in winter)
    for (const { k, msg } of pick(FIX, 4)) {
      const w = m.weeks[k], bi = shootOf(k)
      if (bi < 0) continue
      const b = m.branches[bi], p = spotOn(b, [0.45, 0.62, 0.3, 0.78])
      add({ kind: 'ladybug', bx: p.x, by: p.y, limb: b.limb, ab: bi, ai: p.i, slope: p.slope, t: p.t + 1.5, size: 1, kicker: w.len === 1 ? fmtDate(w.start) : `Week of ${fmtDate(w.start)}`, title: 'A bug fixed', quote: msg })
    }
    for (const { k, msg } of pick(FEAT, 3)) {
      const w = m.weeks[k], bi = shootOf(k)
      if (bi < 0) continue
      const b = m.branches[bi], p = spotOn(b, [0.86, 0.7, 1])
      add({ kind: 'butterfly', bx: p.x, by: p.y, limb: b.limb, ab: bi, ai: p.i, slope: p.slope, t: p.t + 1.5, size: 1, kicker: w.len === 1 ? fmtDate(w.start) : `Week of ${fmtDate(w.start)}`, title: 'Something new', quote: msg })
    }
  }

  // a hive for the commits written with AI agents
  if (T.aiCommits > 0 && limbsBySize.length) {
    // under the limb that's growing on the day of the first one (or a third of the way through the year)
    const firstAi = data.repo?.msgs.filter((c) => c.ai).map((c) => c.date).sort()[0] ?? data.sim.firstAi
    const s = seat(clampT(firstAi ? dayOfYear(firstAi.slice(0, 10)) : m.start + span * 0.35), 0.45)!
    add({ kind: 'hive', bx: s.x, by: s.y - 0.012, limb: s.limb, ab: s.ab, ai: s.ai, slope: s.slope, t: clampT(s.t), size: 1, n: 3 + Math.min(4, Math.round(Math.log10(1 + T.aiCommits))), ...(() => {
      // (a big repo is only sampled: the share is of the commits read, as the highlight says, never of them all)
      const r = data.repo, of = r && r.sampleSize < T.commits ? r.sampleSize : T.commits, n = r ? r.ai : T.aiCommits
      return of < T.commits
        ? { kicker: `${Math.round((100 * n) / Math.max(1, of))}% of a sample`, title: `${fmtNum(n)} of ${fmtNum(of)} sampled commits have an AI author or co-author: the hive` }
        : { kicker: `${Math.round((100 * n) / Math.max(1, of))}% of commits`, title: `${fmtNum(n)} commits made with AI agents: the hive` }
    })() })
  }

  // a swing on the lowest limb for the longest rest
  {
    const low = m.branches.filter((b) => b.kind === 1).sort((a, b) => a.ys[0] - b.ys[0])[0]
    const rest = [...m.gaps].sort((a, b) => b.len - a.len)[0]
    if (low) {
      // (where the limb runs most nearly level, about half way along: a swing on a climbing limb has
      // one rope tied far above the other)
      const n = low.xs.length - 1
      let li = Math.round(n * 0.5), lv = Infinity
      for (let i = Math.max(1, Math.round(n * 0.3)); i <= Math.round(n * 0.75); i++) { const v = Math.abs(slopeAt(low, i)) + Math.abs(i / n - 0.5) * 0.3; if (v < lv) { lv = v; li = i } }
      const x = low.xs[li], y = low.ys[li]
      const t = clampT(rest ? rest.t1 : low.ts[Math.min(low.ts.length - 1, 6)] + 3)
      // on the lowest limb while that's in the frame; after a rest late in the year, on the limb that's growing
      // (on a limb some weeks old, between a quarter and three fifths of the way along what has grown of
      // it: a swing tied near a young limb's tip hung from a needle)
      let s = inFrame(x, y, low.limb, t) ? null : seat(t, 0.4, 24)
      if (s) {
        // (there too, the most level wood near it)
        const b = m.branches[s.ab]
        let end = 0
        while (end < b.ts.length - 1 && b.ts[end + 1] <= s.t) end++
        const lo = Math.max(1, Math.round(end * 0.25)), hi = Math.max(lo, Math.round(end * 0.6))
        let bi = s.ai, bv = s.ai >= lo && s.ai <= hi ? Math.abs(s.slope) : Infinity
        for (let d = -4; d <= 4; d++) { const j = s.ai + d; if (j < lo || j > hi || j >= b.xs.length - 1 || b.ts[j] > s.t) continue; const v = Math.abs(slopeAt(b, j)) + Math.abs(d) * 0.02; if (v < bv) { bv = v; bi = j } }
        if (bv === Infinity) bi = Math.min(hi, Math.max(lo, s.ai))
        if (bi !== s.ai) s = { ...s, x: b.xs[bi], y: b.ys[bi], ai: bi, slope: slopeAt(b, bi) }
      }
      add({ kind: 'swing', bx: s ? s.x : x, by: s ? s.y : y, limb: s ? s.limb : low.limb, ab: s ? s.ab : m.branches.indexOf(low), ai: s ? s.ai : li, slope: s ? s.slope : slopeAt(low, li), t: s ? clampT(s.t) : t, size: 1, kicker: rest ? `${fmtDate(dateOf(data.year, rest.t0))} to ${fmtDate(dateOf(data.year, rest.t1 - 1))}` : 'No long rests', title: rest ? `The longest rest: ${rest.len} days off` : 'Not one week off all year. Have a swing.' })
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
    const recent = shoots.filter((b) => b.ts[0] <= g.t0).slice(-5).reverse()
    const range = `${fmtDate(dateOf(data.year, g.t0))} to ${fmtDate(dateOf(data.year, g.t1 - 1))}`
    // (mushrooms come up on wood that can hold them: the stout part of a limb near the trunk, never out on a twig)
    const stout = m.branches.filter((b) => b.kind === 1 && b.ts[0] <= g.t0).sort((a, b) => a.ts[0] - b.ts[0]).slice(-4).reverse()
    const put = (kind: WeatherKind, t: number, days: number, f: number) => {
      let bx = 0, by = 0, limb = -1, ab = -1, ai = 0, slope = 0
      const fungus = kind === 'rain' || kind === 'fog'
      // (a willow's limbs are hidden in its curtain: its mushrooms come up in the grass at its foot, the rest sit on its trunk)
      const from = m.style.kind === 'willow' ? [] : fungus ? stout : recent
      if (from.length) {
        // the freest spot along them, the newest first
        let best = -1
        from.forEach((b, age) => {
          for (const fr of fungus ? [0.18, 0.28, 0.38] : [0.3, 0.5, 0.7, 0.88]) {
            const [x, y] = along(b.xs, b.ys, fr)
            let d = Infinity
            for (const o of crowd) d = Math.min(d, Math.hypot(o.bx - x, o.by - y) * o.k)
            for (const o of out) d = Math.min(d, Math.hypot(o.bx - x, o.by - y) * 0.7)
            d = Math.min(d, 0.08) * (1 - 0.12 * age)
            if (d > best) { best = d; bx = x; by = y; limb = b.limb; ab = m.branches.indexOf(b); ai = Math.round(fr * (b.xs.length - 1)); slope = slopeAt(b, ai) }
          }
        })
      } else if (fungus) { by = 0; bx = trunkX(0) + (r() < 0.5 ? -1 : 1) * (0.05 + 0.03 * f) } // (in the grass at the foot of a young tree)
      else { by = Math.max(0.04, m.trunkAt(g.t0) * (0.5 + f * 0.5)); bx = trunkX(by) }
      const what = kind === 'snow' ? 'icicle' : kind === 'dry' ? 'web' : 'mushroom'
      const said = kind === 'snow' ? `${days} quiet days, snowed in: icicles` : kind === 'dry' ? `${days} quiet days in a dry spell: a spider moved in` : `${days} quiet days ${kind === 'rain' ? 'of rain' : 'in the fog'}, and mushrooms after`
      add({ kind: what, bx, by, limb, ab: ab >= 0 ? ab : undefined, ai: ab >= 0 ? ai : undefined, slope, t: clampT(t), size: 0.8 + r() * 0.4, n: Math.max(1, Math.round(days)), flip: kind === 'fog' ? true : kind === 'rain' ? false : r() < 0.5, kicker: range, title: said })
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
  const p = nearPose && c.near ? c.near : c
  if (p.limb < 0) return [p.bx, p.by]
  const L = m.limbs[p.limb], k = m.lam(p.limb, t)
  return [L.ax + (p.bx - L.ax) * k, L.ay + (p.by - L.ay) * k]
}
/** Is the frame being drawn the close view? (Set by drawCritters: then `near` places apply, in hit tests too.) */
let nearPose = false

/** The critter under a point in tree space, if any; `pxPerUnit` keeps tap targets finger-sized. */
export function hitCritter(m: TreeModel, t: number, x: number, y: number, pxPerUnit: number) {
  const min = 22 / Math.max(1, pxPerUnit)
  let best: Critter | null = null, bd = Infinity
  for (const c of m.critters) {
    if (t < c.t || away.has(c) || stepsOut(c) || (c.kind === 'sign' && nearPose)) continue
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

// The pictures are painted (painters.ts) at 1, 2 or 3 pixels per unit, whichever the zoom calls
// for, and packed into one atlas for each, so that one dusk tint covers every critter.
interface Slot { x: number; y: number; w: number; h: number; ax: number; ay: number }
const SLOTS = new Map<ArtKind, Slot>()
let ATLAS_W = 0, ATLAS_H = 0
{
  // shelves, tallest first
  const kinds = (Object.keys(ART) as ArtKind[]).sort((a, b) => ART[b].h - ART[a].h)
  let x = 0, y = 0, shelf = 0
  for (const k of kinds) {
    const a: Art = ART[k], w = a.w + 4, h = a.h + 4
    if (x + w > 520) { x = 0; y += shelf; shelf = 0 }
    SLOTS.set(k, { x: x + 2, y: y + 2, w: a.w, h: a.h, ax: a.ax, ay: a.ay })
    x += w; shelf = Math.max(shelf, h); ATLAS_W = Math.max(ATLAS_W, x)
  }
  ATLAS_H = y + shelf
}
const atlases = new Map<number, HTMLCanvasElement>()
function paintAtlas(K: number) {
  const c = document.createElement('canvas')
  c.width = ATLAS_W * K; c.height = ATLAS_H * K
  const g = c.getContext('2d')!
  let n = 0
  for (const [k, s] of SLOTS) {
    const a: Art = ART[k]
    const cell = document.createElement('canvas')
    cell.width = Math.ceil(s.w * K); cell.height = Math.ceil(s.h * K)
    const x = cell.getContext('2d')!
    x.scale(K, K); x.translate(s.w / 2, s.h / 2)
    a.paint(x, seeded(++n * 77 + 5))
    if (a.rim) rimLight(cell, 1.3 * K)
    g.drawImage(cell, s.x * K, s.y * K)
  }
  return c
}

const signs = new Map<string, HTMLCanvasElement>()
function signSprite(text: string, K: number) {
  const key = `${K}|${text}`
  let c = signs.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = 256 * K; c.height = 160 * K
  const g = c.getContext('2d')!
  g.scale(K, K)
  paintSign(g, text, seeded(9))
  signs.set(key, c)
  return c
}

// Up close only the newest ladybird and the newest butterfly are about: the ones before them have
// moved on (pulled back, at the year's end, they are all in the tree again).
const away = new Set<Critter>()
/** What hangs under its branch, not on it. */
const HANGS = new Set<string>(['hive', 'icicle', 'web', 'swing'])
/** Pictures that read the same mirrored: they can turn their lit side to wherever the sun is. */
/** The owl beside a songbird: a good head taller (painted at the songbird's size it read as a toy). */
const OWL = 1.35
const EITHER_WAY = new Set<ArtKind>(['mushroom', 'mushroom2', 'hive', 'owl', 'hole', 'icicle', 'chrysalis', 'egg', 'acorn'])
/** Up close, what has to have real wood to sit on or hang from: never a twig, a stalk or air. */
const NEEDS_WOOD = new Set<string>(['nest', 'owl', 'squirrel', 'hive', 'swing', 'icicle'])
/**
 * Where a critter meets the wood on screen (as for seatOn), and whether, up close, it has none to be
 * on (`bare`: it steps out of the picture until it has). One that has wood a little way off moves to it.
 */
function placeOf(c: Critter, x: number, y: number, u: number, under: boolean): { on: ReturnType<typeof seatOn>; bare: boolean } {
  if (c.limb < 0 || c.kind === 'sign' || c.kind === 'ladybug') return { on: null, bare: false }
  // (up close, a nest, a squirrel or a swing wants wood not much steeper than a third of a right angle: a
  // nest tilted on a climbing limb looks glued on)
  const need = nearPose && NEEDS_WOOD.has(c.kind), steep = need && c.kind !== 'owl' && c.kind !== 'hive' ? 0.72 : 1.05
  const on = seatOn(x, y, 8 * u, under, steep)
  if (on || !need) return { on, bare: false }
  const far = seatOn(x, y, 44 * u, under, Math.min(steep, 0.8))
  // (the one the story is showing never steps out: it looks further for wood rather than stand on air)
  const wide = !far && pinned(c) ? seatOn(x, y, 130 * u, under, 1.05) : null
  return { on: far ?? wide, bare: !far && !wide }
}
/** Icicles melt once their quiet stretch is over (0..1 left): a January comb hanging on among February's blossoms is a leftover. */
const iceLeft = (c: Critter, t: number) => (pinned(c) ? 1 : 1 - Math.max(0, Math.min(1, (t - c.t - c.n - 2) / 5)))
/** Up close, how long after its day a critter stays (days): the year moves on, and a December crown
 *  holding every creature since September is a shelf of ornaments. */
const tenureOf = (m: TreeModel) => Math.max(14, Math.min(32, (m.end - m.start) * 0.09))
/**
 * Draw the critters of one layer: those that go with the trunk (under the limbs in front), or
 * those in front of the leaves. `cr` is the radius of a leaf clump on screen, in CSS pixels:
 * every critter is sized from it (their pictures are life-size when it is 120). `tinted` gives
 * the atlas in the day's light (the key says which atlas it is).
 */
/** Before a frame's critters are placed or drawn: is it the close view (`few` > 0.5), and who has moved on. */
export function prepCritters(m: TreeModel, t: number, few: number) {
  nearPose = few > 0.5
  away.clear()
  if (few > 0.5) for (const kind of ['ladybug', 'butterfly']) {
    let newest: Critter | null = null
    for (const c of m.critters) if (c.kind === kind && c.t <= t && (!newest || c.t > newest.t)) newest = c
    for (const c of m.critters) if (c.kind === kind && c !== newest && newest && t > newest.t + 0.4 && !pinned(c)) away.add(c)
  }
}

/** Where each critter that is out today is on screen, for room.ts: `cr` as for drawCritters. */
export function critterSpots(m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, cold: number, spots: Spot[], bare = 0) {
  const u = cr / 120
  // (a butterfly hangs as a chrysalis in the cold, or once the leaves are falling: drawCritters)
  const tucked = cold > 0.44 || bare > 0.35
  for (const c of m.critters) {
    if (t < c.t || away.has(c) || c.kind === 'sign') continue
    if (c.kind === 'icicle' && Math.min(1, cold * 1.8) * iceLeft(c, t) < 0.03) continue
    const [tx, ty] = critterAt(m, c, t)
    let x = X(tx, ty), y = Y(ty)
    // (where it will be drawn: on the bark, as drawCritters seats it)
    const { on, bare } = placeOf(c, x, y, u, HANGS.has(c.kind) || (c.kind === 'butterfly' && (cold > 0.3 || tucked)))
    if (on && c.kind !== 'butterfly') { x = on.x; y = on.y }
    // [how far up its middle is from where it touches the wood, its radius], in picture units
    const [up, r, rank] = c.kind === 'owl' ? [70 * OWL, 60 * OWL, 3] : c.kind === 'squirrel' ? (c.limb < 0 ? [10, 36, 3] : [56, 54, 3]) : c.kind === 'nest' ? [22, 58, 3]
      : c.kind === 'hive' ? [-58, 46, 3] : c.kind === 'butterfly' ? (tucked ? [-26, 22, 2] : [cr * 0.35 / u, 34, 2]) : c.kind === 'ladybug' ? [4, 24, 2]
      : c.kind === 'swing' ? [-50, 56, 2.5] : c.kind === 'mushroom' ? [30, 30, 1] : c.kind === 'icicle' ? [-16, 34, 1] : c.kind === 'web' ? [-50, 50, 1] : [0, 30, 1]
    const sp: Spot = { key: c, x, y: y - up * u, r: r * u, rank, t: c.t, out: (bare || (nearPose && t > c.t + tenureOf(m))) && !pinned(c) }
    // (the swing is long: its ropes and its seat below)
    if (c.kind === 'swing') { sp.x2 = x; sp.y2 = y + cr * 1.6; sp.r2 = 56 * u }
    // (and the squirrel's tail, up behind it on the left)
    if (c.kind === 'squirrel') { sp.x2 = x - 50 * u; sp.y2 = y - (up + 6) * u; sp.r2 = 34 * u }
    spots.push(sp)
  }
}

/** How much of the critter being drawn is seen (room.ts): every stamp of it is drawn at that. */
let fadeNow = 1
/** How far the critter being drawn has faded in on arriving. */
let arriveA = 1

export function drawCritters(g: CanvasRenderingContext2D, m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, time: number, still: boolean, tinted: (c: HTMLCanvasElement, key: string) => CanvasImageSource, layer: 'trunk' | 'front', air: { cold: number; wet: number; bare?: number } = { cold: 0, wet: 0 }, sunLeft = false, few = 0) {
  if (!m.critters.length) return
  if (layer === 'trunk' && few >= 0) prepCritters(m, t, few)
  const need = (cr * Math.abs(g.getTransform().a)) / 120, K = need <= 1.2 ? 1 : need <= 2.3 ? 2 : 3
  let atlas = atlases.get(K)
  if (!atlas) atlases.set(K, (atlas = paintAtlas(K)))
  const A = tinted(atlas, `critters|${K}`)
  const u = cr / 120 // pixels on screen for each unit of a picture
  /** The one place a critter's picture is drawn: its foot (the point that touches the wood) at (x, y). */
  const stamp = (k: ArtKind, x: number, y: number, size = 1, o: { alpha?: number; flip?: boolean; sy?: number; rot?: number } = {}) => {
    // (stepping out of the picture, or back in, it shrinks into its place on the wood and is mostly
    // solid while it does: half see-through over the leaves, a creature is a pale ghost)
    const fz = fadeNow >= 1 ? 1 : 0.5 + 0.5 * fadeNow * fadeNow * (3 - 2 * fadeNow)
    const s = SLOTS.get(k)!, z = u * size * fz, sy = o.sy ?? 1
    // (with the sun on the left, the ones that are the same both ways round are turned, so their lit side faces it)
    const flip = !!o.flip !== (sunLeft && EITHER_WAY.has(k))
    const al = (o.alpha ?? 1) * Math.min(1, fadeNow * 2.2) * arriveA
    if (al < 1) g.globalAlpha = Math.max(0, al)
    if (flip || o.rot) {
      g.save(); g.translate(x, y); if (o.rot) g.rotate(o.rot); if (flip) g.scale(-1, 1)
      g.drawImage(A, s.x * K, s.y * K, s.w * K, s.h * K, (-s.w / 2 - s.ax) * z, (-s.h / 2 - s.ay) * z * sy, s.w * z, s.h * z * sy)
      g.restore()
    } else g.drawImage(A, s.x * K, s.y * K, s.w * K, s.h * K, x + (-s.w / 2 - s.ax) * z, y + (-s.h / 2 - s.ay) * z * sy, s.w * z, s.h * z * sy)
    if (al < 1) g.globalAlpha = 1
  }
  /** The shade of something sitting on the wood, `w` picture units wide. */
  const shade = (x: number, y: number, w: number, alpha = 0.6, a = 0) => {
    const s = SLOTS.get('shadow')!
    g.save(); g.translate(x, y); if (a) g.rotate(a)
    g.globalAlpha = alpha * fadeNow * arriveA; g.drawImage(A, s.x * K, s.y * K, s.w * K, s.h * K, -w * u * (sunLeft ? 0.38 : 0.62), -w * u * 0.1, w * u, w * u * 0.3)
    g.restore()
  }
  for (const c of m.critters) {
    // (the sign at the tree's foot is for the whole tree, seen whole: up close it is only ever half in the picture)
    // (the name sign at the foot is for a nearer look: pulled right back, or on the card, it is a smudge)
    // (and the keepsakes of quiet stretches too: pulled back, a toadstool or an icicle is a speck)
    if (t < c.t || away.has(c) || (c.kind === 'sign' && (nearPose || cr < 30))) continue
    if (cr < 30 && (c.kind === 'mushroom' || c.kind === 'icicle' || c.kind === 'web') && !pinned(c)) continue
    // (keepsakes of quiet stretches sit on a branch, in front of the leaves; only one on a bare trunk goes with the trunk.
    // The squirrel is in the trunk's knothole, or later in the year up on a limb)
    const onTrunk = (c.kind === 'squirrel' && c.limb < 0) || c.kind === 'sign' || ((c.kind === 'mushroom' || c.kind === 'icicle' || c.kind === 'web') && c.limb < 0)
    if ((layer === 'trunk') !== onTrunk) continue
    // (where it would sit on something else, it steps out of the picture for now: room.ts)
    fadeNow = c.kind === 'sign' ? 1 : seen(c)
    if (fadeNow < 0.01) continue
    // (it settles in over a day of the year, and over at least half a second: scrolled past fast, not in one frame)
    // (it comes in near its size, fading in as it settles: swelling up from a speck it read as a balloon)
    const age = t - c.t, pop = arrive(c, age / 1.2, time, 0.55, still), e = 0.82 + 0.18 * (1 - Math.pow(1 - pop, 3))
    arriveA = Math.min(1, pop * 2.2)
    const [tx, ty] = critterAt(m, c, t)
    let x = X(tx, ty), y = Y(ty)
    // On a limb thick enough to be painted, it sits on the bark's upper side (or hangs from its
    // underside), not on the limb's centre line; `on` is null on a thin twig or against the trunk.
    const { on } = placeOf(c, x, y, u, HANGS.has(c.kind) || (c.kind === 'butterfly' && (air.cold > 0.3 || (air.bare ?? 0) > 0.35)))
    if (on && c.kind !== 'butterfly') { x = on.x; y = on.y }
    // (on thin wood, the way the model's branch runs there)
    const slope = nearPose && c.near ? c.near.slope : c.slope
    const lean = on ? on.a : c.limb >= 0 && slope !== undefined ? Math.max(-1.05, Math.min(1.05, slope)) : 0
    const tm = still ? 0 : time
    switch (c.kind) {
      case 'sign': {
        // (not on the card, which has the name in its own words)
        if (still) break
        const text = c.title.length > 22 ? c.title.split(':')[0] : c.title, w = cr * 2.2
        g.drawImage(tinted(signSprite(text, K), `sign|${K}|${text}`), x - w / 2, y - w * 0.6, w, w * 0.625)
        break
      }
      case 'mushroom': {
        // red caps after rain, tan ones after fog; a longer stretch brings up more of them, and they grow in over a few days
        const n = Math.min(3, 1 + Math.floor(c.n / 9)), up = Math.min(1, age / Math.max(1.5, Math.min(6, c.n * 0.5))), sz = c.size * (0.25 + 0.75 * (1 - Math.pow(1 - up, 2)))
        if (on || c.limb < 0) shade(x, y, 34 * n * sz, 0.5, lean)
        for (let i = n - 1; i >= 0; i--) {
          // (side by side along the branch)
          const dx = (i - (n - 1) / 2) * u * 34 * sz * (i % 2 ? 1 : -1) * (n > 1 ? 1 : 0) + (n > 1 ? (i - (n - 1) / 2) * u * 8 * sz : 0)
          stamp(c.flip ? 'mushroom2' : 'mushroom', x + dx * Math.cos(lean), y + dx * Math.sin(lean), sz * (1 - 0.24 * i), lean ? { rot: lean * 0.5 } : {})
        }
        break
      }
      case 'icicle': {
        // they lengthen through the quiet stretch, and melt away when winter does
        const a = Math.min(1, air.cold * 1.8) * iceLeft(c, t)
        if (a < 0.03) break
        stamp('icicle', x, y + u * 4, c.size, { alpha: a, sy: 0.5 + 0.5 * Math.min(1, age / Math.max(1, c.n)), rot: Math.max(-0.3, Math.min(0.3, lean)) })
        break
      }
      case 'web': stamp('web', x, y, c.size * e, { alpha: 0.92, rot: still ? 0 : Math.sin(tm * 0.9 + c.seed * 8) * 0.05 }); break
      case 'squirrel': {
        if (c.limb < 0) {
          // in its knothole in the trunk: it leans out to look, and ducks back in
          stamp('hole', x, y, 1)
          const peek = still ? 1 : Math.max(0, Math.min(1, 0.5 + 1.6 * Math.sin(tm * 0.6 + c.seed * 9)))
          if (peek * e > 0.02) {
            g.save(); g.beginPath(); g.ellipse(x, y + u, 20 * u, 26 * u, 0.08, 0, Math.PI * 2); g.clip()
            stamp('squirrel', x - u * 21 + (1 - peek * e) * u * 10, y + u * 66 + (1 - peek * e) * u * 44, 0.8)
            g.restore()
          }
        } else {
          // later in the year, up on a limb with its acorn
          if (on) shade(x, y, 70, 0.6, lean)
          stamp('squirrel', x, y - (still ? 0 : Math.max(0, Math.sin(tm * 2.2 + c.seed * 9)) * u * 1.5), e)
        }
        break
      }
      case 'owl': { const blink = !still && Math.sin(tm * 0.9 + c.seed * 7) > 0.985; if (on) shade(x, y, 66 * OWL, 0.6, lean); stamp('owl', x, y, e * OWL, { sy: blink ? 0.97 : 1 }); break }
      case 'ladybug': {
        // it walks a little way along its branch and back
        const a = still ? 0 : Math.sin(tm * 0.5 + c.seed * 20), go = a * u * 9, dir = (still ? 1 : Math.cos(tm * 0.5 + c.seed * 20)) >= 0 ? 0 : Math.PI
        stamp('ladybug', x + Math.cos(lean) * go, y + Math.sin(lean) * go, e, { rot: lean + dir })
        break
      }
      case 'butterfly': {
        // no butterfly flies in winter: it hangs where it was as a chrysalis, and is out again in spring
        // (one or the other: the change is quick, not a season of ghosts)
        // (and once the leaves are falling, it is already too cold: nothing flutters over bare November twigs)
        const tucked = Math.max(0, Math.min(1, Math.max((air.cold - 0.44) / 0.08, ((air.bare ?? 0) - 0.3) / 0.1)))
        if (tucked > 0.02) stamp('chrysalis', on ? on.x : x, on ? on.y : y, e, { alpha: tucked, rot: still ? 0 : Math.sin(tm * 1.1 + c.seed * 12) * 0.1 })
        if (tucked > 0.98) break
        const ph = tm * 0.8 + c.seed * 30
        const bx = x + Math.sin(ph) * cr * 0.7, by = y - cr * 0.35 + Math.sin(ph * 2.3) * cr * 0.26
        const flap = still ? 0.8 : 0.2 + 0.8 * Math.abs(Math.sin(tm * 9 + c.seed * 5))
        const s = SLOTS.get('wing')!, z = u * e
        g.save(); g.translate(bx, by); g.rotate(Math.sin(ph) * 0.3 + 0.2); g.globalAlpha = (1 - tucked) * fadeNow * arriveA
        for (const d of [1, -1]) { g.save(); g.scale(d * flap, 1); g.drawImage(A, s.x * K, s.y * K, s.w * K, s.h * K, 0, (-s.h / 2) * z, s.w * z, s.h * z); g.restore() }
        g.restore()
        stamp('bfbody', bx, by, e, { alpha: 1 - tucked, rot: Math.sin(ph) * 0.3 + 0.2 })
        break
      }
      case 'nest': {
        // eggs in spring and summer; in autumn and winter it is a stash of acorns
        const stash = stashSeason(c.t)
        // (it settles into the slope of its branch a little, eggs and all)
        const tilt = lean * 0.6, cs = Math.cos(tilt), sn = Math.sin(tilt)
        if (on) shade(x, y, 120, 0.6, lean)
        stamp('nestb', x, y, e, { rot: tilt })
        for (let i = 0; i < c.n; i++) {
          const ex = (i - (c.n - 1) / 2) * u * 17 * e, ey = -u * (14 + (i % 2) * 4) * e
          stamp(stash ? 'acorn' : 'egg', x + ex * cs - ey * sn, y + ex * sn + ey * cs, e, { rot: (i - (c.n - 1) / 2) * 0.16 + tilt })
        }
        stamp('nest', x, y, e, { rot: tilt })
        break
      }
      case 'hive': {
        stamp('hive', x, y, e, { rot: still ? 0 : Math.sin(tm * 0.8 + c.seed * 4) * 0.03 })
        // the bees stay in when it is cold or raining
        const out = 1 - Math.max(air.cold, air.wet)
        if (!still && out > 0.05) for (let i = 0; i < c.n; i++) {
          const ph = tm * (1.3 + i * 0.17) + i * 2.1 + c.seed * 10
          stamp('bee', x + Math.cos(ph) * u * (50 + 12 * i), y + u * 70 + Math.sin(ph * 1.7) * u * 36, e, { alpha: out, flip: Math.sin(ph) > 0 })
        }
        break
      }
      case 'swing': {
        const len = cr * 1.9 * e
        const sw = still ? 0 : Math.sin(tm * 1.4 + c.seed * 6) * 0.18
        const sx = x + Math.sin(sw) * len, sy = y + Math.cos(sw) * len
        // two ropes, each a dark strand with the sun along it
        g.lineCap = 'round'; g.globalAlpha = fadeNow * arriveA
        for (const [col, lw, off] of [['rgba(92,70,58,.96)', Math.max(1, u * 2.6), 0], ['rgba(232,204,160,.75)', Math.max(0.5, u * 0.9), u * 0.7]] as [string, number, number][]) {
          g.strokeStyle = col; g.lineWidth = lw
          // (each rope is tied where the branch is above it)
          const tie = Math.tan(Math.max(-0.5, Math.min(0.5, lean))) * u * 38
          g.beginPath(); g.moveTo(x - u * 38 + off, y - tie); g.lineTo(sx - u * 38 + off, sy - u * 2); g.moveTo(x + u * 38 + off, y + tie); g.lineTo(sx + u * 38 + off, sy - u * 2); g.stroke()
        }
        g.globalAlpha = 1
        stamp('seat', sx, sy, e, { rot: -sw * 0.6 })
        break
      }
    }
  }
  fadeNow = 1; arriveA = 1
}
