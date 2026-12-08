// Turns the real year into what lands on the desk. Everything here is deterministic:
// the same data file always builds the same year. Player skill never feeds back into it.
import type { Bucket, ItemKind, YearData } from './data'
import { MONTHS, fmtDate, fmtNum } from './data'

export interface PlanItem {
  id: number; kind: ItemKind; value: number; at: number; msg: string
  robot: boolean; boss: boolean; theme: string | null
}
export interface Segment {
  type: 'month' | 'crunch'; duration: number; items: PlanItem[]
  human: number; ai: number
  crunch?: { id: string; name: string; yard: number; cursed: boolean; start: string; end: string; n: number; lockAt: number }
}
export interface Round {
  month: number; name: string; total: number; activeDays: number; releases: number
  project: string | null; news: string[]; segments: Segment[]; robot: boolean
}

const KINDS: ItemKind[] = ['feature', 'fix', 'chore', 'plain']
const THEME: Record<string, string> = { repocity: '🏙️', chorepet: '🐾', hauntedtabs: '👻', blockspell: '🧱', hermit: '🦀' }

function rng(seed: number) { // mulberry32
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
/** Split `total` into `parts` whole numbers that add back up to `total` exactly. */
function split(total: number, parts: number): number[] {
  const base = Math.floor(total / parts), extra = total - base * parts
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0))
}
/** Share `count` slots between kinds by weight (largest remainder), every non-empty kind gets at least one. */
function allot(count: number, weights: Record<ItemKind, number>): Record<ItemKind, number> {
  const live = KINDS.filter((k) => weights[k] > 0)
  const out: Record<ItemKind, number> = { fix: 0, feature: 0, chore: 0, plain: 0 }
  if (!live.length) return out
  count = Math.max(count, live.length)
  const sum = live.reduce((a, k) => a + weights[k], 0)
  let left = count - live.length
  const raw = live.map((k) => ({ k, r: (weights[k] / sum) * left }))
  for (const x of raw) { out[x.k] = 1 + Math.floor(x.r); left -= Math.floor(x.r) }
  raw.sort((a, b) => (b.r % 1) - (a.r % 1))
  for (let i = 0; i < left; i++) out[raw[i % raw.length].k]++
  return out
}

const DAY_START = 6 // a round's day runs 6 AM to 6 AM
/** Arrival time (0..1 of the round) for quantile u, following the real hour-of-day curve, softened so mornings are not empty. */
function arrival(u: number, hours: number[]) {
  const total = hours.reduce((a, b) => a + b, 0) || 1
  let acc = 0
  for (let i = 0; i < 24; i++) {
    const h = (DAY_START + i) % 24
    const w = 0.6 * (hours[h] / total) + 0.4 / 24
    if (acc + w >= u) return (i + (u - acc) / w) / 24
    acc += w
  }
  return 1
}

let nextId = 1
function buildItems(b: Bucket, duration: number, rand: () => number, theme: string | null, boss: number): PlanItem[] {
  const human = b.n - b.ai
  const items: PlanItem[] = []
  const kinds = { ...b.kinds }
  if (boss > 0) { // the biggest day of the year is one item; take its commits out of the month's pools, largest first
    let take = Math.min(boss, human)
    for (const k of [...KINDS].sort((x, y) => kinds[y] - kinds[x])) { const t = Math.min(take, Math.max(0, kinds[k] - 1)); kinds[k] -= t; take -= t }
    items.push({ id: nextId++, kind: 'fix', value: boss - take, at: 0, msg: '', robot: false, boss: true, theme })
  }
  const pool = KINDS.reduce((a, k) => a + kinds[k], 0)
  if (pool > 0) {
    const count = Math.min(pool, Math.round(2 + 19 * Math.sqrt(pool / 1200)))
    const slots = allot(count, { fix: Math.sqrt(kinds.fix), feature: Math.sqrt(kinds.feature), chore: Math.sqrt(kinds.chore), plain: Math.sqrt(kinds.plain) * 0.8 })
    for (const k of KINDS) {
      const n = Math.min(slots[k], kinds[k])
      if (!n) continue
      const values = split(kinds[k], n)
      const msgs = b.msgs[k] ?? []
      const off = Math.floor(rand() * Math.max(1, msgs.length))
      values.forEach((value, i) => items.push({ id: nextId++, kind: k, value, at: 0, msg: msgs.length ? msgs[(i + off) % msgs.length] : '', robot: false, boss: false, theme }))
    }
  }
  if (b.ai > 0) {
    const n = Math.min(b.ai, Math.max(1, Math.round(1 + 7 * Math.sqrt(b.ai / 300))))
    split(b.ai, n).forEach((value) => items.push({ id: nextId++, kind: KINDS[Math.floor(rand() * 3)], value, at: 0, msg: '', robot: true, boss: false, theme }))
  }
  // shuffle, then hand out arrival times along the real hourly curve
  for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [items[i], items[j]] = [items[j], items[i]] }
  items.forEach((it, i) => { it.at = it.boss ? duration * 0.45 : arrival((i + 0.2 + rand() * 0.6) / items.length, b.hours) * duration })
  return items.sort((a, b2) => a.at - b2.at)
}

