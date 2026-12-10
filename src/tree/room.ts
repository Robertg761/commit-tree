// Room: nothing that lives in the tree is drawn on top of anything else that lives there. The
// model gives each its own place, but limbs lengthen, the close view moves things onto the bark,
// and a bird lands where it lands: so each frame, where two of them would overlap on screen, the
// one that matters less steps out of the picture (it fades, or a bird flies off) until there is
// room again. What matters more: the golden fruit; then the big ones (birds, owl, squirrel,
// nest, hive, swing), the newest first; then ladybirds and butterflies; then the keepsakes of
// quiet stretches. No imports, so anything may import this.

/** Something on screen this frame: one or two circles (px), how much it matters, and when it arrived. */
export interface Spot {
  key: object
  x: number; y: number; r: number
  /** a second circle, for what is long (the swing's ropes) */
  x2?: number; y2?: number; r2?: number
  rank: number; t: number
  /** blossoms: they give way to anything else, but not to each other */
  soft?: boolean
}

/**
 * The close view's limits: the screen, less a margin at its sides and the band at its foot where
 * the timeline sits (nothing is drawn half under it); and how many may be in the picture at once,
 * so that each frame has one or two things to look at: `big` of the fruit, birds, owl, squirrel,
 * nest, hive and swing, `small` of the ladybirds and butterflies.
 */
export interface Frame { W: number; H: number; side: number; foot: number; big: number; small: number }

const alpha = new WeakMap<object, number>()
const out = new Set<object>()
let last = NaN

const clash = (a: Spot, b: Spot, k: number) => {
  const near = (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) => (x0 - x1) ** 2 + (y0 - y1) ** 2 < ((r0 + r1) * k) ** 2
  if (near(a.x, a.y, a.r, b.x, b.y, b.r)) return true
  if (a.r2 && near(a.x2!, a.y2!, a.r2, b.x, b.y, b.r)) return true
  if (b.r2 && near(a.x, a.y, a.r, b.x2!, b.y2!, b.r2)) return true
  return !!(a.r2 && b.r2 && near(a.x2!, a.y2!, a.r2, b.x2!, b.y2!, b.r2))
}

/**
 * Decide, for this frame, which of these may be seen. `time` in seconds moves the fades on (one
 * steps out or back in over about a third of a second); `still` (the share card) decides at once.
 */
export function settle(spots: Spot[], time: number, still: boolean, frame?: Frame) {
  const dt = still || !(time >= last) ? Infinity : Math.min(0.25, time - last)
  last = time
  out.clear()
  spots.sort((a, b) => b.rank - a.rank || b.t - a.t)
  const kept: Spot[] = []
  let big = 0, small = 0, keeps = 0
  for (const s of spots) {
    const a0 = alpha.get(s.key)
    // (a little give either way, so two that are just touching don't flicker in and out)
    const k = a0 !== undefined && a0 < 0.5 ? 1.08 : 0.92
    let hide = kept.some((o) => !(o.soft && s.soft) && clash(o, s, k))
    if (!hide && frame) {
      // half off the screen, or sunk under the timeline: out, until the camera brings it back
      const m = k < 1 ? 0.75 : 0.6, off = (x: number, y: number, r: number) => x - r * m < frame.side || x + r * m > frame.W - frame.side || y + r * m > frame.H - frame.foot
      // (but not the golden fruit: the year's biggest day is the camera's to keep in frame)
      hide = s.rank < 4 && (off(s.x, s.y, s.r) || (!!s.r2 && off(s.x2!, s.y2!, s.r2)))
      // (the golden fruit is never one too many; the rest take their turn, the most important and newest first)
      // (and of the keepsakes of quiet stretches, one: three toadstools in a row is a pattern, not a find)
      if (!hide && s.rank >= 2.5) hide = s.rank < 4 && big >= frame.big
      else if (!hide && s.rank >= 2) hide = small >= frame.small
      else if (!hide && !s.soft) hide = keeps >= 1
      if (!hide) { if (s.rank >= 2.5) big++; else if (s.rank >= 2) small++; else if (!s.soft) keeps++ }
    }
    if (hide) out.add(s.key); else kept.push(s)
    const want = hide ? 0 : 1
    alpha.set(s.key, a0 === undefined || dt === Infinity ? want : a0 + Math.max(-dt * 3, Math.min(dt * 3, want - a0)))
  }
}
/** How much of this one is seen (0..1), as of the last frame settled. */
export const seen = (key: object) => alpha.get(key) ?? 1
/** Is this one out of the picture for now? (A tap where it was finds nothing.) */
export const stepsOut = (key: object) => out.has(key)
