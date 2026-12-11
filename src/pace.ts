// How the scroll plays the year. The year moves at an even pace (a little faster through long
// quiet stretches, where there is only weather to watch), and slows to a near stop at each
// highlight, for about a screen of scrolling, so it can be read. Highlights close together in the
// year still get their own stop, with room between them, so two never share the screen.
import type { Highlight } from './highlights'
import type { TreeModel } from './tree/model'


/** The opening holds the sapling for this many screens of scroll. */
export const OPEN = 0.45
/** A highlight's stop, in screens of scroll; it fades in and out over EDGE at each end. */
export const DWELL = 1.05, EDGE = 0.22
/** The least scroll between two highlights (the year moves on, and the date pill shows); between two a few days apart, less. */
export const GAP = 0.5, CLOSE = 0.24
/** The most scroll between two highlights, however long the stretch of year between them: it goes by faster. */
const MOST = 1.5
/** After the year's last day, a little room to rest on the finale. */
const TAIL = 0.4

export interface Pace {
  /** The whole scroll, in screens (the track is this plus one screen tall). */
  length: number
  /** Each highlight's stop: where it starts, in screens. */
  at: number[]
  /** The day for a scroll position (screens). */
  tOf: (p: number) => number
  /** The first scroll position (screens) that reaches day t. */
  posOf: (t: number) => number
}

/** Between two knots the year sets off and comes to rest over the first and last fifth of the way, rather than starting
 *  and stopping in one frame (the tree's growth no longer jolts on at the edge of a stop). */
const RAMP = 0.2, VMAX = 1 / (1 - RAMP)
const ramp = (f: number) => f <= 0 ? 0 : f >= 1 ? 1 : f < RAMP ? (VMAX * f * f) / (2 * RAMP) : f > 1 - RAMP ? 1 - (VMAX * (1 - f) * (1 - f)) / (2 * RAMP) : VMAX * (f - RAMP / 2)
const unramp = (e: number) => e <= 0 ? 0 : e >= 1 ? 1 : e < (VMAX * RAMP) / 2 ? Math.sqrt((2 * RAMP * e) / VMAX) : e > 1 - (VMAX * RAMP) / 2 ? 1 - Math.sqrt((2 * RAMP * (1 - e)) / VMAX) : e / VMAX + RAMP / 2
const smooth = (a: number, b: number, x: number) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u) }
/** How much of a highlight shows at scroll position p, given where its stop starts. */
export const shown = (p: number, at: number) => smooth(at, at + EDGE, p) * (1 - smooth(at + DWELL - EDGE, at + DWELL, p))

export function pace(m: TreeModel, hs: Highlight[]): Pace {
  const start = m.start, end = m.end, n = Math.max(1, Math.ceil(end - start) + 1)
  // the weight of each day: a quiet stretch (or the quiet tail of the year) goes by faster, a long
  // one faster still, and so do the days before the first commit
  const quietDay = (t: number) => { const g = m.gaps.find((gp) => t >= gp.t0 && t < gp.t1); return g ? (g.len > 20 ? 0.2 : 0.4) : 1 }
  const before = m.commitsBy(start - 1)
  let t0 = start
  while (t0 < end && m.commitsBy(t0) <= before) t0++
  const cw = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) cw[i + 1] = cw[i] + (start + i < t0 ? 0.15 : quietDay(start + i))
  const W = (t: number) => { const q = Math.max(0, Math.min(n, t - start)), i = Math.min(n - 1, Math.floor(q)); return cw[i] + (cw[i + 1] - cw[i]) * (q - i) }
  const total = Math.max(1e-6, W(end))
  // a short year still gets a few screens of growing; a long one about seven
  const year = Math.max(4.5, Math.min(7, 3.2 + (end - start) / 80))
  const travel = (a: number, b: number) => (year * (W(b) - W(a))) / total
  const knots: [number, number][] = [[0, start], [OPEN, start]]
  const at: number[] = []
  let p = OPEN, t = start
  hs.forEach((h, i) => {
    const next = hs[i + 1]?.t ?? end
    const a = Math.max(t, h.t - 0.35)
    const b = Math.max(a + 0.15, Math.min(h.t + 1, next - 0.6, end - 0.8))
    // (two a few days apart follow each other closely: the next fact, not the same tree twice with a pill between)
    p += i ? (a - t < 3 ? CLOSE : Math.max(GAP, Math.min(MOST, travel(t, a)))) : Math.max(GAP * 0.8, Math.min(MOST + 0.5, travel(t, a)))
    knots.push([p, a]); at.push(p)
    p += DWELL; knots.push([p, b]); t = b
  })
  p += Math.max(GAP + 0.25, Math.min(1, travel(t, end))); knots.push([p, end])
  p += TAIL; knots.push([p, end])
  // between knots the year moves by weight (quiet days pass faster), not by days
  const wk = knots.map(([, tt]) => W(tt))
  const tAtW = (w: number) => {
    let lo = 0, hi = n
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cw[mid] <= w) lo = mid; else hi = mid }
    const span = cw[lo + 1] - cw[lo]
    return start + lo + (span > 0 ? Math.min(1, (w - cw[lo]) / span) : 0)
  }
  const tOf = (q: number) => {
    if (q <= 0) return start
    for (let i = 1; i < knots.length; i++) if (q <= knots[i][0]) {
      const [p0] = knots[i - 1], [p1] = knots[i]
      const f = p1 > p0 ? ramp((q - p0) / (p1 - p0)) : 1
      return Math.min(end, tAtW(wk[i - 1] + (wk[i] - wk[i - 1]) * f))
    }
    return end
  }
  const posOf = (tt: number) => {
    const w = W(tt)
    for (let i = 1; i < knots.length; i++) if (wk[i] >= w && wk[i] > wk[i - 1]) {
      const f = unramp((w - wk[i - 1]) / (wk[i] - wk[i - 1]))
      return knots[i - 1][0] + (knots[i][0] - knots[i - 1][0]) * Math.max(0, f)
    }
    return p
  }
  return { length: p, at, tOf, posOf }
}
