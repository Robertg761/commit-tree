// What the weather is doing, and why. Two things decide it, and they never mix:
//  - the date sets the season (the same months the HUD names: winter Dec-Feb, spring Mar-May,
//    summer Jun-Aug, autumn Sep-Nov);
//  - a quiet stretch (a week or more with no commits) turns on that season's weather: snow in
//    winter, rain in spring, a dry spell in summer, fog in autumn.
// So a clear sky always means commits are landing, and nothing ever falls out of season.
import type { TreeModel, Gap } from './model'

export type WeatherKind = 'snow' | 'rain' | 'dry' | 'fog'
export type Season = 'winter' | 'spring' | 'summer' | 'autumn'

export interface Weather {
  /** 1 inside a quiet stretch, easing in and out over two days. */
  quiet: number
  /** That quiet, shared between the weathers of the season it falls in (they add up to `quiet`). */
  snow: number; rain: number; dry: number; fog: number
  /** The strongest one and how strong it is: what the tree itself wears. */
  kind: WeatherKind; amt: number
  /** How wintry the date is, quiet or not: frost on the ground and the limbs. */
  cold: number
  /** A rainbow, for a few days after a rainy spell ends. */
  bow: number
}
export const CLEAR: Weather = { quiet: 0, snow: 0, rain: 0, dry: 0, fog: 0, kind: 'snow', amt: 0, cold: 0, bow: 0 }

// the first day of spring, summer, autumn and (December's) winter, as days of the year (January 1 is day 0)
const MAR = 59, JUN = 151, SEP = 243, DEC = 334
const smooth = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)
/** 0 before a boundary, 1 after it, crossing over about ten days. */
const past = (t: number, day: number) => smooth((t - day + 5) / 10)
// (the label switches on the first of the month; the look crosses over from five days before to five after)

/** The season on day-of-year t (what the HUD says). */
export const seasonOf = (t: number): Season => t < MAR ? 'winter' : t < JUN ? 'spring' : t < SEP ? 'summer' : t < DEC ? 'autumn' : 'winter'
export const SEASONS: Season[] = ['winter', 'spring', 'summer', 'autumn']

/** How much of each season day t is: one of them is 1 except near a boundary, where two share it. */
export function seasonMix(t: number) {
  const a = past(t, MAR), b = past(t, JUN), c = past(t, SEP), d = past(t, DEC)
  return { winter: 1 - a + d, spring: a - b, summer: b - c, autumn: c - d }
}

const KIND: Record<Season, WeatherKind> = { winter: 'snow', spring: 'rain', summer: 'dry', autumn: 'fog' }
/** The weather a quiet day brings. */
export const kindOf = (t: number): WeatherKind => KIND[seasonOf(t)]

/** How a quiet stretch reads in words. */
export const WEATHER: Record<WeatherKind, { icon: string; name: string; phrase: string }> = {
  snow: { icon: '❄', name: 'Snowed in', phrase: 'snowed in' },
  rain: { icon: '🌧', name: 'Rainy spell', phrase: 'a rainy spell' },
  dry: { icon: '☀', name: 'Dry spell', phrase: 'a dry spell' },
  fog: { icon: '🌫', name: 'Fogged in', phrase: 'fogged in' },
}

/** How quiet it is on day t: 1 inside a long quiet stretch, easing in and out over two days.
 *  A stretch that is still going when the data ends does not ease out: nothing has ended it. */
export function quietAt(gaps: Gap[], t: number, end = Infinity) {
  let q = 0
  for (const gp of gaps) { const v = Math.min(1, (t - gp.t0) / 2) * (gp.t1 > end ? 1 : Math.min(1, (gp.t1 - t) / 2)); if (v > q) q = v }
  return q
}
/** The quiet stretch day t is in, if any. */
export const gapAt = (gaps: Gap[], t: number) => gaps.find((gp) => t >= gp.t0 && t < gp.t1) ?? null

const BOW_DAYS = 7
export function weatherAt(m: TreeModel, t: number): Weather {
  const mix = seasonMix(t)
  const quiet = quietAt(m.gaps, t, m.end)
  const w: Weather = { quiet, snow: quiet * mix.winter, rain: quiet * mix.spring, dry: quiet * mix.summer, fog: quiet * mix.autumn, kind: 'snow', amt: 0, cold: mix.winter, bow: 0 }
  for (const k of ['snow', 'rain', 'dry', 'fog'] as const) if (w[k] > w.amt) { w.kind = k; w.amt = w[k] }
  // the sun comes back after rain
  for (const gp of m.gaps) {
    const d = t - gp.t1
    if (d > -1.5 && d < BOW_DAYS) { const b = seasonMix(gp.t1).spring * smooth((d + 1.5) / 2) * smooth((BOW_DAYS - d) / 3); if (b > w.bow) w.bow = b }
  }
  return w
}

/** Weather in a few even steps, for things that are repainted or re-tinted when it changes. */
export const stepped = (amt: number) => Math.round(amt * 4) / 4

/**
 * The weather on day t, eased on the clock as well (call with the frame's time in seconds): flung
 * through a rainy week, the screen doesn't go dark and wet and clear again in a tenth of a second.
 * Each part moves no faster than from none to all in about half a second.
 */
let easeM: TreeModel | null = null, easeT = NaN, eased: Weather = { ...CLEAR }
const PARTS = ['quiet', 'snow', 'rain', 'dry', 'fog', 'cold', 'bow'] as const
export function weatherNow(m: TreeModel, t: number, time: number): Weather {
  const w = weatherAt(m, t)
  if (easeM !== m || !(time >= easeT) || time - easeT > 0.5) { easeM = m; easeT = time; eased = w; return w }
  const k = (time - easeT) / 0.45
  if (k <= 0) return eased
  easeT = time
  const e: Weather = { ...w, amt: 0 }
  for (const f of PARTS) e[f] = eased[f] + Math.max(-k, Math.min(k, w[f] - eased[f]))
  for (const f of ['snow', 'rain', 'dry', 'fog'] as const) if (e[f] > e.amt) { e.kind = f; e.amt = e[f] }
  eased = e
  return e
}
