// Things arrive on a day of the year, and on the clock too. Scrolled past fast, a leaf that opens
// over a day and a half of the year, or a critter that settles in over a day, would do it in one
// frame: a pop. So each keeps the moment it was first seen, and is shown no further along than the
// time since then allows. (No imports: anything in the tree may use it.)

const seen = new Map<unknown, { t0: number; at: number; done: boolean }>()
let calls = 0

/**
 * How far along (0..1) to show something `p` into its arrival by the calendar (0..1 while it arrives,
 * more once it has: pass it unclamped), given it takes at least `dur` seconds of wall clock from when
 * it was first seen. Something first seen `fresh` or more into its arrival came long ago (it was
 * scrolled to, not past) and is shown as it is. Once arrived it stays arrived for as long as it is
 * asked about every frame; out of view for a moment (or scrolled back before it), it arrives again
 * when it comes back. `time` is the wall clock in seconds; `still` (the card) shows the calendar as it is.
 */
export function arrive(id: unknown, p: number, time: number, dur: number, still = false, fresh = 3): number {
  if (still) return Math.max(0, Math.min(1, p))
  if (++calls % 2048 === 0) for (const [k, e] of seen) if (time - e.at > 2 || time < e.at) seen.delete(k)
  let e = seen.get(id)
  if (p <= 0) { if (e) seen.delete(id); return 0 }
  if (!e || time - e.at > 0.3 || time < e.t0) {
    if (p >= fresh) { if (e) seen.delete(id); return 1 }
    e = { t0: time, at: time, done: false }
    seen.set(id, e)
  }
  e.at = time
  if (e.done) return 1
  const q = Math.min(p, (time - e.t0) / dur)
  if (q >= 1) { e.done = true; return 1 }
  return Math.max(0, q)
}

/** Is it still arriving on the clock (so it must be asked about even once the calendar says done)? */
export const arriving = (id: unknown) => { const e = seen.get(id); return !!e && !e.done }

/** Forget everything (a new tree). */
export function forgetArrivals() { seen.clear() }
