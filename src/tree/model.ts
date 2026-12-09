// The year as a tree. January is at the roots and December at the crown. Each week with commits
// grows a branch (longer for busier weeks), commits are leaves, releases are flowers, the people
// (or projects) arriving for the first time are birds, the busiest day is a golden fruit, and a
// week with no commits leaves the trunk bare. Every element carries the day it appears and the
// real fact it stands for. Only the shapes are invented; the counts and dates are the data.
import type { YearData } from '../data'
import { MONTHS, fmtDate, fmtHour, fmtNum } from '../data'
import { addDays, dayOfYear, runsAndGaps } from '../sim'

export interface Seg { x1: number; y1: number; cx: number; cy: number; x2: number; y2: number; w1: number; w2: number; t0: number; t1: number }
export interface Leaf { x: number; y: number; r: number; a: number; t: number; hue: number; light: number; week: number }
export interface Flower { x: number; y: number; t: number; label: string; date: string }
export interface Bird { x: number; y: number; t: number; name: string; date: string; color: string; flip: boolean }
export interface Fruit { x: number; y: number; t: number; date: string; n: number }
export interface Week { start: string; len: number; commits: number; days: number; msgs: string[] }
export interface Gap { t0: number; t1: number; len: number }
export interface TreeModel {
  segs: Seg[]; leaves: Leaf[]; flowers: Flower[]; birds: Bird[]; fruit: Fruit | null
  weeks: Week[]; gaps: Gap[]; start: number; end: number; height: number
  bounds: { minX: number; maxX: number; maxY: number }
  /** Trunk height at a given day: the tree grows up through the year. */
  trunkAt: (t: number) => number
  trunkWidth: (t: number) => number
  commitsBy: (t: number) => number
  name: { title: string; why: string[] }
  /** How big the tree is on the first day, and why. */
  sapling: { size: number; date: string; line: string }
}

function rng(seed: string) {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19) }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}

const BIRD_COLORS = ['#e8553e', '#3d7fd9', '#f2b632', '#8a4fd8', '#2fa37a', '#e27bb1', '#5b6b7a', '#ff8a3d']

