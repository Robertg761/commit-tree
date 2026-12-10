// Room: nothing that lives in the tree is drawn on top of anything else that lives there. The
// model gives each its own place, but limbs lengthen, the close view moves things onto the bark,
// and a bird lands where it lands: so each frame, where two of them would overlap on screen, the
// one that matters less steps out of the picture (it fades, or a bird flies off) until there is
// room again. What matters more: whatever the story is showing right now (pin); the golden fruit;
// then the big ones (birds, owl, squirrel, nest, hive, swing), the newest first; then ladybirds
// and butterflies; then the keepsakes of quiet stretches; then blossoms. No imports, so anything
// may import this.

/** Something on screen this frame: one or two circles (px), how much it matters, and when it arrived. */
export interface Spot {
  key: object
  x: number; y: number; r: number
  /** a second circle, for what is long (the swing's ropes, a bird's or a squirrel's tail) */
  x2?: number; y2?: number; r2?: number
  rank: number; t: number
  /** blossoms: they give way to anything else, but not to each other */
  soft?: boolean
  /** birds: they can fly off and come back elsewhere, so where one would clash with something that
   *  can't, the bird gives way; and between two birds, the one already perched keeps its place */
  fly?: boolean
  /** a bird on its way off: not in the picture any more, but nothing new grows in where it is yet */
  away?: boolean
  /** not where it can be up close this frame (nothing to sit on): it steps out, as at the screen's edge */
  out?: boolean
}

/**
 * The close view's limits: the screen, less a margin at its sides and the band at its foot where
 * the timeline sits (nothing is drawn half under it); and how many may be in the picture at once,
 * so that each frame has one or two things to look at: `big` of the fruit, birds, owl, squirrel,
 * nest, hive and swing, `small` of the ladybirds and butterflies.
 */
export interface Frame { W: number; H: number; side: number; foot: number; big: number; small: number }
/** A box on screen (CSS px). */
export interface Box { x0: number; y0: number; x1: number; y1: number }

/** The blurred leaves nearest the eye at the screen's sides, as last drawn (paint.ts drawNear): circles on screen.
 * What perches in the tree is not put under them, where it would be a ghost of itself. */
export const nearFans: { x: number; y: number; r: number }[] = []
/** The birds in the picture as of the last frame settled (CSS px, their middle and radius): the nearest leaves thin where one is under them. */
export const perched: { x: number; y: number; r: number }[] = []
/** Is the year racing by up close (life.ts, as of the last frame)? Then nothing new comes into the picture until it settles. */
let racing = false, racedAt = -Infinity
export function setRacing(on: boolean) { racing = on; if (on) racedAt = last }
/** Put out of the picture by the story's subject (stepped out of its way): such a one comes back only once the
 *  story has moved on and the scroll has come to rest, not half way through the glide to the next stop, see-through. */
const ousted = new Set<object>()
let pinAt = -Infinity, pinsMoved = false

const alpha = new WeakMap<object, number>()
/** when each last changed its mind (in or out), so that nothing flickers: it stays a while either way */
const since = new WeakMap<object, number>()
const wasIn = new WeakMap<object, boolean>()
const out = new Set<object>()
const placed = new Map<object, { x: number; y: number; r: number }>()
let last = NaN
/** After a far jump (Home, End, the month bar), for a moment each one decides at once, in or out: a swing that was in
 *  the picture where the jump came from doesn't hang on across the new place's words for a second and a half. */
let freshUntil = -Infinity
/** The next frame is a new place, not the next step of the last: everything is decided afresh, and at once. */
export function jumpNext() { last = NaN }
let pins = new Set<object>()
let keep: Box | null = null
const pinA = new WeakMap<object, number>()

/**
 * What the story is showing right now (the golden fruit, a bird, a blossom, a critter): these
 * always have room, whatever the limits, and anything in their way steps out. Call with [] between
 * highlights. Takes effect from the next frame drawn.
 */
