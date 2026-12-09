// Survive the year: the game layer on top of the story. Three meters, Energy, Coffee and Morale.
// The real year pushes on them (busy stretches drain, quiet stretches restore, releases lift
// morale), and the player's choice in each scene spends or refills them. Hit zero on any meter
// and you burn out on that date. The meters are the only invented thing: they never change a fact.
import type { YearData } from './data'
import { addDays } from './sim'
import type { Scene, Trait } from './story'

export type Meter = 'energy' | 'coffee' | 'morale'
export type Meters = Record<Meter, number>
export const METERS: { id: Meter; icon: string; name: string }[] = [
  { id: 'energy', icon: '⚡', name: 'Energy' },
  { id: 'coffee', icon: '☕', name: 'Coffee' },
  { id: 'morale', icon: '🙂', name: 'Morale' },
]
export const START: Meters = { energy: 75, coffee: 75, morale: 65 }

/** What each kind of answer costs, before the scene's pressure scales it. No answer is free. */
const BASE: Record<Trait, Meters> = {
  chaos: { energy: -13, coffee: -5, morale: 11 },  // push through: feels great, burns you down
  craft: { energy: -6, coffee: -11, morale: 7 },   // do it properly: slow, eats the coffee
  zen: { energy: 10, coffee: 6, morale: -19 },     // step back: rested, but the backlog nags
  bot: { energy: 8, coffee: -2, morale: -10 },      // hand it off: easier, less yours
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
export const apply = (m: Meters, d: Partial<Meters>): Meters => ({
  energy: clamp(m.energy + (d.energy ?? 0)), coffee: clamp(m.coffee + (d.coffee ?? 0)), morale: clamp(m.morale + (d.morale ?? 0)),
})
export const out = (m: Meters): Meter | null => METERS.find((x) => m[x.id] <= 0)?.id ?? null

export interface Rules { pressure: (s: Scene) => number; choiceFx: (s: Scene, t: Trait) => Meters; between: (from: string, to: string) => Between }
export interface Between { fx: Meters; commits: number; days: number; rest: number; releases: number | null }

export function makeRules(data: YearData): Rules {
  const days = data.days
  const dates = Object.keys(days).sort()
  const first = dates[0] ?? `${data.year}-01-01`, last = data.sim.lastDay
  const weight = (n: number) => Math.sqrt(n)
  let totalW = 0, totalRest = 0
  for (let d = first; d <= last; d = addDays(d, 1)) { const n = days[d] || 0; if (n) totalW += weight(n); else totalRest++ }
  const totalActive = dates.length || 1
  const rel = data.repo?.releases.map((r) => r.date) ?? null
  const totalRel = rel ? rel.length : data.totals.releases

  // pressure: how busy the two weeks up to a scene were, against the busiest two weeks of the year
  const window = (end: string) => { let s = 0; for (let i = 0; i < 14; i++) s += days[addDays(end, -i)] || 0; return s }
  let peak = 1
  for (const d of dates) peak = Math.max(peak, window(d))
  const pressure = (s: Scene) => Math.min(1, window(s.date) / peak + (s.crunch ? 0.25 : 0))

  return {
    pressure,
    choiceFx: (s, t) => {
      const k = 0.7 + pressure(s) * 0.6
      const b = BASE[t]
      // costs grow with pressure; refills shrink a little when the year is busy
      const f = (v: number) => Math.round(v < 0 ? v * k : v * (1.3 - pressure(s) * 0.5))
      return { energy: f(b.energy), coffee: f(b.coffee), morale: f(b.morale) }
    },
    between: (from, to) => {
      let w = 0, commits = 0, active = 0, rest = 0, releases = 0
      for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) {
        const n = days[d] || 0
        if (n) { w += weight(n); commits += n; active++ } else if (d >= first) rest++
      }
      if (rel) releases = rel.filter((r) => r > from && r <= to).length
      const shipShare = totalRel ? (rel ? releases / totalRel : 0) : commits / Math.max(1, data.totals.commits)
      return {
        commits, days: active, rest, releases: rel ? releases : null,
        fx: {
          energy: Math.round(-75 * (w / Math.max(1, totalW)) + 35 * (rest / Math.max(1, totalRest))),
          coffee: Math.round(-45 * (active / totalActive)),
          morale: Math.round(30 * shipShare - 25 * (active / totalActive) + 12 * (rest / Math.max(1, totalRest))),
        },
      }
    },
  }
}
