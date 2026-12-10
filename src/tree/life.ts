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
let setOf = new Float32Array(0), goneOf = new Float32Array(0), fewNow = 0
/** Pulled back, where every release would be a blossom: at most about this many are painted, spread through the year. */
const FAR_BLOOMS = 27
/** They are kept in runs of this many releases in a row (which grew side by side): drifts of blossom, not a sprinkling. */
const DRIFT = 3
/** A cherry is named for its releases: it keeps more of them, in bigger drifts, so that pulled back it is a tree in bloom. */
const CHERRY_BLOOMS = 60, CHERRY_DRIFT = 5
/** How many set blossoms stay on the tree, for each one still in bloom. */
const HIPS_PER = 1.5
/** After a frame is drawn: is blossom n long over, its hips gone too? (So a tap where it was finds nothing.) */
export const bloomGone = (n: number) => n < goneOf.length && goneOf[n] > 0.5
/**
 * Work out, for day t, which blossoms have set (call before drawFlowers). `keep`: how many stay in
 * bloom (0: all of them, as when pulled back); `k`: 0..1, how far that rule is on.
 */
export function setBlooms(m: TreeModel, t: number, keep: number, k = 1) {
  const F = m.flowers
  fewNow = keep > 0 ? Math.max(0, Math.min(1, k)) : 0
  if (setOf.length < F.length) { setOf = new Float32Array(F.length); goneOf = new Float32Array(F.length) }
  if (keep <= 0 || k <= 0) { setOf.fill(0); goneOf.fill(0); return }
  const span = openSpan(m), ord = byDay(F)
  let total = 0
  for (const f of F) total += Math.max(0, Math.min(1, (t - f.t) / span))
  let before = 0
  for (const i of ord) {
    before += Math.max(0, Math.min(1, (t - F[i].t) / span))
    const newer = total - before
    setOf[i] = smooth(newer - (keep - 1)) * k
    // (and the hips don't stay for ever: a few times as many as the blooms, the oldest dropping as more set)
    goneOf[i] = smooth((newer - keep * (1 + HIPS_PER)) / 2) * k
  }
}

/**
 * Releases in bloom, each in the colours of the season it shipped in. `pick` draws only some of
 * them (by their index), so a blossom can be painted at the depth of the twig it grows on.
 */
export function drawFlowers(g: CanvasRenderingContext2D, m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, still: boolean, tint: SP.Tint, W: number, H: number, pick?: (k: number) => boolean) {
  if (!m.flowers.length) return
  // (far off, in the finale and on the card, a blossom is kept big enough to be seen)
  const r = Math.max(4.2, cr / 6), K = detailFor(g, cr)
  const a = atlasOf(m, K), A = SP.tinted(a.c, a.key, tint), glow = SP.glow()
  const span = openSpan(m), pad = r * 4
  // (pulled back, a crown under three hundred sprays is a crown you can't see: a few dozen stand for them all)
  const cherry = m.style.kind === 'cherry', drift = cherry ? CHERRY_DRIFT : DRIFT
  const every = Math.max(1, Math.ceil(Math.ceil(m.flowers.length / drift) / ((cherry ? CHERRY_BLOOMS : FAR_BLOOMS) / drift)))
  for (let n = 0; n < m.flowers.length; n++) {
    const fl = m.flowers[n]
    if (t < fl.t || (pick && !pick(n))) continue
    const shown = Math.floor(n / drift) % every === 0 ? 1 : fewNow
    if (shown < 0.01) continue
    const px = X(fl.x, fl.y), py = Y(fl.y)
    if (px < -pad || px > W + pad || py < -pad || py > H + pad) continue
    // it opens: swelling a little past its size, then settling
    const age = t - fl.t, pop = Math.min(1, age / span)
    const grow = pop < 1 ? Math.sin(pop * Math.PI * 0.6) / Math.sin(Math.PI * 0.6) : 1
    const set = n < setOf.length ? setOf[n] : 0, left = n < goneOf.length ? 1 - goneOf[n] : 1
    if (left < 0.01) continue
    const al = shown
    if (set > 0.01) {
      // what is left of it: the hips swell a little as the petals go
      const k = grow * (r / R0) * (0.7 + 0.3 * set) * (0.6 + 0.4 * left)
      g.globalAlpha = Math.min(1, set * 1.4) * left * al
      g.drawImage(A, SETX * K, (fl.s % 4) * SH * K, SETW * K, SETH * K, px - SET_BOX.l * R0 * k, py - SET_BOX.u * R0 * k, SETW * k, SETH * k)
      g.globalAlpha = 1
    }
    if (set > 0.99) continue
    const k = grow * (r / R0) * (1 - 0.5 * set)
    if (k * R0 < 0.5) continue
    if (age < 1.5 && !still && set < 0.5) { const gr = r * 5; g.globalAlpha = 0.7 * (1 - age / 1.5); g.drawImage(glow, px - gr, py - r * 1.2 - gr, gr * 2, gr * 2); g.globalAlpha = 1 }
    if (set > 0.01 || al < 1) g.globalAlpha = (1 - set) * al
    g.drawImage(A, (fl.v % 4) * SW * K, (fl.s % 4) * SH * K, SW * K, SH * K, px - SPRAY_BOX.l * R0 * k, py - SPRAY_BOX.u * R0 * k, SW * k, SH * k)
    g.globalAlpha = 1
  }
}

/**
 * The golden fruit of the busiest day, hanging on its stalk, glowing. Drawn once in its place
 * and, with `through`, once more after the leaves nearest the eye: its light comes through them,
 * so the year's biggest day is never just a dark shape behind a leaf.
 */