export function pin(keys: object[]) { if (keys.length !== pins.size || keys.some((k) => !pins.has(k))) pinsMoved = true; pins = new Set(keys); pinIx.clear(); keys.forEach((k, i) => pinIx.set(k, i)) }
/** Where each pinned one is in the list (the story lists the moment it is leaving before the one a glide is going to). */
const pinIx = new Map<object, number>()
const ixOf = (key: object) => pinIx.get(key) ?? 0
/** Is this one pinned now? */
export const pinned = (key: object) => pins.has(key)
/** 0..1, easing in over half a second once pinned and out again after: for a subject that grows while it is shown. */
export const pinNow = (key: object) => pinA.get(key) ?? 0
/** A box on screen to keep clear in the close view (the words of a highlight), or null. */
export function keepOut(box: Box | null) { keep = box }
/** Is this circle clear of the box keepOut set (if any)? */
export const clearOfKeep = (x: number, y: number, r: number) => !keep || !inBox(x, y, r, keep)
/** Is this circle clear of what the story is showing (as placed in the last frame settled)? */
export const clearOfPins = (x: number, y: number, r: number) => { for (const k of pins) { const p = placed.get(k); if (p && (p.x - x) ** 2 + (p.y - y) ** 2 < (p.r + r) ** 2) return false } return true }
/** Is the story showing something (or gliding to it)? */
export const pinning = () => pins.size > 0
/** Is there a box of words to keep clear just now? */
export const keeping = () => !!keep
const aloft = new Set<object>()
/** Is this one at rest where it is (not a bird still in the air on its way in or off)? For a ring round it. */
export const atRest = (key: object) => !aloft.has(key)
/** (life.ts, each frame: which birds are in the air) */
export function setAloft(key: object, on: boolean) { if (on) aloft.add(key); else aloft.delete(key) }
/** Where this one was drawn in the last frame settled (CSS px, its middle and radius), if it was. */
export const where = (key: object) => placed.get(key)

const clash = (a: Spot, b: Spot, k: number) => {
  const near = (x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) => (x0 - x1) ** 2 + (y0 - y1) ** 2 < ((r0 + r1) * k) ** 2
  if (near(a.x, a.y, a.r, b.x, b.y, b.r)) return true
  if (a.r2 && near(a.x2!, a.y2!, a.r2, b.x, b.y, b.r)) return true
  if (b.r2 && near(a.x, a.y, a.r, b.x2!, b.y2!, b.r2)) return true
  return !!(a.r2 && b.r2 && near(a.x2!, a.y2!, a.r2, b.x2!, b.y2!, b.r2))
}
/**
 * Would this one (a bird looking for wood to land on) have room among these, by the same test and
 * with the same air between as settle below, with a little to spare? So it never lands somewhere
 * it would at once be asked to leave.
 */
export const roomAmong = (s: Spot, spots: Spot[]) =>
  !spots.some((o) => !o.soft && o.key !== s.key && clash(o, s, 1.1 * (o.rank >= 2.5 && s.rank >= 2.5 ? 1.4 : 1.2)))
const inBox = (x: number, y: number, r: number, b: Box) => x + r > b.x0 && x - r < b.x1 && y + r > b.y0 && y - r < b.y1

/** How long one stays in, or out, before it may change again (s). */
const DWELL = 1.5
/** How long a bird that has just come keeps its place against what can't fly (s). */
const LANDED = 4

/**
 * Decide, for this frame, which of these may be seen. `time` in seconds moves the fades on (one
 * steps out or back in over about a third of a second); `still` (the share card) decides at once.
 */
