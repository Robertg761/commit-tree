// What lives on the tree besides its critters: the blossoms of releases, the birds of arrivals and
// the golden fruit of the busiest day. All painted (painters.ts) and sized from one number, `cr`:
// the radius of a leaf clump on screen, in CSS pixels. A blossom is a sixth of that, in sprays of
// two or three on short stems; a bird is about as long as the clump's radius; and they are lit by
// the same sun as the wood. Blossoms, fruit and perched birds are stamped from one atlas (so one
// dusk tint covers them all); a bird in flight is painted live, since its wings beat.
import type { TreeModel } from './model'
import * as SP from './sprites'
import { BIRD_BOX, BLOOMS, SET_BOX, SPRAY_BOX, coatOf, paintBird, paintFruit, paintSet, paintSpray, rng, soft } from './painters'
import { seatOn } from './seat'
import { arrive } from './clock'
import { clearOfKeep, clearOfPins, keeping, pinning, nearFans, pinNow, pinned, roomAmong, seen, setAloft, setRacing, type Spot } from './room'

/** The sizes things are painted at for detail 1: right for a clump radius of 120 px. */
const R0 = 20, S0 = 104, F0 = 29
const SW = Math.ceil((SPRAY_BOX.l + SPRAY_BOX.r) * R0), SH = Math.ceil((SPRAY_BOX.u + SPRAY_BOX.d) * R0)
const BW = Math.ceil((BIRD_BOX.l + BIRD_BOX.r) * S0), BH = Math.ceil((BIRD_BOX.u + BIRD_BOX.d) * S0)
const FW = 96, FH = 92, FX = 4 * SW, SHADOW = { x: FX, y: FH + 4, w: 96, h: 32 }
// (the set blossoms: a column to the right of the fruit, a row to each season like the sprays)
const SETX = FX + FW + 4, SETW = Math.ceil((SET_BOX.l + SET_BOX.r) * R0), SETH = Math.ceil((SET_BOX.u + SET_BOX.d) * R0)
const ATLAS_W = Math.max(SETX + SETW, 3 * BW), BIRDS_Y = 4 * SH + 2

/** How sharp the atlas needs to be for this clump size on this canvas: 1, 2 or 3 pixels per unit. */
export function detailFor(g: CanvasRenderingContext2D, cr: number) {
  const need = (cr * Math.abs(g.getTransform().a)) / 120
  return need <= 1.2 ? 1 : need <= 2.3 ? 2 : 3
}

interface Atlas { c: HTMLCanvasElement; key: string; birds: Map<string, number>; /** where the birds' rows start, and the shade blot */ by: number; sh: { x: number; y: number; w: number; h: number } }
const ids = new WeakMap<TreeModel, number>()
const atlases = new Map<string, Atlas>()
let nextId = 1
/**
 * The pictures for one tree at one level of detail. The main atlas has the sprays, the fruit and
 * every bird as it faces with the sun on the right. With the sun on the left (`left`), a bird is
 * the picture facing the other way, mirrored (the same bird, shaded on its other side): those
 * are a second, small atlas of their own, painted only if the year gets there.
 */