export function buildTree(data: YearData): TreeModel {
  const rand = rng(data.repo?.fullName ?? data.owner)
  const y = data.year, last = data.sim.lastDay
  const days = data.days
  const active = Object.keys(days).filter((d) => d.startsWith(String(y)) && d <= last).sort()
  const firstActive = active[0] ?? `${y}-01-01`
  const born = data.repo && data.repo.createdAt.startsWith(String(y)) ? data.repo.createdAt : null
  const startDate = born && born < firstActive ? born : addDays(firstActive, -3) < `${y}-01-01` ? `${y}-01-01` : addDays(firstActive, -3)
  const start = dayOfYear(startDate), end = dayOfYear(last)
  const span = Math.max(1, end - start)
  const total = data.totals.commits || 1

  // cumulative commits by day, for trunk thickness and the counter
  const cum: number[] = []
  let acc = 0
  for (let t = 0; t <= end; t++) { acc += days[addDays(`${y}-01-01`, t)] || 0; cum[t] = acc }
  const commitsBy = (t: number) => cum[Math.max(0, Math.min(end, Math.floor(t)))] ?? 0

  const H = 1
  // the sapling: an older repo starts the year as a bigger sapling; one born this year starts as a seed
  const created = data.repo?.createdAt
  const ageDays = created && !born ? Math.max(0, dayOfYear(startDate) + (y - +created.slice(0, 4)) * 365 - dayOfYear(created)) : 0
  const sap = born ? 0.02 : data.repo ? Math.min(0.16, 0.04 + 0.03 * Math.log2(1 + ageDays / 60)) : 0.12
  const years = Math.floor(ageDays / 365), months = Math.floor((ageDays % 365) / 30.4)
  const age = years ? `${years}-year${months ? `, ${months}-month` : ''}` : `${Math.max(1, months)}-month`
  const sapling = {
    size: sap, date: startDate,
    line: !data.repo ? `@${data.owner} starts ${y} with years of code already planted.`
      : born ? `${data.repo.name} doesn't exist yet. It's planted on ${fmtDate(created!)}.`
      : `${data.repo.name} was planted on ${fmtDate(created!)}, ${created!.slice(0, 4)}. On ${fmtDate(startDate)} it's a ${age}-old sapling.`,
  }
  // trunk height: half by time, half by commits, so busy stretches stretch out and quiet ones stay short
  const trunkAt = (t: number) => {
    const tf = Math.max(0, Math.min(1, (t - start) / span))
    const lo = commitsBy(Math.floor(t)), hi = commitsBy(Math.floor(t) + 1), f = t - Math.floor(t)
    const before = commitsBy(start - 1)
    const cf = Math.max(0, Math.min(1, (lo + (hi - lo) * f - before) / Math.max(1, total - before)))
    return H * (sap + (1 - sap) * (0.2 * tf + 0.8 * cf))
  }
  const trunkWidth = (t: number) => 0.016 + 0.046 * Math.sqrt(commitsBy(t) / total)
  const sway = (h: number) => 0.025 * Math.sin(h * 5.3) + 0.012 * Math.sin(h * 13.1)

  // weeks (Sunday-based, like GitHub), with the commit messages we can quote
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
  const maxC = Math.max(1, ...weeks.map((w) => w.commits))

  const segs: Seg[] = [], leaves: Leaf[] = []
  const tips: { x: number; y: number; t: number }[][] = weeks.map(() => [])
  let side = rand() < 0.5 ? -1 : 1
  weeks.forEach((w, k) => {
    if (!w.commits) return
    const t0 = Math.max(start, dayOfYear(w.start))
    const h = Math.max(0.01, (trunkAt(t0) + trunkAt(t0 + unit)) / 2 - rand() * 0.03)
    const rel = Math.pow(w.commits / maxC, 0.4)
    const crown = 1 - 0.45 * Math.pow(h / H, 2)
    const len = (0.12 + 0.5 * rel) * crown * (0.85 + rand() * 0.3)
    side = rand() < 0.75 ? -side : side
    const ang = (0.6 + 0.45 * (1 - h) + (rand() - 0.5) * 0.35) * side // radians from vertical
    const x1 = sway(h), y1 = h
    // branches rise off the trunk, then reach outward (a bow, not a droop)
    const x2 = x1 + Math.sin(ang) * len, y2 = y1 + Math.cos(ang) * len * 0.8 + 0.015
    const cx = x1 + Math.sin(ang) * len * 0.3, cy = y1 + Math.cos(ang) * len * 0.62 + 0.01
    const grow = unit === 1 ? 1 : Math.max(4, Math.min(10, w.days * 2))
    const w1 = 0.004 + 0.016 * rel
    segs.push({ x1, y1, cx, cy, x2, y2, w1, w2: w1 * 0.25, t0, t1: t0 + grow })
    const ends = [{ x: x2, y: y2 }]
    // twigs on busy weeks
    const twigs = Math.round(rel * 3)
    for (let j = 0; j < twigs; j++) {
      const f = 0.45 + rand() * 0.4
      const bx = quad(x1, cx, x2, f), by = quad(y1, cy, y2, f)
      const ta = ang * 0.6 + (rand() < 0.5 ? -1 : 1) * (0.35 + rand() * 0.55)
      const tl = len * (0.25 + rand() * 0.25)
      const tx = bx + Math.sin(ta) * tl, ty = by + Math.cos(ta) * tl * 0.8 + 0.02
      segs.push({ x1: bx, y1: by, cx: (bx + tx) / 2, cy: (by + ty) / 2 + 0.01, x2: tx, y2: ty, w1: w1 * 0.45, w2: w1 * 0.15, t0: t0 + grow, t1: t0 + grow * 1.6 })
      ends.push({ x: tx, y: ty })
    }
    tips[k] = ends.map((e) => ({ ...e, t: t0 + grow * 1.6 }))
    // leaves: more commits, more leaves; each appears on a day of that week weighted by its commits
    const n = Math.max(2, Math.min(70, Math.round(2 + 3.2 * Math.sqrt(w.commits))))
    const dayList: string[] = []
    for (let i = 0; i < unit; i++) { const d = addDays(w.start, i); const v = d <= last ? days[d] || 0 : 0; for (let r = 0; r < Math.ceil(Math.sqrt(v)); r++) dayList.push(d) }
    for (let i = 0; i < n; i++) {
      const e = ends[i % ends.length]
      const along = rand()
      const bx = i % 3 === 0 ? quad(x1, cx, x2, 0.4 + along * 0.6) : e.x, by = i % 3 === 0 ? quad(y1, cy, y2, 0.4 + along * 0.6) : e.y
      const rr = 0.025 + 0.06 * rel
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * rr
      const day = dayList[Math.floor(rand() * dayList.length)] ?? w.start
      leaves.push({
        x: bx + Math.cos(a) * d, y: by + Math.sin(a) * d * 0.8, r: 0.011 + rand() * 0.009 + rel * 0.005, a: rand() * Math.PI,
        t: Math.max(t0 + grow * (i % 3 === 0 ? 0.8 : 1.6), dayOfYear(day) + 0.3), hue: 95 + rand() * 40, light: 32 + rand() * 18, week: k,
      })
    }
  })

  const weekOf = (d: string) => weeks.findIndex((w) => w.start === unitStart(d))
  /** A branch tip in or before that week, for something to sit on. */
  const perch = (d: string) => {
    let k = weekOf(d)
    while (k > 0 && !tips[k]?.length) k--
    if (!tips[k]?.length) { k = tips.findIndex((x) => x.length); if (k < 0) k = 0 }
    const list = tips[k] ?? []
    if (!list.length) return { x: sway(trunkAt(dayOfYear(d))), y: trunkAt(dayOfYear(d)), t: dayOfYear(d) }
    return list[Math.floor(rand() * list.length)]
  }

  // flowers: real release dates (repo releases, or the tagged versions of Robert's projects)
  const rel = data.repo ? data.repo.releases.map((r) => ({ date: r.date, label: r.tag }))
    : data.shifts.flatMap((s) => s.tags.map((t) => ({ date: t.date, label: `${s.name} ${t.name}` })))
  const flowers: Flower[] = rel.filter((r) => r.date >= startDate && r.date <= last).map((r) => {
    const p = perch(r.date), a = rand() * Math.PI * 2, d = rand() * 0.035
    return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, t: Math.max(dayOfYear(r.date), p.t), label: r.label, date: r.date }
  })

  // birds: each person (or project) arrives on their first commit of the year
  const birds: Bird[] = data.shifts.filter((s) => s.first && s.first <= last).map((s, i) => {
    const p = perch(s.first!)
    return { x: p.x, y: p.y + 0.012, t: Math.max(dayOfYear(s.first!), p.t), name: s.name, date: s.first!, color: BIRD_COLORS[i % BIRD_COLORS.length], flip: p.x < 0 }
  })

  // the golden fruit: the busiest day
  const big = data.totals.biggestDay
  const fp = data.totals.biggestDayCount ? perch(big) : null
  const fruit = fp ? { x: fp.x, y: fp.y - 0.03, t: Math.max(dayOfYear(big), fp.t) + 0.5, date: big, n: data.totals.biggestDayCount } : null

  const { gaps } = runsAndGaps(days, last)
  const winter = gaps.filter((g) => g.len >= 7 && g.start > firstActive).map((g) => ({ t0: dayOfYear(g.start), t1: dayOfYear(g.end) + 1, len: g.len }))

  let minX = -0.1, maxX = 0.1, maxY = trunkAt(end)
  for (const s of segs) { minX = Math.min(minX, s.x2); maxX = Math.max(maxX, s.x2); maxY = Math.max(maxY, s.y2) }
  for (const l of leaves) { minX = Math.min(minX, l.x - l.r); maxX = Math.max(maxX, l.x + l.r); maxY = Math.max(maxY, l.y + l.r) }

  return { segs, leaves, flowers, birds, fruit, weeks, gaps: winter, start, end, height: H, bounds: { minX, maxX, maxY }, trunkAt, trunkWidth, commitsBy, name: treeName(data), sapling }
}