export function settle(spots: Spot[], time: number, still: boolean, frame?: Frame, keepIn = false) {
  const jump = still || !(time >= last)
  if (!still && Number.isNaN(last)) freshUntil = time + 2
  const dt = jump ? Infinity : Math.min(0.25, time - last)
  last = time
  if (pinsMoved) { pinAt = time; pinsMoved = false }
  out.clear(); placed.clear(); perched.length = 0
  const rankOf = (s: Spot) => (pins.has(s.key) ? 99 + 0.001 * ixOf(s.key) : s.rank)
  const settled = (s: Spot) => ((alpha.get(s.key) ?? 0) > 0.5 ? 1 : 0)
  // (a bird gives way to what can't fly off and is already there; one that has just landed, or is
  // landing, has its place for a few seconds against what arrives after it: a nest or a hive turning
  // up doesn't send it off the moment it lands, and it doesn't send them off either)
  const cls = (s: Spot) => !s.fly ? (wasIn.get(s.key) ? 0 : 2) : settled(s) && wasIn.get(s.key) && time - (since.get(s.key) ?? -Infinity) < LANDED ? 1 : 3
  // (the birds on their way off only hold their places, below)
  const gone: Spot[] = []
  for (let i = spots.length - 1; i >= 0; i--) if (spots[i].away) { gone.push(spots[i]); spots.splice(i, 1) }
  spots.sort((a, b) => rankOf(b) - rankOf(a) || cls(a) - cls(b) || (a.fly && b.fly ? settled(b) - settled(a) : 0) || b.t - a.t)
  const kept: Spot[] = []
  let big = 0, small = 0, keeps = 0
  // (up close each stretch of the year has its bird: the owl, the squirrel and the rest leave a
  // place for one, rather than crowd it out of the picture)
  let birdsLeft = spots.reduce((n, s) => n + (s.fly ? 1 : 0), 0)
  for (const s of spots) {
    if (s.fly) birdsLeft--
    const a0 = alpha.get(s.key), pinnedNow = pins.has(s.key)
    const p0 = pinA.get(s.key) ?? 0
    pinA.set(s.key, dt === Infinity ? (pinnedNow ? 1 : 0) : Math.max(0, Math.min(1, p0 + (pinnedNow ? 2 : -2) * dt)))
    // (a little give either way, so two that are just touching don't flicker in and out)
    const k = a0 !== undefined && a0 < 0.5 ? 1.08 : 0.92
    // (up close, not just apart but with air between them: creatures shoulder to shoulder on one fork
    // read as a pile even when nothing overlaps)
    const gap = (o: Spot) => (!frame || o.soft || s.soft ? 1 : o.rank >= 2.5 && s.rank >= 2.5 ? 1.4 : 1.2)
    // (`keepIn`, pulling back for the ending: what is there stays, and the rest of the year's company
    // comes in as there is room; a perched bird that met the golden fruit as the crown drew together
    // flew a lap round the finished tree and came back)
    const stay = keepIn && !!wasIn.get(s.key) && (alpha.get(s.key) ?? 0) > 0.5
    let hide = !pinnedNow && !(stay && s.fly) && kept.some((o) => !(o.soft && s.soft) && clash(o, s, k * gap(o))), edge = false
    // (two moments at once, early in a glide: the one being left steps out of the way of the one the glide is
    // going to (a bird and a creature): a junco landed on the squirrel's head, and the robin of the stop before
    // only left once the owl's words were up, across the trunk under the owl)
    const yields = pinnedNow && pins.size > 1 && kept.some((o) => o.fly !== s.fly && pins.has(o.key) && ixOf(o.key) > ixOf(s.key) && clash(o, s, k * gap(o)))
    if (yields) hide = true
    if (!hide && frame && !pinnedNow) {
      // half off the screen, or sunk under the timeline: out, until the camera brings it back
      // (the whole of it, tail and all: the golden fruit too, unless the story is showing it)
      // (with give the same way as above: one that is in stays until it is a fifth of itself over the
      // line, one that is out comes back only once it is clear by a tenth; the other way round, one
      // swaying on the line went out and came back every second and a half)
      const m = k < 1 ? 0.8 : 1.1, off = (x: number, y: number, r: number) => x - r * m < frame.side || x + r * m > frame.W - frame.side || y + r * m > frame.H - frame.foot
      hide = edge = !!s.out || off(s.x, s.y, s.r) || (!!s.r2 && off(s.x2!, s.y2!, s.r2))
      // and clear of the words the story is showing
      if (!hide && keep) hide = inBox(s.x, s.y, s.r * m, keep) || (!!s.r2 && inBox(s.x2!, s.y2!, s.r2 * m, keep))
      // (the golden fruit is never one too many; the rest take their turn, the most important and newest first)
      // (and of the keepsakes of quiet stretches, one: three toadstools in a row is a pattern, not a find)
      // (a place is kept for the stretch's bird from what arrives, not taken from what is there)
      if (!hide && s.rank >= 2.5) hide = !stay && s.rank < 4 && big >= frame.big - (!s.fly && birdsLeft > 0 && !wasIn.get(s.key) ? 1 : 0)
      else if (!hide && s.rank >= 2) hide = !stay && small >= frame.small
      else if (!hide && !s.soft) hide = !stay && keeps >= 1
    }
    // nothing changes its mind more often than every second and a half (an owl at the edge of the
    // timeline doesn't blink in and out as the camera breathes); a pin, or a jump, decides at once
    // (but what is in the way of the story's subject goes at once)
    const was = wasIn.get(s.key), forPin = hide && pins.size > 0 && kept.some((o) => pins.has(o.key) && clash(o, s, k))
    // (half off the screen it goes at once, though: a hive cut in two by the edge is worse than a blink)
    if (was !== undefined && !jump && !(time < freshUntil) && !pinnedNow && !forPin && !(edge && was) && hide === was && time - (since.get(s.key) ?? -Infinity) < DWELL) hide = !was
    if (was === undefined || hide === was) { wasIn.set(s.key, !hide); since.set(s.key, time) }
    if (!hide) { if (s.rank >= 2.5) big++; else if (s.rank >= 2) small++; else if (!s.soft) keeps++ }
    // (one stepping out for the next moment's bird is still where its ring is, as its words fade)
    if (yields) placed.set(s.key, { x: s.x, y: s.y, r: s.r })
    if (hide) out.add(s.key); else { kept.push(s); placed.set(s.key, { x: s.x, y: s.y, r: s.r }); if (s.fly) perched.push({ x: s.x, y: s.y, r: s.r }) }
    let want = hide ? 0 : 1
    // (one coming into the picture waits while a bird is still where it is going: in, or on its way off; an
    // owl or the fruit swelling up over a robin as it leaves is two things in one place)
    // (the story's own subject too: a squirrel growing in behind a robin on its fork, the robin then bolting, is the
    // thing this is here to stop)
    if (want && !s.fly && (a0 ?? 0) < 1 && dt !== Infinity &&
      (gone.some((o) => clash(o, s, 1)) || spots.some((o) => o.fly && o !== s && (alpha.get(o.key) ?? 0) > 0.02 && clash(o, s, 1)))) want = a0 ?? 0
    // (and while the year races by, nothing new fades in (it would be a grey ghost for the few frames it is
    // passed); what goes shrinks away as ever: gone in one frame, a creature blinking out read as a glitch)
    if (racing && !s.fly && !pinnedNow && dt !== Infinity && want && (a0 ?? 0) < 0.02) want = 0
    // (what stepped out of the story's subject's way stays out until the story has moved on and the scroll is at rest)
    if (!s.fly && !pinnedNow && dt !== Infinity) {
      if (hide && forPin) ousted.add(s.key)
      else if (want && ousted.has(s.key)) { if ((a0 ?? 0) < 0.02 && (time - pinAt < 0.8 || time - racedAt < 0.8)) want = 0; else ousted.delete(s.key) }
    }
    // (coming in, a creature is solid within a fifth of a second: half see-through over the leaves it is a ghost)
    // (pulled back, what comes back into the crown (the owl, the hive, the nest) fades in over half a second, not with a pop)
    const up = s.fly ? 3 : frame ? 5 : 2
    alpha.set(s.key, a0 === undefined || dt === Infinity ? want : a0 + Math.max(-dt * 3, Math.min(dt * up, want - a0)))
  }
}
/** How much of this one is seen (0..1), as of the last frame settled. */
export const seen = (key: object) => alpha.get(key) ?? 1
/** Is this one out of the picture for now? (A tap where it was finds nothing.) */
export const stepsOut = (key: object) => out.has(key)