function atlasOf(m: TreeModel, K: number, left = false): Atlas {
  let id = ids.get(m)
  if (!id) ids.set(m, (id = nextId++))
  const key = `life${left ? 'L' : ''}|${id}|${K}`
  let a = atlases.get(key)
  if (a) return a
  // (a new tree, or a new level of detail: the old pictures can go)
  if (atlases.size > 4) atlases.clear()
  const birds = new Map<string, number>()
  for (const b of m.birds) { const k = `${b.color}|${(b.flip ? -1 : 1) * (left ? -1 : 1)}`; if (!birds.has(k)) birds.set(k, birds.size) }
  const by = left ? SHADOW.h + 4 : BIRDS_Y, sh = left ? { ...SHADOW, x: 0, y: 0 } : SHADOW
  const c = document.createElement('canvas')
  c.width = (left ? 3 * BW : ATLAS_W) * K; c.height = (by + Math.ceil(birds.size / 3) * BH) * K
  const g = c.getContext('2d')!
  g.scale(K, K)
  if (!left) {
    BLOOMS.forEach((row, s) => row.forEach((B, v) => { g.save(); g.translate(v * SW + SPRAY_BOX.l * R0, s * SH + SPRAY_BOX.u * R0); paintSpray(g, R0, v, B, rng(s * 31 + v * 7 + 3)); g.restore() }))
    g.save(); g.translate(FX + 40, 4); paintFruit(g, F0); g.restore()
    for (let sn = 0; sn < 4; sn++) { g.save(); g.translate(SETX + SET_BOX.l * R0, sn * SH + SET_BOX.u * R0); paintSet(g, R0, sn, rng(sn * 17 + 9)); g.restore() }
  }
  soft(g, sh.x + sh.w / 2, sh.y + sh.h / 2, sh.w / 2, sh.h / 2, [22, 12, 40], 0.75)
  for (const [k, i] of birds) {
    const [color, face] = k.split('|')
    g.save(); g.translate((i % 3) * BW + (+face > 0 ? BIRD_BOX.l : BIRD_BOX.r) * S0, by + Math.floor(i / 3) * BH + BIRD_BOX.u * S0)
    paintBird(g, S0, coatOf(color), +face, rng(i * 13 + 5)); g.restore()
  }
  atlases.set(key, (a = { c, key, birds, by, sh }))
  return a
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const orders = new WeakMap<object, Int32Array>()
/** The indices of things with a day `t`, oldest first. */
function byDay(list: { t: number }[]) {
  let o = orders.get(list)
  if (!o || o.length !== list.length) orders.set(list, (o = Int32Array.from(list.map((_x, i) => i).sort((a, b) => list[a].t - list[b].t || a - b))))
  return o
}
/** How long a blossom takes to open, in days. */
const openSpan = (m: TreeModel) => Math.max(0.2, Math.min(2, (m.end - m.start) / 30))

// Up close only the newest few releases are in bloom. As another opens, the one that has been out
// longest sets: its petals go and small hips are left where it was (still there to tap). So the
// bloom moves up the tree with the year, and a year of three hundred releases is not confetti.
let setOf = new Float32Array(0), goneOf = new Float32Array(0), fewNow = 0, bareNow = 0, nowT = 0
/** Pulled back, where every release would be a blossom: at most about this many are painted, spread through the year. */
const FAR_BLOOMS = 16
/** They are kept in runs of this many releases in a row (which grew side by side): drifts of blossom, not a sprinkling. */
const DRIFT = 3
/** A cherry is named for its releases: it keeps more of them, in bigger drifts, so that pulled back it is a tree in bloom. */
const CHERRY_BLOOMS = 32, CHERRY_DRIFT = 4
/** How many set blossoms stay on the tree, for each one still in bloom. */
const HIPS_PER = 0.6
/** After a frame is drawn: is blossom n long over, its hips gone too? (So a tap where it was finds nothing.) */
export const bloomGone = (n: number) => n < goneOf.length && goneOf[n] > 0.5
/**
 * Work out, for day t, which blossoms have set (call before drawFlowers). `keep`: how many stay in
 * bloom (0: all of them, as when pulled back); `k`: 0..1, how far that rule is on.
 */
export function setBlooms(m: TreeModel, t: number, keep: number, k = 1, time = NaN, still = true, bare = 0) {
  const F = m.flowers
  nowT = still || !Number.isFinite(time) ? 0 : time
  bareNow = bare
  // (the rule lets go over wall-clock time, not with the zoom: the camera's pull-back is quickest in its middle,
  // and the set blossoms of the year opened again there in a couple of frames, a pop of white across the crown)
  const kk = keep > 0 ? Math.max(0, Math.min(1, k)) : 0, kdt = still || !(time > keepAt) || time - keepAt > 0.5 ? Infinity : time - keepAt
  keepK = kdt === Infinity ? kk : keepK + Math.max(-kdt * 2.2, Math.min(kdt * 2.2, kk - keepK))
  keepAt = time
  k = keepK
  fewNow = k
  if (setOf.length < F.length) { setOf = new Float32Array(F.length); goneOf = new Float32Array(F.length); setNow = new Float32Array(F.length); goneNow = new Float32Array(F.length); bloomsOf = null }
  if (k <= 0) { setOf.fill(0); goneOf.fill(0); return }
  if (keep <= 0) { for (let i = 0; i < F.length; i++) { setOf[i] = smooth(setNow[i]) * k; goneOf[i] = smooth(goneNow[i]) * k } return }
  // A blossom sets, and its hips drop, in its own time (two thirds of a second), not with the
  // scroll: so it never rests half way, its petals see-through over the leaves.
  const dt = still || bloomsOf !== m || !(time >= bloomAt) || !(Math.abs(t - bloomT) < 6) ? Infinity : Math.min(0.25, time - bloomAt)
  bloomsOf = m; bloomAt = time; bloomT = t
  const span = openSpan(m), ord = byDay(F)
  let total = 0
  for (const f of F) total += Math.max(0, Math.min(1, (t - f.t) / span))
  let before = 0
  const ease = (now: number, want: number) => dt === Infinity ? want : now + Math.max(-dt * 1.5, Math.min(dt * 1.5, want - now))
  for (const i of ord) {
    before += Math.max(0, Math.min(1, (t - F[i].t) / span))
    const newer = total - before
    // (with a little give either way, so one on the line doesn't go back and forth)
    // (the blossom the story is showing stays in bloom)
    if (pinned(F[i])) { setNow[i] = 0; goneNow[i] = 0; setOf[i] = 0; goneOf[i] = 0; continue }
    const x = newer - (keep - 1) - 0.5, wantSet = x > (setNow[i] > 0.5 ? -0.15 : 0.15) ? 1 : 0
    setNow[i] = ease(setNow[i], wantSet)
    setOf[i] = smooth(setNow[i]) * k
    // (and the hips don't stay for ever: a few times as many as the blooms, the oldest dropping as more set)
    const y = newer - keep * (1 + HIPS_PER) - 1, wantGone = y > (goneNow[i] > 0.5 ? -0.15 : 0.15) ? 1 : 0
    goneNow[i] = ease(goneNow[i], wantGone)
    goneOf[i] = smooth(goneNow[i]) * k
  }
}
let setNow = new Float32Array(0), goneNow = new Float32Array(0), bloomsOf: TreeModel | null = null, bloomAt = NaN, bloomT = NaN, keepK = 1, keepAt = NaN

/**
 * Up close, where each blossom in bloom is on screen, for room.ts: the least of what lives in the
 * tree, so where a bird or a critter is, the blossom is what gives way. (They never push each other out.)
 */
export function flowerSpots(m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, spots: Spot[]) {
  if (cr <= 28 || !m.flowers.length) return
  const r = cr / 6
  for (let n = 0; n < m.flowers.length; n++) {
    const fl = m.flowers[n]
    if (t < fl.t || (n < goneOf.length && goneOf[n] > 0.99)) continue
    // (in bloom, the spray of flowers; set, the smaller hips)
    const set = n < setOf.length ? setOf[n] : 0, px = X(fl.x, fl.y), py = Y(fl.y)
    spots.push({ key: fl, x: px, y: py - r * (1.3 - 0.5 * set), r: r * (2.3 - 1.1 * set), rank: 1.5, t: fl.t, soft: true })
  }
}

/**
 * Releases in bloom, each in the colours of the season it shipped in. `pick` draws only some of
 * them (by their index), so a blossom can be painted at the depth of the twig it grows on.
 */
let fadeAll = 1
/** How much of the blossoms drawn next is seen (draw.ts: those coming in as the camera pulls back). */
export function flowerFade(a: number) { fadeAll = a }
export function drawFlowers(g: CanvasRenderingContext2D, m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, still: boolean, tint: SP.Tint, W: number, H: number, pick?: (k: number) => boolean) {
  if (!m.flowers.length) return
  // (far off, in the finale and on the card, a blossom is kept big enough to be seen)
  const r = Math.max(4.2, cr / 6), K = detailFor(g, cr)
  const a = atlasOf(m, K), A = SP.tinted(a.c, a.key, tint), glow = SP.glow()
  const span = openSpan(m), pad = r * 4
  // (pulled back, a crown under three hundred sprays is a crown you can't see: a few dozen stand for them all)
  const cherry = m.style.kind === 'cherry', drift = cherry ? CHERRY_DRIFT : DRIFT
  // (and once the leaves are falling, as few as up close: a December crown in full bloom is not the tree the climb just left)
  const most = Math.max(drift, Math.round((cherry ? CHERRY_BLOOMS : FAR_BLOOMS) * (1 - 0.78 * bareNow)))
  const every = Math.max(1, Math.ceil(Math.ceil(m.flowers.length / drift) / (most / drift)))
  for (let n = 0; n < m.flowers.length; n++) {
    const fl = m.flowers[n]
    if (t < fl.t || (pick && !pick(n))) continue
    const shown = Math.floor(n / drift) % every === 0 ? 1 : fewNow
    if (shown < 0.01) continue
    // it opens: swelling a little past its size, then settling (over half a second at least: scrolled
    // past fast, a blossom still opens, it doesn't appear)
    const age = t - fl.t, pop = arrive(fl, age / span, nowT, 0.5, still)
    const px = X(fl.x, fl.y), py = Y(fl.y)
    if (px < -pad || px > W + pad || py < -pad || py > H + pad) continue
    const grow = pop < 1 ? Math.sin(pop * Math.PI * 0.6) / Math.sin(Math.PI * 0.6) : 1
    // (pulling back, the few that stand for the year's blossoms open again; the rest stay as they
    // were while they fade: reopening on their way out, they would flash white across the crown)
    const sub = shown >= 1
    const set = n < setOf.length ? (sub ? setOf[n] : smooth(setNow[n])) : 0, left = n < goneOf.length ? 1 - (sub ? goneOf[n] : smooth(goneNow[n])) : 1
    if (left < 0.01) continue
    // (and it gives way where something that lives in the tree is: room.ts)
    // (giving way, it closes up and only goes at the last: half see-through over the leaves it is a grey ghost)
    // (pulling back, those that gave way up close, or were off the picture, come in over the crossfade: switched
    // on at once half way through it, a score of blossoms popped up across the crown in one frame)
    const sw = smooth((fewNow - 0.3) / 0.4), sv = 1 + (seen(fl) - 1) * sw, al = shown * Math.min(1, sv * 6) * fadeAll, gk = 0.15 + 0.85 * smooth(sv)
    if (al < 0.01) continue
    // (and once the leaves are falling the hips go with them: on a bare twig, or where the twig of
    // leaves they hung by has dropped, they would hang in the air)
    const hipK = 1 - smooth((bareNow - 0.12) / 0.3)
    if (set > 0.01 && hipK > 0.04) {
      // what is left of it: the hips swell a little as the petals go, and when they go they shrink
      // away whole (see-through, over the leaves, they would read as grey smudges)
      const k = grow * gk * hipK * (r / R0) * (0.7 + 0.3 * set) * (0.25 + 0.75 * left)
      g.globalAlpha = Math.min(1, set * 2.5) * Math.min(1, left * 4) * al
      g.drawImage(A, SETX * K, (fl.s % 4) * SH * K, SETW * K, SETH * K, px - SET_BOX.l * R0 * k, py - SET_BOX.u * R0 * k, SETW * k, SETH * k)
      g.globalAlpha = 1
    }
    if (set > 0.99) continue
    const k = grow * gk * (r / R0) * (1 - 0.85 * set)
    if (k * R0 < 0.5) continue
    // as it opens, a little warm light at its heart (not a disc around it)
    if (age < 1.2 && !still && set < 0.5) { const gr = r * 2.2; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.32 * (1 - age / 1.2) * al; g.drawImage(glow, px - gr, py - r * 1.2 - gr, gr * 2, gr * 2); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1 }
    // (setting, it closes up and goes solid nearly to the last: fading, it would be a grey ghost of itself)
    if (set > 0.01 || al < 1) g.globalAlpha = Math.min(1, (1 - set) * 8) * al
    g.drawImage(A, (fl.v % 4) * SW * K, (fl.s % 4) * SH * K, SW * K, SH * K, px - SPRAY_BOX.l * R0 * k, py - SPRAY_BOX.u * R0 * k, SW * k, SH * k)
    g.globalAlpha = 1
  }
}

/** How far under the wood its stalk is tied to the model has the fruit's middle (tree units: model.ts). */
const HANG = 0.028
/**
 * Where the fruit hangs on screen: tied by its stalk to the wood above it (to the underside of
 * it, where that wood is painted), its middle a stalk's length below. Its size and the picture's scale too.
 */
function fruitHang(m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number) {
  const f = m.fruit!
  // (and while the story is showing it, it is bigger: the year's biggest day, held up to the light)
  const r = Math.max(7, cr * 0.25) * Math.min(1, (t - f.t) / 2 + 0.2) * (1 + 0.7 * smooth(pinNow(f))), k = r / F0
  let ax = f.bx, ay = f.by + HANG
  if (f.limb >= 0) { const L = m.limbs[f.limb], q = m.lam(f.limb, t); ax = L.ax + (ax - L.ax) * q; ay = L.ay + (ay - L.ay) * q }
  let px = X(ax, ay), py = Y(ay)
  const seat = seatOn(px, py, r * 1.2, true)
  if (seat) { px = seat.x; py = seat.y }
  return { px, py: py + F0 * 1.5 * k, r, k }
}

/** Where the fruit is on screen this frame, for room.ts. */
export function fruitSpot(m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, spots: Spot[]) {
  const f = m.fruit
  if (!f || t < f.t) return
  const h = fruitHang(m, t, X, Y, cr)
  // (as big as it will be once it has swelled: a bird where it is going leaves before it is there, not as it swells over it)
  const R = Math.max(7, cr * 0.25) * (1 + 0.7 * smooth(pinNow(f)))
  // (up close it is the busiest day's, not the rest of the year's: a few weeks on, it is left to the finished tree)
  const done = cr > 28 && t > f.t + Math.max(16, Math.min(36, (m.end - m.start) * 0.1)) && !pinned(f)
  spots.push({ key: f, x: h.px, y: h.py - 1.5 * h.r + 1.1 * R, r: R * 1.5, rank: 4, t: f.t, out: done })
}

/**
 * The golden fruit of the busiest day, hanging on its stalk, glowing. Drawn once in its place
 * and, with `through`, once more after the leaves nearest the eye: its light comes through them,
 * so the year's biggest day is never just a dark shape behind a leaf. (After it is drawn, the
 * fruit's x and y are where it hangs on screen, in tree space: for a tap, or a halo.)
 */
export function drawFruit(g: CanvasRenderingContext2D, m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, time: number, still: boolean, tint: SP.Tint, through = false) {
  const f = m.fruit
  if (!f || t < f.t) return
  const { px, py, r, k } = fruitHang(m, t, X, Y, cr)
  // (half off the screen's edge, it waits out of the picture until the camera brings it in: room.ts)
  const al = seen(f)
  if (!through) {
    // (tree space, for whoever asks where it is)
    const S = Y(0) - Y(1), y = (Y(0) - py) / S
    f.y = y; f.x = (px - X(0, y)) / S
  }
  if (al < 0.01) return
  const K = detailFor(g, cr), a = atlasOf(m, K), A = SP.tinted(a.c, a.key, tint)
  const pulse = still ? 1 : 1 + 0.1 * Math.sin(time * 2.4), gr = r * 3.2 * pulse
  // (its light is for its day and the days after: by a fortnight on it is a golden apple among the
  // leaves, not the brightest thing in every picture until the year ends; unless the story is showing it)
  const lit = Math.max(1 - 0.75 * smooth((t - f.t - 4) / 10), smooth(pinNow(f)))
  if (through) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.34 * al * lit; g.drawImage(SP.glow(), px - gr * 1.25, py - gr * 1.25, gr * 2.5, gr * 2.5); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.6 * al * lit }
  else { g.globalAlpha = 0.8 * al * lit; g.drawImage(SP.glow(), px - gr, py - gr, gr * 2, gr * 2); g.globalAlpha = al }
  // (its middle is where it hangs: the stalk rises from there to the wood)
  g.drawImage(A, FX * K, 0, FW * K, FH * K, px - 40 * k, py - (4 + F0 * 1.55) * k, FW * k, FH * k)
  g.globalAlpha = 1
  // a soft glint of light moving over its skin
  if (!still && through) {
    const gx = px + r * 0.35 * Math.cos(time * 0.9), gy = py - r * 0.4 - r * 0.12 * Math.sin(time * 0.7), gl = r * (0.5 + 0.12 * Math.sin(time * 3))
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5 * al * lit
    g.drawImage(SP.glow(), gx - gl, gy - gl, gl * 2, gl * 2)
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
  }
}