export const quad = (a: number, c: number, b: number, f: number) => (1 - f) * (1 - f) * a + 2 * (1 - f) * f * c + f * f * b
function weekStart(d: string) { const day = new Date(d + 'T00:00:00Z').getUTCDay(); return addDays(d, -day) }

/** A name for the finished tree, and the real numbers behind each word. */
export function treeName(data: YearData) {
  const t = data.totals
  const h = t.peakHour
  const r = data.repo
  const releases = r ? r.releases.length : t.releases
  const { gaps } = runsAndGaps(data.days, data.sim.lastDay)
  const longGap = gaps.filter((g) => g.end < data.sim.lastDay).reduce((a, g) => Math.max(a, g.len), 0)
  const bigShare = t.biggestDayCount / Math.max(1, t.commits)
  const adj = h >= 21 || h < 5 ? ['Moonlit', `busiest hour ${fmtHour(h)}`] : h < 10 ? ['Dawn', `busiest hour ${fmtHour(h)}`] : h >= 17 ? ['Sunset', `busiest hour ${fmtHour(h)}`] : ['Sunlit', `busiest hour ${fmtHour(h)}`]
  const noun: [string, string] = releases >= 10 ? ['Cherry', `${fmtNum(releases)} releases in bloom`]
    : bigShare >= 0.2 ? ['Thunder Oak', `${Math.round(bigShare * 100)}% of the year on ${fmtDate(t.biggestDay)}`]
    : longGap >= 30 ? ['Willow', `a ${longGap}-day rest`]
    : t.longestStreak >= 14 ? ['Evergreen', `${t.longestStreak} days in a row`]
    : t.activeDays >= 100 ? ['Oak', `${t.activeDays} days of growth`]
    : ['Sapling', `${t.activeDays} days of growth`]
  return { title: `The ${adj[0]} ${noun[0]}`, why: [`${adj[0]}: ${adj[1]}`, `${noun[0]}: ${noun[1]}`] }
}

export const monthOf = (t: number, year: number) => MONTHS[new Date(Date.UTC(year, 0, 1) + t * 86400000).getUTCMonth()]