/** Seconds a pile of work plays for: busier piles run longer, but far less than in proportion. */
const durationFor = (human: number, ai: number) => 3.8 + 5.4 * Math.sqrt(Math.min(1, human / 1200)) + (ai > 0 && human < 20 ? 1 : 0)

export function buildYear(data: YearData): Round[] {
  nextId = 1
  const rand = rng(data.year * 7919)
  const featured = new Map(data.shifts.map((s) => [s.repo, s]))
  const rounds: Round[] = []
  const lastMonth = +data.sim.lastDay.slice(5, 7) - 1
  let robot = false
  for (let m = 0; m <= lastMonth; m++) {
    const sm = data.sim.months[m]
    const segments: Segment[] = []
    const mk = `${data.year}-${String(m + 1).padStart(2, '0')}`
    if (sm.n > 0) {
      const dur = durationFor(sm.n - sm.ai, sm.ai)
      const boss = data.sim.bigDay.date.startsWith(mk) ? data.sim.bigDay.human : 0
      segments.push({ type: 'month', duration: dur, items: buildItems(sm, dur, rand, null, boss), human: sm.n - sm.ai, ai: sm.ai })
    }
    for (const c of data.sim.crunches.filter((x) => x.month === m)) {
      const dur = Math.max(4, durationFor(c.n - c.ai, c.ai) * 0.85)
      segments.push({
        type: 'crunch', duration: dur, items: buildItems(c, dur, rand, THEME[c.id] ?? null, 0), human: c.n - c.ai, ai: c.ai,
        crunch: { id: c.id, name: c.name, yard: c.yard, cursed: c.cursed, start: c.start, end: c.end, n: c.n, lockAt: c.cursed ? dur * 0.55 : dur + 2.5 },
      })
    }
    const news: string[] = []
    for (const s of data.shifts) if (s.first?.startsWith(mk) && !s.yard) news.push(`${s.name} begins on ${fmtDate(s.first)}`)
    if (data.sim.firstAi?.startsWith(mk)) { robot = true; news.push(`A robot pulls up the second chair: first AI-signed commit, ${fmtDate(data.sim.firstAi)}`) }
    if (data.sim.bigDay.date.startsWith(mk)) news.push(`${fmtDate(data.sim.bigDay.date)} is the biggest day of the year: ${fmtNum(data.sim.bigDay.n)} commits`)
    if (data.totals.longestStreakEnd.startsWith(mk)) news.push(`A ${data.totals.longestStreak}-day streak ends ${fmtDate(data.totals.longestStreakEnd)}`)
    for (const c of data.sim.crunches.filter((x) => x.month === m)) news.push(`Crunch week: ${c.name}, Hackyard Yard #${c.yard}`)
    if (m === lastMonth) news.push(`So far. The year is still being written (data to ${fmtDate(data.sim.lastDay)})`)
    const top = sm.top && featured.get(sm.top.repo)
    rounds.push({ month: m, name: MONTHS[m], total: sm.total, activeDays: sm.activeDays, releases: sm.releases, project: top ? top.name : null, news, segments, robot })
  }
  return rounds
}

/** Day of year (0-based) for a date string. */
export const dayOfYear = (iso: string) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(iso.slice(0, 4) + '-01-01T00:00:00Z')) / 86400000)
export const monthStartDay = (year: number, m: number) => Math.round((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 86400000)