// Up close only the newest few birds stay: as another flies in, the one that has been here longest
// flies on. (Pulled back, at the end of the year, they are all in the tree again, coming back one
// at a time.) Whether a bird is here follows the scroll; its flight in or out doesn't: it takes
// its second or so whenever it happens, so a bird is never left hanging in the air because the
// scroll stopped.
let gone = new Float32Array(0)
/** How far each bird has landed (1: on its perch, 0: away), and whether it is on its way out. */
let landed = new Float32Array(0), leaving = new Uint8Array(0)
let flownAt = NaN, flownT = NaN
/** Was the last frame drawn up close? (A jump in from the pulled-back crown has no perch to take off from.) */
let wasClose: boolean | null = null
/** When the words of the story's moment came up (NaN while there are none). */
let readFrom = NaN
/** When each bird last came to rest on its perch (seconds; -1: it isn't on it). */
let sitSince = new Float32Array(0)
/** How fast the year is going by (days a second, eased): up close, no bird sets off while it races. */
let dayRate = 0
/** Up close, a bird that has landed stays at least this long (unless its wood leaves the picture):
 * at a reading pace a new project's bird is due every couple of seconds, and birds commuting in and
 * out that often is restless, not alive. The birds due meanwhile are passed over for the newest. */
const MIN_SIT = 3.2
/** Up close, scrolling faster than this (days a second), birds stay where they are and none sets off. */
const RACING = 12
/** Is bird n sitting out its time on its perch (up close)? */
const sitting = (n: number) => n < sitSince.length && sitSince[n] >= 0 && landed[n] >= 0.999 && flownAt - sitSince[n] < MIN_SIT
/** Flights to paint over the leaves nearest the eye (drawBirdsInAir), from the last drawBirds. */
const inAir: ((g: CanvasRenderingContext2D) => void)[] = []
/** A bird's size, for the clump radius: a robin is smaller than the squirrel, not half as big again. */
const BIRD_K = 0.72
/** Seconds a bird takes to fly in or out. */
const FLIGHT = 1.3
/** The bird the story is on its way to sets off this many days before its own, and flies in faster: so it has
 *  landed as the scroll comes to rest on it, not a second after, with its ring round empty wood meanwhile. */