export function drawFruit(g: CanvasRenderingContext2D, m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, time: number, still: boolean, tint: SP.Tint, through = false) {
  const f = m.fruit
  if (!f || t < f.t) return
  const px = X(f.x, f.y), py = Y(f.y)
  const r = Math.max(7, cr * 0.25) * Math.min(1, (t - f.t) / 2 + 0.2), k = r / F0
  const K = detailFor(g, cr), a = atlasOf(m, K), A = SP.tinted(a.c, a.key, tint)
  const pulse = still ? 1 : 1 + 0.1 * Math.sin(time * 2.4), gr = r * 3.2 * pulse
  if (through) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.34; g.drawImage(SP.glow(), px - gr * 1.25, py - gr * 1.25, gr * 2.5, gr * 2.5); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.6 }
  else { g.globalAlpha = 0.8; g.drawImage(SP.glow(), px - gr, py - gr, gr * 2, gr * 2); g.globalAlpha = 1 }
  // (its middle is where the model has it: the stalk rises from there to the twig)
  g.drawImage(A, FX * K, 0, FW * K, FH * K, px - 40 * k, py - (4 + F0 * 1.55) * k, FW * k, FH * k)
  g.globalAlpha = 1
  if (!still && through) sparkle(g, px + r * 1.0 * Math.cos(time), py - r * 0.9 * Math.abs(Math.sin(time * 0.7)), 0.6 + 0.4 * Math.sin(time * 3), r * 0.8)
}

function sparkle(g: CanvasRenderingContext2D, x: number, y: number, a: number, r: number) {
  if (a <= 0.02) return
  g.fillStyle = `rgba(255,252,232,${Math.min(1, a)})`
  g.beginPath()
  for (let i = 0; i < 8; i++) { const ang = (i / 8) * Math.PI * 2, d = i % 2 ? r * 0.16 : r * 0.62; g.lineTo(x + Math.cos(ang) * d, y + Math.sin(ang) * d) }
  g.closePath(); g.fill()
}

// Up close only the newest few birds stay: as another flies in, the one that has been here longest
// flies on. (Pulled back, at the end of the year, they are all in the tree again.)
let gone = new Float32Array(0)
/** After a frame is drawn: has bird n flown on? (So a tap on its empty perch finds nothing.) */
export const birdGone = (n: number) => n < gone.length && gone[n] > 0.5

/**
 * Arrivals: each bird flies in, wings beating, and settles with its feet on the wood.
 * `sunLeft`: the sun is on the left of the sky (the first half of the year), so their shaded side is on the right.
 * `keep`: how many stay at a time (0: all), `k`: 0..1, how far that rule is on.
 */
export function drawBirds(g: CanvasRenderingContext2D, m: TreeModel, t: number, X: (x: number, y: number) => number, Y: (y: number) => number, cr: number, time: number, still: boolean, tint: SP.Tint, W: number, H: number, sunLeft = false, keep = 0, k = 1) {
  if (!m.birds.length) return
  const S = Math.max(11, cr * 0.87), ks = S / S0
  const K = detailFor(g, cr)
  if (gone.length < m.birds.length) gone = new Float32Array(m.birds.length)
  if (keep > 0 && k > 0) {
    let total = 0
    for (const b of m.birds) total += Math.max(0, Math.min(1, (t - b.t) / 3))
    let before = 0
    for (const i of byDay(m.birds)) { before += Math.max(0, Math.min(1, (t - m.birds[i].t) / 3)); gone[i] = smooth(total - before - (keep - 1)) * k }
  } else gone.fill(0)
  let a: Atlas | null = null, A: SP.Sprite | null = null
  m.birds.forEach((b, n) => {
    if (t < b.t || gone[n] > 0.995) return
    const fly = Math.min(1, (t - b.t) / 3), dir = b.flip ? -1 : 1
    // drawn mirrored when the sun is on the left: the picture facing the other way, so the bird still faces its own
    const mir = sunLeft ? -1 : 1, face = dir * mir
    let tx = X(b.x, b.y), ty = Y(b.y)
    // where the branch under it is thick enough to stand on, its feet are on the bark, not in it
    const seat = seatOn(tx, ty, S * 0.1)
    if (seat) { tx = seat.x; ty = seat.y }
    if (fly < 1 || gone[n] > 0.005) {
      // on its way in, from up and out to the side; or off again, up and on the way it faces
      const e = 1 - Math.pow(1 - fly, 2), o = gone[n] * gone[n]
      const sx = tx - (1 - e) * dir * W * 0.3 + o * dir * W * 0.5, sy = ty - (1 - e) * H * 0.25 - Math.sin(e * Math.PI) * H * 0.05 - o * H * 0.42 - Math.sin(gone[n] * Math.PI) * H * 0.03
      if (sx < -S * 2 || sx > W + S * 2 || sy < -S * 2 || sy > H + S * 2) return
      g.save(); g.translate(sx, sy); g.rotate(-dir * (0.18 * (1 - e) + 0.22 * Math.min(1, gone[n] * 3))); g.scale(mir, 1)
      paintBird(g, S, coatOf(b.color, tint.dim), face, rng(n * 13 + 5), still ? 0.4 : Math.sin(time * 22 + b.t), tint.dim)
      g.restore()
      return
    }
    if (tx < -S * 2 || tx > W + S * 2 || ty < -S || ty > H + S * 2) return
    a ??= atlasOf(m, K, sunLeft)
    A ??= SP.tinted(a.c, a.key, tint)
    const i = a.birds.get(`${b.color}|${face}`) ?? 0
    const bob = still ? 0 : Math.abs(Math.sin(time * 1.3 + b.t)) * S * 0.025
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