const EARLY = 16, FLIGHT_PIN = 0.65
const dueOf = (b: { t: number }) => (pinned(b) ? b.t - EARLY : b.t)
/** Per bird in the air: which way it comes in or goes off (0 the usual, 1 the other), chosen as it sets off and kept
 *  to the end of the flight, so that it never flies through the story's words. */
const pathOf = new Map<object, number>()
/** After a frame is drawn: is bird n away? (So a tap on its empty perch finds nothing.) */
export const birdGone = (n: number) => (n < gone.length && gone[n] > 0.5) || (n < landed.length && landed[n] < 0.5)

/**
 * Which birds are here on day t (call before birdSpots and drawBirds). `keep`: how many stay at a
 * time (0: all), `k`: 0..1, how far that rule is on.
 */
let birdsOf: TreeModel | null = null
/** Up close, how many birds may be in the picture at once (in the air included). */
let slots = Infinity
/** Pulled back, at most this many birds are in the tree. */
const FAR_BIRDS = 4
export function birdsHere(m: TreeModel, t: number, keep = 0, k = 1) {
  const B = m.birds
  if (birdsOf !== m || gone.length < B.length) { birdsOf = m; gone = new Float32Array(B.length); landed = new Float32Array(B.length).fill(-1); leaving = new Uint8Array(B.length); sitSince = new Float32Array(B.length).fill(-1) }
  let total = 0
  for (const b of B) total += Math.max(0, Math.min(1, (t - b.t) / 3))
  let before = 0
  const away: number[] = []
  // (pulled back, a crown holds a few birds, the newest: a flock in a small far tree is confetti)
  const most = keep <= 0 || k <= 0 ? FAR_BIRDS : keep
  slots = keep > 0 && k >= 0.9 ? keep : Infinity
  for (const i of byDay(B)) {
    before += Math.max(0, Math.min(1, (t - B[i].t) / 3))
    gone[i] = smooth(total - before - (most - 1))
    if (gone[i] > 0.5) away.push(i)
  }
  // (as the rule lets go, the ones that left most recently come back first, up to that few)
  if (k > 0 && k < 1 && keep > 0) {
    const back = Math.min(away.length, FAR_BIRDS - keep)
    away.reverse().forEach((i, r) => { if (r < back && k <= 0.9 - (0.8 * r) / Math.max(1, back - 1)) gone[i] = 0 })
  }
  // (and the bird the story is showing is always here)
  for (let i = 0; i < B.length; i++) if (pinned(B[i])) gone[i] = 0
}

/**
 * Up close, where each bird perches (tree space): where the model put it, until the camera has
 * climbed past that or it is too near an edge; then it flies up to solid wood in view, near the
 * middle of the picture on its own side, among the newest growth. So the climb keeps its bird.
 */
const roost = new Map<object, { x: number; y: number }>()
/** Where the bird is (tree space): its roost up close, easing back to the model's place as the camera pulls back. */
function perchAt(b: { x: number; y: number }, cr: number) {
  const r = roost.get(b)
  if (!r) return b
  const w = smooth((cr - 18) / 18)
  return { x: b.x + (r.x - b.x) * w, y: b.y + (r.y - b.y) * w }
}
/** In view, clear of the edges and of the timeline at the foot (`foot` px), with room above for the bird. */
const roomFor = (x: number, y: number, S: number, W: number, H: number, foot: number, loose = false) =>
  loose ? x > S * 0.75 && x < W - S * 0.75 && y > H * 0.06 + S * 0.7 && y < H - foot - S * 0.05 : x > S * 1.1 && x < W - S * 1.1 && y > H * 0.12 + S && y < H - foot - S * 0.35
function findRoost(m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, S: number, cr: number, W: number, H: number, foot: number, dir: number, spots: Spot[], pin = false) {
  const L = m.leaves, goalX = W * (0.5 - 0.14 * dir), goalY = H * 0.36
  let best: { x: number; y: number } | null = null, bd = Infinity, tries = 0
  // (many leaves grow from the same point of the same branch: each place is tried once; and the cheap
  // tests first, since finding the wood under a place means searching all the wood on screen)
  tried.clear()
  for (let i = L.length - 1; i >= 0 && tries < (pin ? 900 : 260); i--) {
    const l = L[i]
    if (l.t > t) continue
    tries++
    const at = l.ab * 4096 + l.ai
    if (tried.has(at)) continue
    tried.add(at)
    const br = m.branches[l.ab]
    if (!br || br.kind === 0) continue
    const lb = br.limb >= 0 ? m.limbs[br.limb] : null, q = lb ? m.lam(br.limb, t) : 1
    const wx = lb ? lb.ax + (br.xs[l.ai] - lb.ax) * q : br.xs[l.ai], wy = lb ? lb.ay + (br.ys[l.ai] - lb.ay) * q : br.ys[l.ai]
    const px = X(wx, wy), py = Y(wy)
    if (!roomFor(px, py, S, W, H, foot, pin)) continue
    if ((px - goalX) ** 2 + (py - goalY) ** 2 > bd * 1.6 + S * S * 4) continue
    if (!clearOfKeep(px, py - S * 0.5, S * 0.6)) continue
    // (the one the story is showing goes where there is wood: what is there makes room for it, room.ts)
    if (!pin && spots.some((o) => !o.soft && (o.x - px) ** 2 + (o.y - py + S * 0.5) ** 2 < ((o.r + S * 0.6) * 1.3) ** 2)) continue
    const seat = birdSeat(px, py, S, cr, pin)
    if (!seat || !roomFor(seat.x, seat.y, S, W, H, foot, pin)) continue
    // (and not onto anyone else's place, by the very test room.ts makes, tail and all; nor under the
    // words the story is showing)
    const bx = seat.x, by = seat.y - S * 0.5
    if (!clearOfKeep(bx, by, S * 0.7)) continue
    if (!pin && !roomAmong({ key: tried, x: seat.x - 0.12 * dir * S, y: by, r: S * 0.6, x2: seat.x - 0.62 * dir * S, y2: seat.y - S * 0.28, r2: S * 0.3, rank: 3, t: 0, fly: true }, spots)) continue
    // (and rather not into a spray of blossom: they would only close up round it)
    let d = (seat.x - goalX) ** 2 + (seat.y - goalY) ** 2
    for (const o of spots) if (o.soft && (o.x - seat.x) ** 2 + (o.y - by) ** 2 < (o.r + S * 0.7) ** 2) d += S * S * 5
    // (and rather not under the blur of the nearest leaves: they thin there, paint.ts, but in the clear is better)
    if (underFan(seat.x, by, S)) d += S * S * 9
    // (it keeps the place on the wood it was found from, not the seat on the bark: asked again from the
    // seat itself, the wood under it can be a twig's foot growing out of the same spot, too steep to stand on,
    // and the bird never came)
    if (d < bd) { bd = d; best = { x: px, y: py } }
  }
  if (!best) return null
  // (back to tree space, as drawFruit does)
  const U = Y(0) - Y(1), y = (Y(0) - best.y) / U
  return { x: (best.x - X(0, y)) / U, y }
}

let wants = new Uint8Array(0)
/** Where the trunk is on screen at height y (tree space). */
function trunkScreenX(m: TreeModel, y: number, X: (x: number, y: number) => number) {
  const T = m.branches[0], ys = T.ys, xs = T.xs
  let x = xs[xs.length - 1]
  for (let i = 1; i < ys.length; i++) if (ys[i] >= y) { const f = (y - ys[i - 1]) / Math.max(1e-6, ys[i] - ys[i - 1]); x = xs[i - 1] + (xs[i] - xs[i - 1]) * Math.max(0, Math.min(1, f)); break }
  return X(x, y)
}
const tried = new Set<number>()
/** The last search for a roost, per bird: it is not searched for again every frame (finding wood is costly). */
const sought = new Map<object, { t: number; n: number; r: { x: number; y: number } | null }>()
let soughtN = 0
/** Up close, birds with no wood near enough to stand on (they are not here today: never on a twig, a blossom or air). */
const perchless = new Set<object>()
/** Birds that perched as the story's subject: they keep its looser hold on their wood until they leave (unpinned, a robin on a steep limb found no seat and hopped across the trunk under the next moment's owl). */
const wasPin = new Set<object>()
/** Where on screen each bird on its way off took off from (`cut`: a jump took its perch away). */
const launch = new Map<object, { x: number; y: number; cut?: boolean; o0?: number; wx?: number; wy?: number }>()
/** Where on screen each bird was last drawn. */
const lastAt = new Map<object, { x: number; y: number }>()
/** Birds whose place on the wood is fixed (tree space, in roost) since they set off for it. */
const held = new Set<object>()
/** Birds on their way off to find other wood: they keep going until they are gone, then come back to it. */
const departing = new Set<object>()
/** Up close, birds hopping across to other wood in view (their old place, tree space, and when they set off):
 * as the camera climbs past a perch, its bird moves up to wood in the picture, not off it and back. */
const hops = new Map<object, { x: number; y: number; t0: number; dur: number }>()
/** Since when (seconds) a held bird has had no wood under it: a moment (the zoom moved a hair) it keeps its place; longer (the
 * months went back and its branch is not grown yet), it goes. */
const bareSince = new Map<object, number>()
/** Where each perched bird last sat (tree space): when the wood under it shifts, it hops across, it doesn't snap. */
const lastSeat = new Map<object, { x: number; y: number }>()
/** Where each bird on its way in last was in the air (screen): turned back, it goes on from there. */
const airAt = new Map<object, { x: number; y: number }>()
/** Does a flight path (screen points along it, from its perch out) pass through the story's words? */
const crosses = (path: (q: number) => number[], S: number) => [0.15, 0.35, 0.55, 0.75].some((q) => { const [x, y] = path(q); return !clearOfKeep(x, y, S * 0.7) })
/** How much of it does (points along it inside the words' box). */
const crossN = (path: (q: number) => number[], S: number) => [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85].reduce((n, q) => { const [x, y] = path(q); return n + (clearOfKeep(x, y, S * 0.7) ? 0 : 1) + (clearOfPins(x, y, S * 0.5) ? 0 : 1) }, 0)
const underFan = (x: number, y: number, S: number) => nearFans.some((f) => (f.x - x) ** 2 + (f.y - y) ** 2 < (f.r + S * 0.4) ** 2)
/** Up close a bird stands only on wood that can hold it: the nearest such, if any is near. */
function birdSeat(tx: number, ty: number, S: number, cr: number, pin = false) {
  // (a bird stands level: on wood no steeper than about a third of a right angle, not pressed against a climbing limb)
  // (the one the story is showing takes what wood there is, a little steeper, rather than not be there)
  return seatOn(tx, ty, S * 0.45, false, 0.6) ?? (cr > 28 ? seatOn(tx, ty, S * 0.9, false, 0.6) : null) ?? (pin && cr > 28 ? seatOn(tx, ty, S * 1.3, false, 0.95) : null)
}
/** Where each bird that is here, or landing, sits on screen, for room.ts: its body, and its tail behind it. */
export function birdSpots(m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, spots: Spot[], W = Infinity, H = Infinity, foot = 0) {
  const S = Math.max(11, cr * BIRD_K), close = cr > 28
  perchless.clear(); soughtN++
  m.birds.forEach((b, n) => {
    // (one on its way off still holds its place until it is well up off it: nothing new grows in where it sat)
    if (leaving[n] && close && landed[n] > 0.45) { const at = launch.get(b) ?? lastAt.get(b); if (at) spots.push({ key: b, x: at.x, y: at.y - S * 0.5, r: S * 0.6, rank: 3, t: b.t, fly: true, away: true }) }
    if (t < dueOf(b) || (gone[n] >= 0.02 && !pinned(b) && !(close && sitting(n))) || leaving[n]) return
    const pin = pinned(b)
    let p = perchAt(b, cr), tx = X(p.x, p.y), ty = Y(p.y)
    let seat = birdSeat(tx, ty, S, cr, pin || (wasPin.has(b) && n < landed.length && landed[n] >= 0.999))
    // (one already perched there is given a little more room before it decides to go: no musical chairs;
    // and one on its way in keeps to the wood it chose, unless the camera has left it right off the screen)
    const here = n < landed.length && landed[n] > 0.002
    const coming = here && landed[n] < 1 && !leaving[n]
    // (one on wood it already holds keeps it even where the bark under it is found a little thinner
    // this frame: a bird doesn't leave because the zoom moved a hair)
    if (seat) bareSince.delete(b)
    else if (here && held.has(b)) {
      if (!bareSince.has(b)) bareSince.set(b, flownAt)
      if (!(flownAt - bareSince.get(b)! > (dayRate > RACING ? 0.06 : 0.35))) seat = { x: tx, y: ty, a: 0, r: 0 }
    }
    // (and the one the story is showing stays while it is whole in the picture)
    const mg = pin && here ? S * 0.95 : 0
    // (one that has just landed sits its time out, and while the year races by every bird keeps its
    // wood: each stays while its seat is in the picture at all; a commute out and back, or a bird
    // hanging in the air while the tree streams past, is worse than one low in the frame)
    // (nor while the story's words are up: a bird hopping across the trunk under the moment's subject is a distraction)
    const stay = here && landed[n] >= 0.999 && !leaving[n] && !pin && (sitting(n) || dayRate > RACING || keeping() || pinning())
    const fits = !!seat && (coming || (pin && here) ? seat.x > mg && seat.x < W - mg && seat.y > mg * 0.5 && seat.y < H - foot * 0.5
      : stay ? seat.x > S * 0.3 && seat.x < W - S * 0.3 && seat.y > S * 0.7 && seat.y < H - foot * 0.4 : roomFor(seat.x, seat.y, S, W, H, foot, here || pin))
    if (close && Number.isFinite(W) && !fits) {
      // its wood is behind the camera now, or too near an edge: it hops across to wood in view, or
      // where there is none, once it has flown off, it comes back to some (up close it is never on a
      // twig, a blossom or air)
      let r: { x: number; y: number } | null = null
      if (here && landed[n] >= 0.999 && !leaving[n] && !hops.has(b) && !departing.has(b) && (dayRate <= RACING || pin)) {
        r = findRoost(m, t, X, Y, S, cr, W, H, foot, b.flip ? -1 : 1, spots, pin)
        if (r) {
          const nx = X(r.x, r.y), ny = Y(r.y), d = Math.hypot(nx - tx, ny - ty)
          if (d < Math.max(W, H) * 0.5) { hops.set(b, { x: p.x, y: p.y, t0: flownAt, dur: 0.6 + 0.8 * Math.min(1, d / (W * 0.5)) }); held.delete(b); lastSeat.delete(b) }
          else r = null
        }
      }
      if (here && !r && !hops.has(b)) departing.add(b)
      if (!here) {
        // (again only when the day has moved on a little, or every few frames)
        const last = sought.get(b)
        if (last && Math.abs(last.t - t) < 0.3 && soughtN - last.n < 12) r = last.r
        else { r = findRoost(m, t, X, Y, S, cr, W, H, foot, b.flip ? -1 : 1, spots, pin); sought.set(b, { t, n: soughtN, r }) }
      }
      if (!r && hops.has(b)) r = roost.get(b) ?? null
      if (!r) { perchless.add(b); return }
      roost.set(b, r)
      p = perchAt(b, cr); tx = X(p.x, p.y); ty = Y(p.y); seat = birdSeat(tx, ty, S, cr, pin)
    }
    const qx = tx, qy = ty
    if (seat) { tx = seat.x; ty = seat.y } else if (close) { perchless.add(b); return }
    // (once it sets off for it, the place on the wood is its own until it leaves: as the camera moves
    // and other wood comes nearer, it doesn't hop across to that)
    // (kept as the place the seat was found from, not the seat on the bark: asked again from there, the
    // wood under it can be the foot of a twig growing out of the same spot, and the bird jumped across)
    if (close && here && seat && !held.has(b)) {
      const U = Y(0) - Y(1), y = (Y(0) - qy) / U
      roost.set(b, { x: (qx - X(0, y)) / U, y }); held.add(b)
    }
    const dir = b.flip ? -1 : 1
    spots.push({ key: b, x: tx - 0.12 * dir * S, y: ty - S * 0.5, r: S * 0.6, x2: tx - 0.62 * dir * S, y2: ty - S * 0.28, r2: S * 0.3, rank: 3, t: b.t, fly: true })
  })
}

/**
 * Arrivals: each bird flies in, wings beating, and settles with its feet on the wood.
 * `sunLeft`: the sun is on the left of the sky (the first half of the year), so their shaded side is on the right.
 * `keep`: how many stay at a time (0: all), `k`: 0..1, how far that rule is on.
 */
export function drawBirds(g: CanvasRenderingContext2D, m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, time: number, still: boolean, tint: SP.Tint, W: number, H: number, sunLeft = false, over = false) {
  if (!m.birds.length) return
  const S = Math.max(11, cr * BIRD_K), ks = S / S0
  const K = detailFor(g, cr)
  if (birdsOf !== m) birdsHere(m, t)
  const close = cr > 28
  // (a jump, or a glide through months: up close the birds of the months passed don't each appear for a
  // frame on their own wood; the one there takes off from where it sat, and the stretch's bird flies in
  // once the scroll settles)
  const jump = !still && time >= flownAt && !(Math.abs(t - flownT) < 6)
  // (the first frame, or a jump pulled back: everyone is simply where they are)
  const dt = still || !(time >= flownAt) || (jump && !close) ? Infinity : Math.min(0.2, time - flownAt)
  if (dt !== Infinity && time > flownAt) dayRate += (Math.min(200, Math.abs(t - flownT) / (time - flownAt)) - dayRate) * Math.min(1, (time - flownAt) * 2.5)
  else dayRate = jump ? 100 : 0
  setRacing(close && dayRate > RACING)
  // (from the pulled-back crown, a bird there is a speck: taking off at its close-up size from that spot
  // would cross the picture as something ten times bigger, so it is simply not there)
  // (and a cut of weeks in one frame, a far jump, the picture dissolving: the old place's birds go with the old picture)
  const fromFar = close && wasClose === false && (jump || dt !== Infinity), cut = jump && close && Math.abs(t - flownT) > 20
  // (while the story is showing something, its words up or a glide come to rest, the birds keep still: none
  // but the story's own flies in and none that is due to go leaves; a robin setting off across the trunk
  // under the owl as its words come up pulls the eye from the owl)
  if (!keeping()) readFrom = NaN
  else if (!(readFrom <= time)) readFrom = time
  const reading = close && dt !== Infinity && !jump && (time >= readFrom || (pinning() && dayRate <= RACING))
  flownAt = time; flownT = t; wasClose = close
  inAir.length = 0
  let a: Atlas | null = null, A: SP.Sprite | null = null
  // (one at a time: a bird that is coming waits until the one that is going is well away, so two
  // never cross in the air or pass through each other)
  // here, unless the rule has sent it on (as soon as a newer one is due) or it would land on top of
  // something (room.ts)
  if (wants.length < m.birds.length) wants = new Uint8Array(m.birds.length)
  let busy = false, present = 0
  m.birds.forEach((b, n) => {
    if (landed[n] > 0.002) present++
    wants[n] = t >= dueOf(b) && (gone[n] < 0.02 || pinned(b)) && seen(b) > 0.5 && !perchless.has(b) && !departing.has(b) ? 1 : 0
    // (up close, one that has just landed sits its time out, and one on its way in lands: a newer bird
    // waits for it; only losing its wood off the picture sends it on sooner)
    if (!wants[n] && close && dt !== Infinity && t >= dueOf(b) && !perchless.has(b) && !departing.has(b) &&
      ((sitting(n) && seen(b) > 0.5) || (landed[n] > 0.002 && landed[n] < 0.999 && !leaving[n]))) wants[n] = 1
    if (!wants[n] && reading && landed[n] >= 0.999 && !leaving[n] && t >= dueOf(b) && seen(b) > 0.5 && !perchless.has(b) && !departing.has(b)) wants[n] = 1
    // (one going, or about to: until it is gone, or one still on its way in)
    // (up close: pulled back, the birds coming home may share the sky)
    if (dt !== Infinity && cr > 28 && landed[n] > 0.002 && (!wants[n] || (landed[n] < 1 && !leaving[n]))) busy = true
  })
  m.birds.forEach((b, n) => {
    let want = wants[n]
    // one bird in the air at a time: the next one sets off once the last has gone, so two never meet;
    // and up close, only into a free place: the one it takes over from leaves first, all the way
    if (want && (busy || (dt !== Infinity && cr > 28 && present >= slots)) && landed[n] >= 0 && landed[n] <= 0.002 && !pinned(b)) want = 0
    // (and none sets off while the year races by: it would only have to turn round)
    if (want && close && dayRate > RACING && landed[n] >= 0 && landed[n] <= 0.002 && !pinned(b)) want = 0
    if (want && reading && landed[n] >= 0 && landed[n] <= 0.002 && !pinned(b)) want = 0
    if ((fromFar || cut) && !pinned(b) && landed[n] > 0) { want = 0; landed[n] = 0; leaving[n] = 0; launch.delete(b) }
    if (jump && close && !pinned(b)) { want = 0; if (!fromFar && !cut && landed[n] > 0.002 && !launch.has(b)) { const at = lastAt.get(b); if (at) launch.set(b, { ...at, cut: true }) } }
    if (landed[n] < 0 || dt === Infinity) landed[n] = want
    // (once on its way off it goes all the way: turning back mid-air would swap one flight path for another)
    else if (leaving[n] || want < landed[n]) {
      // (turned back on its way in, it goes on from where it is in the air: not from the perch it never reached)
      if (!leaving[n] && landed[n] < 0.999 && !launch.has(b)) { const at = airAt.get(b); if (at) launch.set(b, { x: at.x, y: at.y, o0: 1 - landed[n] }) }
      landed[n] = Math.max(0, landed[n] - dt / (dayRate > RACING ? FLIGHT * 0.6 : FLIGHT)); leaving[n] = 1
    }
    else if (want > landed[n]) { landed[n] = Math.min(1, landed[n] + dt / (pinned(b) ? FLIGHT_PIN : FLIGHT)); leaving[n] = 0 }
    if (landed[n] >= 0.999) { if (sitSince[n] < 0) sitSince[n] = time } else sitSince[n] = -1
    if (landed[n] >= 0.999 || landed[n] <= 0.002) pathOf.delete(b)
    setAloft(b, landed[n] > 0.002 && (landed[n] < 0.999 || !!leaving[n]))
    if (landed[n] <= 0.002) { leaving[n] = 0; departing.delete(b); wasPin.delete(b); hops.delete(b); lastAt.delete(b); lastSeat.delete(b); airAt.delete(b); bareSince.delete(b); if (held.delete(b)) roost.delete(b); return }
    const fly = landed[n], dir = b.flip ? -1 : 1
    if (!leaving[n] && launch.size) launch.delete(b)
    // drawn mirrored when the sun is on the left: the picture facing the other way, so the bird still faces its own
    const mir = sunLeft ? -1 : 1, face = dir * mir
    const p = perchAt(b, cr)
    let tx = X(p.x, p.y), ty = Y(p.y)
    // where the branch under it is thick enough to stand on, its feet are on the bark, not in it
    // (and a bird near such a branch goes to it, rather than stand on a twig among the leaves)
    if (pinned(b) && landed[n] >= 0.999) wasPin.add(b)
    const seat = birdSeat(tx, ty, S, cr, pinned(b) || (wasPin.has(b) && landed[n] >= 0.999))
    if (seat) { tx = seat.x; ty = seat.y }
    // (perched, where the wood under it shifts as the tree grows and the seat is found on the next
    // branch over, it hops across: it doesn't jump there in a frame)
    if (fly >= 1 && close) {
      const U = Y(0) - Y(1), sy0 = (Y(0) - ty) / U, here0 = { x: (tx - X(0, sy0)) / U, y: sy0 }, was = lastSeat.get(b)
      if (was && dt !== Infinity && !still && !hops.has(b) && Math.hypot(X(was.x, was.y) - tx, Y(was.y) - ty) > S * 0.3) hops.set(b, { x: was.x, y: was.y, t0: time, dur: 0.38 })
      lastSeat.set(b, here0)
    }
    // hopping across to other wood: up off the old perch, over, and down onto the new
    const hop = hops.get(b)
    if (hop && fly >= 1 && !still) {
      const u = (time - hop.t0) / hop.dur
      if (u < 1 && u >= 0) {
        const fx = X(hop.x, hop.y), fy = Y(hop.y), e = u * u * (3 - 2 * u)
        const sx = fx + (tx - fx) * e, sy = fy + (ty - fy) * e - Math.sin(Math.PI * u) * Math.max(S * 0.8, Math.abs(tx - fx) * 0.25)
        const v = tx > fx + 1 ? 1 : tx < fx - 1 ? -1 : dir, tilt = 0.25 * Math.sin(Math.PI * u) * (ty < fy ? 1 : -0.5)
        const coat = coatOf(b.color, tint.dim), flap = Math.sin(time * 22 + b.t), dimH = tint.dim
        const hopping = (gg: CanvasRenderingContext2D) => {
          gg.save(); gg.translate(sx, sy); gg.rotate(-v * tilt); gg.scale(mir, 1)
          paintBird(gg, S, coat, v * mir, rng(n * 13 + 5), flap, dimH)
          gg.restore()
        }
        if (over) inAir.push(hopping)
        else hopping(g)
        return
      }
      hops.delete(b)
      sitSince[n] = time
    } else if (hop && (fly < 1 || still)) hops.delete(b)
    if (fly < 1) {
      // It comes and goes on the open side of its perch, away from the trunk, never across it; and from
      // off the screen and back off it (not appearing or vanishing in mid-air). On its way in, from up
      // and out to the side when it faces the trunk, else dropping in from above; on its way off, out
      // to the open side (turning to it if it faced the trunk).
      const tX = trunkScreenX(m, p.y, X), out = Math.abs(tx - tX) < S * 0.5 ? dir : tx > tX ? 1 : -1
      const toEdge = (out > 0 ? W - tx : tx) + S * 2.5, toTop = ty + S * 2.5
      let sx: number, sy: number, tilt: number, v = dir
      if (!leaving[n]) {
        const e = 1 - Math.pow(1 - fly, 2), u = 1 - e
        const side = (u: number, e: number) => [tx + u * out * Math.max(W * 0.3, toEdge), ty - u * H * 0.25 - Math.sin(e * Math.PI) * H * 0.05]
        // (the story's own bird drops in from a little toward the trunk, away from its words beside it)
        const drop = (u: number) => [tx + u * (pinned(b) ? -out : out) * W * 0.06, ty - u * Math.max(H * 0.4, toTop)]
        // (the one the story is about drops in from above: its words come up beside it as it lands, and
        // from the side it would fly in through them)
        const usual = dir === -out && !pinned(b)
        // (and not through the story's words: from above instead of the side, or the other way about)
        let k = pathOf.get(b)
        if (k === undefined) { k = keeping() && crosses((q) => (usual ? side(q, 1 - q) : drop(q)), S) && !crosses((q) => (usual ? drop(q) : side(q, 1 - q)), S) ? 1 : 0; pathOf.set(b, k) }
        ;[sx, sy] = usual === !k ? side(u, e) : drop(u)
        tilt = 0.18 * u
      } else {
        // (off at once: it is in the air from its first beat, not hanging by its perch half a second; then away faster and faster)
        const o = 1 - fly, o2 = o * (0.35 + 0.65 * o)
        v = out
        // (once in the air it is off the wood: it leaves from where it took off, not riding down with
        // its perch as the camera climbs)
        // (from its wood, which goes on moving with the tree: it doesn't hang where it was on the screen
        // while the year streams past)
        let L0 = launch.get(b)
        if (!L0) { const U = Y(0) - Y(1), wy = (Y(0) - ty) / U; L0 = { x: tx, y: ty, wx: (tx - X(0, wy)) / U, wy }; launch.set(b, L0) }
        if (L0.wx !== undefined && !L0.cut && L0.o0 === undefined) { L0.x = X(L0.wx, L0.wy!); L0.y = Y(L0.wy!) }
        // (and after a jump, from where it was before it: its perch has gone with the months)
        if (L0.o0 !== undefined) {
          const u = Math.max(0, (o - L0.o0) / Math.max(0.05, 1 - L0.o0)), u2 = u * (0.35 + 0.65 * u)
          sx = L0.x + u2 * out * Math.max(W * 0.5, toEdge); sy = L0.y - u2 * H * 0.42; tilt = 0.22 * Math.min(1, u * 3)
        } else {
          const dd = L0.cut ? 1 : smooth(Math.min(1, o * 4)), bx = tx + (L0.x - tx) * dd, by = ty + (L0.y - ty) * dd
          // (out to the open side, or where that crosses the story's words, straight up and away)
          const away = (q: number, x: number, y: number, s = out) => [x + q * s * Math.max(W * 0.5, (s > 0 ? W - x : x) + S * 2.5), y - q * H * 0.42 - Math.sin(q * Math.PI) * H * 0.03]
          const up = (q: number, x: number, y: number) => [x + q * out * W * 0.06, y - q * Math.max(H * 0.42, y + S * 3)]
          // (where all three cross them, the one that crosses least: a bird perched under the words gets out from under them the shortest way)
          let k = pathOf.get(b)
          if (k === undefined) {
            k = 0
            if (keeping()) {
              // (the other side means crossing the trunk: only where the rest cross the words or the story's subject far more)
              const n = [crossN((q) => away(q, L0!.x, L0!.y), S), crossN((q) => up(q, L0!.x, L0!.y), S), crossN((q) => away(q, L0!.x, L0!.y, -out), S) + 3]
              k = n[1] < n[k] ? 1 : k; k = n[2] < n[k] ? 2 : k
            }
            pathOf.set(b, k)
          }
          ;[sx, sy] = k === 1 ? up(o2, bx, by) : away(o2, bx, by, k === 2 ? -out : out)
          if (k === 2) v = -out
          // (the usual way off arcs with the flight's own time, as it always did)
          if (k !== 1) sy -= (Math.sin(o * Math.PI) - Math.sin(o2 * Math.PI)) * H * 0.03
          tilt = 0.22 * Math.min(1, o * 3)
        }
      }
      if (!leaving[n]) airAt.set(b, { x: sx, y: sy })
      if (sx < -S * 2 || sx > W + S * 2 || sy < -S * 2 || sy > H + S * 2) return
      // (in the air it is nearer than the leaves at the edge of the picture: painted over them, it never
      // dissolves into their blur)
      const coat = coatOf(b.color, tint.dim), flap = still ? 0.4 : Math.sin(time * 22 + b.t), dim = tint.dim
      const flight = (gg: CanvasRenderingContext2D) => {
        gg.save(); gg.translate(sx, sy); gg.rotate(-v * tilt); gg.scale(mir, 1)
        paintBird(gg, S, coat, v * mir, rng(n * 13 + 5), flap, dim)
        gg.restore()
      }
      if (over) inAir.push(flight)
      else flight(g)
      return
    }
    lastAt.set(b, { x: tx, y: ty })
    if (tx < -S * 2 || tx > W + S * 2 || ty < -S || ty > H + S * 2) return
    a ??= atlasOf(m, K, sunLeft)
    A ??= SP.tinted(a.c, a.key, tint)
    const i = a.birds.get(`${b.color}|${face}`) ?? 0
    const bob = still ? 0 : Math.abs(Math.sin(time * 1.3 + b.t)) * S * 0.025
    // (where the tree's own wood under it isn't drawn, what it stands on: a willow's, pulled back)
    if (under) under(g, tx, ty, seat ? seat.a : 0)
    // its shade on the wood under it, away from the sun and along the branch (on a thin twig there is nothing to shade)
    if (seat) {
      g.save(); g.translate(tx, ty); g.rotate(seat.a); g.globalAlpha = 0.55
      g.drawImage(A, a.sh.x * K, a.sh.y * K, a.sh.w * K, a.sh.h * K, -S * (sunLeft ? 0.33 : 0.62), -S * 0.07, S * 0.95, Math.min(S * 0.26, seat.r * 1.2))
      g.restore()
    }
    if (sunLeft) { g.save(); g.translate(tx, 0); g.scale(-1, 1); g.translate(-tx, 0) }
    g.drawImage(A, (i % 3) * BW * K, (a.by + Math.floor(i / 3) * BH) * K, BW * K, BH * K, tx - (face > 0 ? BIRD_BOX.l : BIRD_BOX.r) * S0 * ks, ty - bob - BIRD_BOX.u * S0 * ks, BW * ks, BH * ks)
    if (sunLeft) g.restore()
  })
}

/** What a perched bird stands on, painted under it at its feet, where the tree's own wood isn't drawn
 *  there (a willow's limbs pulled back are inside its curtain: willow.ts willowPerch); null: none. */
let under: ((g: CanvasRenderingContext2D, x: number, y: number, a: number) => void) | null = null
export function setUnderBird(f: typeof under) { under = f }

/** The birds in the air from the last drawBirds(..., over = true): painted after the nearest leaves. */
export function drawBirdsInAir(g: CanvasRenderingContext2D) {
  for (const f of inAir) f(g)
  inAir.length = 0
}
