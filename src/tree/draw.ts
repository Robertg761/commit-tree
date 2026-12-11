// Paints the tree as it stands on day `t`, in its meadow. Pure canvas 2D, so it also draws the share card.
// The wood is a handful of batched path fills (shadow, body, highlight); the leaves and blossoms are
// pre-painted sprites (sprites.ts) stamped with drawImage, so a full crown stays cheap every frame.
import type { TreeModel, Branch, Leaf } from './model'
import { FAM } from './model'
import { drawBack, drawFront, drawGround, clamp01, hash, palette, mixc, rgb, sunDrawn, sunOf, type SceneOpts } from './scene'
import * as SP from './sprites'
import { crownAt, crownBox, crownOf, drawBody, lastCrown } from './crown'
import { coniferGlaze } from './conifer'
import { critterSpots, drawCritters, prepCritters } from './critters'
import { birdSpots, birdsHere, drawBirds, drawBirdsInAir, drawFlowers, drawFruit, flowerFade, flowerSpots, fruitSpot, setBlooms, setUnderBird } from './life'
import { nearFans, pinned, settle, type Spot } from './room'
import { barkLook, paintBark } from './bark'
import { KEPT, KS, WR, WX, WY, keepWood, resetWood } from './wood'
import { CLEAR, seasonMix, weatherAt, weatherNow, type Weather } from './weather'
import { drawWillow, drawWillowDeep, drawWillowPerches, willowFar, willowPerch, willowReach } from './willow'
import { SPRAY, drawDapples, drawDeep, drawNear, drawShafts, drawSprays, drawTuft, fallOf, fallen, nearOf, poseFlowers, shedOf, turnFam, turnOf, type NearSpec, type SprayCtx } from './paint'

export interface View { s: number; x0: number; gy: number }

/** Fit the finished tree into a box, ground at `groundFrac` of the height. */
export function fit(m: TreeModel, W: number, H: number, groundFrac = 0.86, top = 0.06): View {
  const w = m.bounds.maxX - m.bounds.minX + 0.12
  const s = Math.min((W * 0.94) / w, (H * (groundFrac - top)) / (m.bounds.maxY + 0.04))
  return { s, x0: W / 2 - s * (m.bounds.minX + m.bounds.maxX) / 2, gy: H * groundFrac }
}
/** Fit a box of tree space (the tree as it stands now) into the screen box, ground fixed. */
export function fitBox(b: { minX: number; maxX: number; maxY: number }, W: number, H: number, groundFrac: number, top: number, xOff = 0): View {
  const w = b.maxX - b.minX + 0.12
  const s = Math.min((W * 0.94) / w, (H * (groundFrac - top)) / (b.maxY + 0.04))
  return { s, x0: xOff + W / 2 - s * (b.minX + b.maxX) / 2, gy: H * groundFrac }
}

// leaves and blossoms don't shrink with the tree as much as the wood does: a sapling's leaves are leaf-sized
export const LEAF_EXP = 0.3
const WOOD_EXP = 0.45
/** The wind was tuned at about this many pixels per tree unit: closer than that, it sways no further in pixels. */
const WIND_REF = 1100, FLUTTER_REF = 1700

/** The view to use for tree-space positions on day t (hit tests, effects): the camera, scaled by how grown the tree is. */
export function treeView(m: TreeModel, t: number, v: View): View {
  return { s: v.s * m.scale(t), x0: v.x0, gy: v.gy }
}

/** How big the tree is on each day, in drawn units, for a camera that follows it as it grows. */
export function boundsTimeline(m: TreeModel) {
  const n = Math.max(1, Math.ceil(m.end - m.start) + 3)
  const box = Array.from({ length: n }, () => ({ minX: -0.06, maxX: 0.06, maxY: 0 }))
  const lam = new Float32Array(m.limbs.length)
  let lr = 0
  for (const l of m.leaves) lr = Math.max(lr, l.r)
  for (let d = 0; d < n; d++) {
    const t = m.start + d, b = box[d]
    for (let i = 0; i < lam.length; i++) lam[i] = m.lam(i, t)
    const put = (limb: number, x: number, y: number) => {
      if (limb >= 0) { const L = m.limbs[limb], k = lam[limb]; x = L.ax + (x - L.ax) * k; y = L.ay + (y - L.ay) * k }
      if (x < b.minX) b.minX = x
      if (x > b.maxX) b.maxX = x
      if (y > b.maxY) b.maxY = y
    }
    for (const br of m.branches) for (let i = 0; i < br.xs.length; i += 2) if (br.ts[i] <= t) put(br.limb, br.xs[i], br.ys[i])
    for (const l of m.leaves) if (l.t <= t) put(l.limb, l.bx, l.by)
  }
  return (t: number) => {
    const b = box[Math.max(0, Math.min(n - 1, Math.floor(t - m.start)))]
    const G = m.scale(t), r = lr * Math.pow(G, LEAF_EXP)
    return { minX: b.minX * G - r, maxX: b.maxX * G + r, maxY: Math.max(b.maxY, m.trunkAt(t) + 0.03) * G + r }
  }
}

// The typical leaf clump radius of a tree, in tree units: what the camera and the sprite detail go by.
const clumpRs = new WeakMap<TreeModel, number>()
export function clumpR(m: TreeModel) {
  let r = clumpRs.get(m)
  if (r === undefined) {
    const rs = m.leaves.map((l) => l.r).sort((a, b) => a - b)
    r = rs.length ? rs[rs.length >> 1] : 0.05
    clumpRs.set(m, r)
  }
  return r
}
// Sprite detail (sprites.ts): 1 for far views; close up, one higher level picked for this screen
// and kept, so there are only ever two sets of atlases.
let hiDetail = 0
function detailFor(clumpPx: number, dev: number) {
  const need = (clumpPx * dev) / SP.CLUMP_R
  if (need < (SP.detail() > 1 ? 1.05 : 1.3)) return 1
  if (!hiDetail) {
    // what the sharpest this screen gets would ask for (the governor caps the pixel ratio at 2)
    const best = (clumpPx * Math.min(2, Math.max(dev, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1))) / SP.CLUMP_R
    hiDetail = Math.min(2.5, Math.max(1.5, Math.ceil(best * 0.85 * 2) / 2))
  }
  return hiDetail
}

export const toPx = (v: View, x: number, y: number) => [v.x0 + x * v.s, v.gy - y * v.s] as const
export const toTree = (v: View, px: number, py: number) => [(px - v.x0) / v.s, (v.gy - py) / v.s] as const

export interface DrawOpts {
  /** false: no weather, whatever the day (the share card); or the weather to wear (the story eases it in and out). */
  weather?: boolean | Weather; time?: number; hover?: { x: number; y: number } | null; background?: boolean
  /** 0..1: the seed falls, lands, then sprouts */ plant?: number
  /** Where the seed starts, in screen pixels (the start screen's hovering seed): it floats over and drops in. Else it falls from the sky. */ seedFrom?: { x: number; y: number } | null
  /** Freeze the wind and the weather (for the share card). */ still?: boolean
  /** Paint the sky and seasons as if it were this day (the card uses a golden evening). */ sceneT?: number
  /** Paint only the sky, the ground and the air as if it were this day (default: sceneT). The card can keep
   *  an autumn crown (sceneT) under a night sky for a night name. */ skyT?: number
  /** Extra wind, from scrolling fast or a tap on the tree. */ gust?: number
  /** 0..1, default 1: lower skips some hidden detail (back leaves, bark grain) when frames run long. */ quality?: number
  /** The climbing camera's scale: with it, a view about that close is drawn as the close view (paint.ts). */ near?: NearSpec
  /** Where to draw the out-of-focus deep of the crown: the scenery's canvas, which is behind the tree's
   *  and coarser, so stretching the blur over the screen costs little there. Default: under the tree. */
  deep?: CanvasRenderingContext2D
}

// scratch buffers for one branch's points, reused every frame
let PX = new Float32Array(64), PY = new Float32Array(64), PR = new Float32Array(64), DL = new Float32Array(64), trunkR = new Float32Array(64), lamNow = new Float32Array(16)
// the same points once smoothed (refine), and this frame's growing ends and limb joints
let QX = new Float32Array(256), QY = new Float32Array(256), QR = new Float32Array(256)
let SX = new Float32Array(64), SY = new Float32Array(64), SH = new Float32Array(64)
const tips: number[] = [], crotches: number[] = []
/** Numbers per limb joint in `crotches`: x, y, radius, group, its place in the kept wood, where its foot starts to show, where it is clear of the trunk, the normal there. */
const CS = 9
// the trunk's on-screen centre line and radius, for branches to find their way out of it
let TX = new Float32Array(64), TY = new Float32Array(64), TW = new Float32Array(64)
/** Wood under this radius on screen (pixels) is drawn as flat tones, all in one go; thicker, it is
 *  painted a branch at a time (bark.ts), each in its turn: its points are kept (wood.ts) until then. */
const BARK_MIN = 5.5
const smooth = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)

export function drawTree(g: CanvasRenderingContext2D, m: TreeModel, t: number, W: number, H: number, v: View, o: DrawOpts = {}) {
  const time = o.time ?? 0
  const st = o.sceneT ?? t
  const still = o.still || o.time === undefined
  const quality = o.quality ?? 1
  // The weather of a quiet stretch (weather.ts). Only snow lies on the tree itself: rain, fog and a
  // dry spell are in the air, the light and the bark. Snow comes on in three steps, so the leaf
  // sprites and the cached crown are re-tinted three times and not on every frame of the fade.
  // (eased on the clock, up close: a fling through a rainy week doesn't strobe; the story passes its own eased weather)
  const wth = o.weather === false ? CLEAR : typeof o.weather === 'object' ? o.weather : still ? weatherAt(m, t) : weatherNow(m, t, time)
  const snow = Math.round(wth.snow * 3) / 3
  const pal = palette(st)
  const scene: SceneOpts = { t: o.skyT ?? st, time, W, H, gy: v.gy, cx: v.x0, wx: wth, still }
  if (o.background !== false) { drawBack(g, scene); drawGround(g, scene) }

  const plant = o.plant ?? 1
  const LAND = 0.28
  const sprout = clamp01((plant - 0.4) / 0.6)
  const ease = 1 - Math.pow(1 - sprout, 3)
  const [bx0, by0] = toPx(v, 0, 0)

  // the planting: a seed falls, lands in a puff of soil, and a sprout pushes up
  if (plant < 1) {
    if (plant < LAND) {
      const k = plant / LAND, f = o.seedFrom
      if (f) {
        // from where it hovered: a little lift, a drift across, and down into the soil
        const at = (u: number) => [f.x + (bx0 - f.x) * u * u * (3 - 2 * u), f.y + (by0 - 6 - f.y) * u * u - Math.sin(Math.PI * Math.min(1, u * 1.4)) * 26] as const
        const [x, y] = at(k), [tx, ty] = at(Math.max(0, k - 0.16))
        const trail = g.createLinearGradient(tx, ty, x, y)
        trail.addColorStop(0, 'rgba(255,236,170,0)'); trail.addColorStop(1, 'rgba(255,236,170,.6)')
        g.strokeStyle = trail; g.lineWidth = 4; g.lineCap = 'round'
        g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke()
        seed(g, x, y, plant * 12)
      } else {
        const y = -30 + (by0 - 6 + 30) * k * k
        const trail = g.createLinearGradient(bx0, y - 120 * k, bx0, y)
        trail.addColorStop(0, 'rgba(255,236,170,0)'); trail.addColorStop(1, 'rgba(255,236,170,.7)')
        g.strokeStyle = trail; g.lineWidth = 4; g.lineCap = 'round'
        g.beginPath(); g.moveTo(bx0, y - 120 * k); g.lineTo(bx0, y); g.stroke()
        seed(g, bx0, y, plant * 20)
      }
    } else {
      const k = clamp01((plant - LAND) / 0.35)
      // soil mound
      g.fillStyle = `rgba(92,62,38,${1 - clamp01((plant - 0.85) / 0.15)})`
      g.beginPath(); g.ellipse(bx0, by0 + 2, 18 * Math.min(1, k * 3), 6, 0, Math.PI, 0); g.fill()
      if (plant < 0.5) seed(g, bx0, by0 - 5, 0.3)
      // dust
      for (let i = 0; i < 14; i++) {
        const a = Math.PI * (1.05 + 0.9 * hash(i + 1)), sp = 30 + 50 * hash(i + 2)
        const x = bx0 + Math.cos(a) * sp * k, y = by0 + Math.sin(a) * sp * k * 0.8 + 60 * k * k
        g.fillStyle = `rgba(120,86,52,${(1 - k) * 0.9})`; g.beginPath(); g.arc(x, y, 2 + 2 * hash(i + 3), 0, Math.PI * 2); g.fill()
      }
      // a ring of light
      const r = clamp01((plant - LAND) / 0.4)
      g.strokeStyle = `rgba(255,240,190,${(1 - r) * 0.8})`; g.lineWidth = 3
      g.beginPath(); g.ellipse(bx0, by0, 20 + r * 160, (20 + r * 160) * 0.3, 0, 0, Math.PI * 2); g.stroke()
    }
  }
  if (sprout <= 0) { if (o.background !== false) drawFront(g, scene); return }

  // everything on a limb moves out with it as it lengthens through the year
  m.pose(t)
  if (lamNow.length < m.limbs.length) lamNow = new Float32Array(m.limbs.length)
  for (let i = 0; i < m.limbs.length; i++) lamNow[i] = m.lam(i, t)
  // scale: the whole tree grows; wood thickens a little slower, leaves stay leaf-sized
  // (the sprout starts from the seed: at a third of its height in its first frame, it popped up)
  const G = m.scale(t) * (0.04 + 0.96 * ease)
  const S = v.s * G
  const thick = v.s * Math.pow(G, WOOD_EXP) * (0.4 + 0.6 * ease)
  const leafK = v.s * Math.pow(G, LEAF_EXP)
  // how sharp the sprites need to be for this zoom (sprites.ts): close up, bigger cells
  const tf = g.getTransform(), dev = Math.hypot(tf.a, tf.b) || 1
  // Close to the climbing camera's own zoom the crown is drawn as twigs of single leaves (paint.ts);
  // pulled back (the finale) as clumps. Between the two, one fades into the other.
  const nearSet = o.near && !still ? nearOf(m, o.near) : null
  const ratio = nearSet ? (v.s * m.scale(t)) / o.near!.px(t) : 0
  // (the one fades into the other over much of the pull-back: from just below the climbing scale to
  // most of the way to the finale's, which is never more than two thirds of it, camera.ts s1)
  // (a willow's far curtain starts sooner: its close view's strands hang from a few limbs, and it went bald waiting)
  const lo = Math.min(0.66, Math.pow(Math.min(0.67, o.near?.fin ?? 0.67), 0.8)), hi = m.style.kind === 'willow' ? 0.99 : 0.88
  const farA0 = nearSet ? 1 - smooth((Math.log(Math.max(1e-3, ratio)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) : 1
  const farA = m.style.kind === 'willow' && nearSet ? willowFar(farA0, o.sceneT !== undefined, time) : farA0, nearA = 1 - farA
  // (the crown's clumps come in ahead of the twigs going: the twigs are drawn over them and fade on
  // top, so the crown is never two half-there pictures of itself, a pale lace, mid-zoom)
  // (a willow's is whole sooner still, while its close strands are still all there: never a see-through curtain over a bare frame)
  const farC = Math.min(1, farA * (m.style.kind === 'willow' ? 2.6 : 1.75))
  // (and the close view's leaves shrink with the tree as it goes, rather than stay leaf-sized on a shrinking tree)
  const nearLeaf = nearSet ? o.near!.leaf * Math.min(1, ratio / 0.94) : 0
  // (in the close view the only clumps left are the blurred ones behind: the small sprites do)
  const detail = farA < 0.01 ? 1 : detailFor(clumpR(m) * leafK, dev)
  SP.setDetail(detail)
  const sprayR = nearLeaf * SPRAY
  // (pulling back, they ease from their twigs to their places in the crown, rather than jump there)
  if (nearSet && nearA > 0.02) poseFlowers(m, nearSet, t, (nearLeaf * 0.9) / S, smooth((nearA - 0.15) / 0.7), fallOf(m, st))
  // what sits in the tree (flowers, birds, the fruit, the critters) is sized by the leaves around it
  const lifeK = leafK * farA + (sprayR / clumpR(m)) * nearA
  // wind: the higher up, the more it moves
  // (a dry spell is dead still: only a tap or the scroll stirs the tree)
  const gust = (0.6 + 0.4 * Math.sin(time * 0.45) + 0.25 * Math.sin(time * 1.3)) * (1 - wth.dry) + (o.gust ?? 0) * 3
  const windA = still ? 0 : 0.0055 * gust * Math.min(1, WIND_REF / S)
  const wph = time * 1.5
  const wx = (y: number) => windA * y * y * Math.sin(wph + y * 3.1)
  const X = (x: number, y: number) => v.x0 + (x + wx(y)) * S
  const Y = (y: number) => v.gy - y * S

  // light: the sun crosses the sky over the year, so the lit side swings from left to right
  const f = clamp01(st / 366)
  // (it crosses over quickly at midsummer: wood lit from straight above has no light side)
  const sunR = smooth((f - 0.45) / 0.1)
  const [lx, ly] = (() => { const x = -0.8 + 1.6 * sunR, y = -1, l = Math.hypot(x, y); return [x / l, y / l] })()
  const dim = pal.dusk * 0.4
  const tint: SP.Tint = { dim: dim * 0.75, snow }

  // The leaves are cached in two layers (the back of the crown and the lit front). A full repaint
  // happens only when the tree has really changed (scrolling back, a step in the light or season,
  // a big zoom, limbs lengthening) and at most every third frame. Otherwise leaves that have
  // finished opening are stamped onto the layer as they arrive, leaves still opening are drawn
  // live on top, and each layer is drawn with one call, swayed as a whole.
  frameNo++
  const X0 = (x: number, _y: number) => v.x0 + x * S
  const popDur = popDurOf(m)
  let visible = 0
  for (const l of m.leaves) if (l.t <= t) visible++
  // (close up a clump is big, and a few hundred stamped every frame is a lot of pixels: cache early)
  // (and as soon as the camera starts to pull back for the ending, while the crown is still unseen:
  // painting it the moment it begins to show would stall the very frame it is meant to fade in on)
  const pulling = !!nearSet && ratio < 0.993
  const cache = !still && visible >= 80 && (farA > 0.01 || pulling)
  const deepOn = !still && nearA > 0.01
  // How fast the year is going by (days a second, eased). Racing through it (a fling, a glide, a fast
  // scroll back), the deep of the crown is not repainted every few days for a picture no one can take
  // in: the one it has, once it is well off the day (another season, scrolling back), thins away to
  // the soft colour under it, and a fresh one fades in as the scroll slows.
  // (a jump, a month or more in one frame, is not racing: its picture is repainted at once, and thinning
  // the deep away then would only darken the crown for a moment after the jump has landed)
  const leap = !still && time > rateAt && time - rateAt < 1 && Math.abs(t - rateT) > 20
  if (!still && time > rateAt && !leap) dayRate += (Math.min(200, Math.abs(t - rateT) / (time - rateAt)) - dayRate) * Math.min(1, (time - rateAt) * 6)
  const L2 = layers[2]
  const deepOff = !!L2 && L2.m === m && ((dayRate > 12 && t < L2.settled - 1) || (dayRate > 95 && Math.abs(t - L2.t) > 24))
  if (!still && time > rateAt) deepVis = deepOff ? Math.max(0, deepVis - (time - rateAt) / 0.18) : Math.min(1, deepVis + (time - rateAt) / 0.35)
  if (!still) { rateT = t; rateAt = time }
  // (the autumn's colour in twelve steps and the fall in five: each step repaints the cached crown,
  // and the deep of it fades from one to the next)
  const turnQ = m.style.autumn.length ? Math.round(12 * clamp01((st - 258) / 62)) : 0
  const key = `${Math.round(dim / 0.04)}|${Math.round(snow * 3)}|${Math.round(sunR / 0.1)}|${turnQ}|${Math.round(fallOf(m, st) * 5)}|${quality.toFixed(2)}|${detail}`
  // the back of the crown is cached at half the screen's resolution on a dense screen, and at no
  // more than three quarters once the governor has stepped down (it is shade behind the lit leaves)
  // (the deep of the crown, in the close view, is painted small on purpose: stretched to the screen it is out of focus)
  // On a machine that keeps up, every leaf of the close view is drawn each frame, so each moves on
  // its own. On one that doesn't, the twigs that have finished opening are kept in two more layers
  // (behind the wood, in front of it), as the crown's clumps are.
  const sprayCache = !still && !!nearSet && nearA > 0.99 && quality < 0.4
  // (pulling back, the front of the crown is painted a little softer: it is fading in and moving, and
  // its canvas reaches further past the screen then)
  const kWant = [dev > 1.3 ? dev * 0.5 : quality < 0.99 ? Math.min(dev, 0.75) : dev, pulling ? Math.min(dev, 1.5) : dev, 0.3, dev, dev]
  const on = [cache, cache, deepOn, sprayCache, sprayCache]
  const need = [0, 1, 2, 3, 4].map((i) => {
    const L = layers[i]
    if (!on[i]) return 0
    if (!L || L.m !== m) return 2
    if (i === 2 && deepOff) return 0
    // (a jump through the year: it is another crown, and shown until its turn came it would be a
    // hard-edged slab of the wrong season: at once)
    if (Math.abs(t - L.t) > 20) return 2
    if (L.k !== kWant[i]) return 1
    if (L.key !== key && time - L.when > 0.5) return 1
    // scrolled back: at once. Leaves ageing: within a few days of the year, but a fast scroll
    // doesn't repaint for that more than three times a second
    // (the close view's layers cost more to repaint and show their age less: a twig stamped lime
    // stays lime a little longer, and the blur behind takes its new leaves a few at a time)
    if (t < L.settled - 0.02 || (t - L.t > (i >= 3 ? 14 : 6) && time - L.when > (i >= 2 ? 0.7 : 0.3))) return 1
    // (pulling back, the crown is repainted every 30% of zoom, not every 15%: it is fading in, and a
    // repaint every few frames is what makes a pull-back stutter)
    if (Math.abs(S / L.S - 1) > (pulling && i < 2 ? 0.3 : 0.15) || L.overflow) return 1
    // (a layer cut at the screen's edge would show its cut: next. Pulling back, the crown's layers
    // reach a third of a screen past every edge, so that is no sooner than the 30% of zoom above)
    if (L.open && !covers(L, S, v, W, H)) return 1
    for (let j = 0; j < m.limbs.length; j++) if (Math.abs(lamNow[j] - L.lam[j]) > 0.03) return 1
    return 0
  })
  const full = need.map((n) => n === 2)
  // one repaint at a time, and no more often than every third frame (every sixth when frames run
  // long; pulling back, one a frame, still one at a time: the zoom outruns a slower pace)
  if (!full.includes(true) && frameNo - lastFull >= (pulling ? 1 : quality >= 0.99 ? 3 : 6)) {
    let pick = -1
    for (let i = 0; i < 5; i++) if (need[i] && (pick < 0 || layers[i]!.frame < layers[pick]!.frame)) pick = i
    if (pick >= 0) full[pick] = true
  }
  if (full.includes(true)) lastFull = frameNo

  // wood colours for today
  const warm = mixc([255, 190, 130], [255, 255, 255], 1 - pal.dusk * 0.6)
  // (each kind of tree has its own bark: model.ts LOOKS)
  const bk = m.style.bark
  let body = mixc((bk?.body ?? [112, 80, 56]) as [number, number, number], [42, 32, 50], dim)
  let shadow = mixc((bk?.shadow ?? [50, 34, 28]) as [number, number, number], [22, 18, 34], dim)
  let light = mixc(mixc((bk?.light ?? [182, 140, 98]) as [number, number, number], warm, 0.25), [74, 60, 84], dim * 0.7)
  body = mixc(body, pal.horizon, 0.07); shadow = mixc(shadow, pal.top, 0.08)
  if (wth.snow > 0) { body = mixc(body, [196, 202, 214], wth.snow * 0.18); light = mixc(light, [236, 240, 248], wth.snow * 0.3) }
  // wet bark is dark with a cool sheen; in fog it fades; in a dry spell it bakes pale
  if (wth.rain > 0) { body = mixc(body, [44, 38, 44], wth.rain * 0.5); shadow = mixc(shadow, [14, 14, 24], wth.rain * 0.4); light = mixc(light, [150, 164, 184], wth.rain * 0.45) }
  if (wth.fog > 0) { body = mixc(body, [150, 150, 152], wth.fog * 0.42); shadow = mixc(shadow, [112, 114, 120], wth.fog * 0.42); light = mixc(light, [198, 198, 198], wth.fog * 0.42) }
  if (wth.dry > 0) { body = mixc(body, [156, 126, 88], wth.dry * 0.32); light = mixc(light, [236, 206, 150], wth.dry * 0.4) }
  const inner = mixc(body, shadow, 0.35)

  // how much of each week has grown in, as commits: that flow is what thickens the wood below it
  // (wood thickens more slowly than leaves open: a big week swells its branch over the weeks after)
  const U = m.units, flow = new Float32Array(U.length)
  const lag = Math.min(16, (m.end - m.start) * 0.05)
  let all = 0
  for (let i = 0; i < U.length; i++) { const u = U[i]; flow[i] = u.commits * smooth((t - u.t0) / (u.grow * 1.5 + lag)); all += flow[i] }
  const k = m.style.trunkR / Math.sqrt(m.total)
  const RMIN = 0.0016
  const base = new Float32Array(m.branches.length)
  // per branch: the last point drawn of it, if it is cut short there up close (-1: drawn whole)
  const cutAt = new Int16Array(m.branches.length).fill(-1)
  const bs = m.branches
  // the trunk carries everything that grows above each point of it, plus a share for its own leader
  const trunk = bs[0], NT = trunk.xs.length
  const above = new Float32Array(NT)
  for (let bi = 1; bi < bs.length; bi++) {
    const b = bs[bi]
    if (b.kind !== 1 || b.parent !== 0) continue
    let fl = 0
    for (let i = b.u0; i < b.u1; i++) fl += flow[i]
    above[b.at] += fl
  }
  if (trunkR.length < NT) trunkR = new Float32Array(NT)
  const TR = trunkR
  const sapR = m.style.trunkR * (0.14 + 0.5 * m.sapling.size)
  /** How much of a sapling it still is (1 on the first day, 0 once a few percent of the year has grown). */
  const sap = 1 - smooth(Math.sqrt(all / Math.max(1, m.total) / 0.045))
  const zFork = m.trunkAt(m.end)
  {
    // (While the tree is climbing, its leader is the trunk of the years to come, and stout. As the
    // trunk nears the height where its last limb leaves, there is less and less to come: at the
    // top it is one shoot among the others, and the trunk has given itself away into its limbs.)
    let acc = all * (m.limbs.length > 1 ? 0.045 + 0.135 * smooth((zFork - m.trunkAt(t)) / 0.3) : 0.18)
    for (let i = NT - 1; i >= 0; i--) { acc += above[i]; TR[i] = Math.max(sapR * (1 - 0.5 * i / NT), k * Math.sqrt(acc)) }
    // smooth the steps where limbs leave
    for (let pass = 0; pass < 3; pass++) for (let i = 1; i < NT - 1; i++) TR[i] = Math.max(TR[i + 1], (TR[i - 1] + TR[i] * 2 + TR[i + 1]) / 4)
    for (let i = 0; i < NT; i++) TR[i] *= trunk.taper[i]
    // (pulled back, a willow's trunk swells again toward its top: the knuckle its limbs fork from, not a stake)
    if (m.style.kind === 'willow' && m.limbs.length > 1 && farA > 0) {
      let iA = 0
      while (iA < NT - 1 && trunk.ys[iA] < m.style.zA) iA++
      const zt = trunk.ys[NT - 1], r0 = TR[iA]
      for (let i = iA + 1; i < NT; i++) TR[i] += (Math.max(TR[i], r0 * (0.86 + 0.24 * smooth((trunk.ys[i] - trunk.ys[iA]) / Math.max(0.01, zt - trunk.ys[iA])))) - TR[i]) * farA
    }
    // (above the last limb the leader is a shoot thinning to a fine tip, not a pipe with a cut end)
    const zTip = trunk.ys[NT - 1]
    if (m.limbs.length > 1 && m.style.droop < 0.6 && m.style.kind !== 'evergreen' && zTip > zFork + 0.01) for (let i = 0; i < NT; i++) TR[i] *= 1 - 0.72 * smooth((trunk.ys[i] - zFork) / (zTip - zFork))
    // (and a sapling tapers all the way up, from a foot that holds it to the shoot at its tip: below its
    // leading shoot it was as stout at the top as at the foot, a pole with a tuft on it)
    if (sap > 0.001) {
      const zt = Math.max(0.02, m.tipAt(t))
      for (let i = 0; i < NT; i++) TR[i] *= 1 - sap * 0.68 * Math.pow(clamp01(trunk.ys[i] / zt), 0.8)
    }
  }
  // Up close the wood is the picture. The trunk where the camera looks is always the same share of
  // the screen (thinner while the tree is a sapling); wood stouter than that is drawn a little less
  // stout than it measures and thinner wood a little more, so the trunk runs through the frame as a
  // trunk and limbs read as limbs; twigs stay twigs.
  let girthOf = (r: number) => r * thick
  let refPx = TR[0] * thick
  if (nearSet && nearA > 0) {
    // (measured a little below the newest limb's join, where the trunk is still the trunk)
    const ye = Math.max(0, Math.min(o.near!.eye(t), m.trunkAt(t) - 0.04))
    let j = 0
    while (j < NT - 2 && trunk.ys[j + 1] < ye) j++
    const fe = clamp01((ye - trunk.ys[j]) / Math.max(1e-6, trunk.ys[j + 1] - trunk.ys[j]))
    const TRe = Math.max(1e-5, TR[j] + (TR[j + 1] - TR[j]) * fe)
    // (and thinner as the climb nears the top of the tree, where the trunk is giving itself away into its limbs)
    const top = 0.54 + 0.46 * smooth((m.tipAt(m.end) - ye) / 0.45)
    // (a sapling is slender: a stem, not a post)
    const Rpx = o.near!.trunk * (0.3 + 0.7 * smooth(Math.sqrt(all / m.total / 0.045))) * (0.4 + 0.6 * ease) * (m.limbs.length > 1 ? top : 1) * (1 - 0.35 * sap)
    const lo = Math.pow(0.3, 0.75)
    // (a spruce's close-up trunk goes with its close-up boughs, not after them: left stout, it stood
    // in the far cone as a see-through pole)
    const wN = m.style.kind === 'evergreen' ? smooth((nearA - 0.55) / 0.45) : nearA
    girthOf = (r: number) => {
      const q = r / TRe, far = r * thick
      // (a sapling's own taper is kept: squeezed, its foot was hardly wider than its top)
      const nr = Rpx * (q >= 1 ? Math.pow(q, 0.5 + 0.35 * sap) : q >= 0.3 ? Math.pow(q, 0.75) : lo * Math.pow(q / 0.3, 1.15))
      return far + (nr - far) * wN
    }
    refPx += (Math.max(Rpx, o.near!.trunk * 0.5) - refPx) * wN
  }

  // the trunk's contact with the ground
  {
    const r0 = girthOf(TR[0])
    const sx = bx0, sy = by0
    const sh = g.createRadialGradient(sx, sy, 0, sx, sy, r0 * 4 + 6)
    sh.addColorStop(0, `rgba(25,20,18,${0.35 * (1 - snow * 0.5)})`); sh.addColorStop(1, 'rgba(25,20,18,0)')
    g.save(); g.translate(sx, sy); g.scale(1, 0.3); g.translate(-sx, -sy)
    g.fillStyle = sh; g.beginPath(); g.arc(sx, sy, r0 * 4 + 6, 0, Math.PI * 2); g.fill()
    g.restore()
  }

  // The wood. Thin wood is three batched layers (a dark silhouette, the body, the lit edge); wood
  // thick enough to see is kept (wood.ts) and painted a branch at a time (bark.ts).
  // Limbs reaching away from us go behind the trunk, the rest in front of it.
  const snowOn = wth.snow > 0.3 ? wth.snow : 0
  const back = woodSet(snowOn), front = woodSet(snowOn), pTrunk = new Path2D(), pStem = new Path2D(), pLimbsB = new Path2D(), pLimbsF = new Path2D()
  let trunkTopX = bx0, trunkTopY = by0, nT = 0
  resetWood()
  barkLook({ shadow, body, light, lx, ly, dim: pal.dusk * 0.5, ref: refPx, quality, W, H, marks: m.style.bark?.marks })
  // (up close, a week's branch whose leaves are all too crowded to draw isn't drawn either: no bare sticks)
  // (pulling back they grow out again, to their whole length, as the close view fades: all at once in
  // one frame, dozens of twigs and a limb's far half would spring out of the crown)
  const prune = nearSet ? smooth((nearA - 0.3) / 0.45) : 0
  const bare = nearSet && prune > 0.001 ? nearSet.keep : null, upto = bare ? nearSet!.upto : null
  const leadPx = Math.max(0.02, m.leadAt(t)) * S
  const willowR = m.style.kind === 'willow' && m.limbs.length > 1 ? willowReach(m) : null
  tips.length = 0; crotches.length = 0
  // (the wood under what the story is showing (a bird's perch, a critter's branch) is painted as bark at every level of
  // detail: on a slow machine's lower level it was a flat tone, so there was no wood there for the bird to stand on, and
  // the Birds moment showed an empty branch)
  const held = new Set<number>()
  for (const k of [...m.birds, ...m.critters] as { ab?: number }[]) if (k.ab !== undefined && k.ab >= 0 && pinned(k)) held.add(k.ab)
  for (let bi = 0; bi < bs.length; bi++) {
    const b = bs[bi]
    // base radius from the commits flowing through it; never more than a share of the wood it grows from
    let r: number
    if (b.kind === 0) r = TR[0]
    else if (b.kind === 4) r = TR[0] * 0.5 * Math.sqrt(b.share / 0.2) * (m.style.kind === 'willow' ? 1.2 : 1)
    else {
      let fl = 0
      for (let i = b.u0; i < b.u1; i++) fl += flow[i]
      r = Math.max(RMIN, k * Math.sqrt(fl * b.share))
      // (the highest limb is nearly the equal of the leading shoot beside it: the trunk forks there)
      r = Math.min(r, b.parent === 0 ? TR[b.at] * (0.42 + 0.36 * smooth((trunk.ys[b.at] - zFork + 0.12) / 0.12)) : base[b.parent] * bs[b.parent].taper[b.at] * 0.45)
      // (up close a spruce's boughs are slender inside their needles: coniferNear.ts)
      if (m.style.kind === 'evergreen' && b.kind <= 2) r *= 1 - 0.75 * Math.min(1, nearA * 1.8)
    }
    base[bi] = r
    // (pulled back, a willow's limbs, shoots and twigs are inside its curtains: behind all of them)
    const isBack = b.z < -0.2 || (b.kind >= 1 && b.kind !== 4 && farA > 0.5 && m.style.kind === 'willow')
    // how far it has grown
    // (up close a branch stops where the last thing drawn grows from it: past that it would be a bare stick;
    // and a week's branch with nothing drawn on it isn't drawn at all)
    const len = b.xs.length
    let cap = len - 1
    if (upto && b.kind >= 1 && b.kind <= 3) cap = Math.min(len - 1, Math.max(1, upto[bi]))
    if (bare && b.kind >= 2 && !bare[bi]) cap = 0
    if (cap < len - 1) cap += (len - 1 - cap) * (1 - prune)
    // (pulled back, a willow's wood stops inside its curtains: willow.ts)
    if (willowR && farA > 0) cap = Math.min(cap, len - 1 + (willowR[bi] - len + 1) * farA)
    if (cap < 0.05) continue
    if (t < b.ts[0]) continue
    let endT = 0
    while (endT < len - 1 && b.ts[endT + 1] <= t) endT++
    let frT = 0
    if (endT < len - 1) { const d = b.ts[endT + 1] - b.ts[endT]; frT = d > 0 ? clamp01((t - b.ts[endT]) / d) : 1 }
    const pos = Math.min(endT + frT, cap)
    const end = Math.min(len - 1, Math.floor(pos))
    let fr = end < len - 1 ? pos - end : 0
    const n = Math.min(len, end + 2)
    // (cut short like that, it is the stalk of the twig that grows on from its end: slender, narrowing all the way)
    // (a limb cut short so is the same: never a sawn-off stump in the air)
    const cut = b.kind >= 1 && cap < len - 1 - 1e-6
    if (cut) cutAt[bi] = Math.round(cap)
    const growing = endT + frT < cap - 1e-6
    let cnt = 0
    if (PX.length < n + 8) { PX = new Float32Array(n + 12); PY = new Float32Array(n + 12); PR = new Float32Array(n + 12); DL = new Float32Array(n + 12) }
    const lb = b.limb >= 0 ? m.limbs[b.limb] : null, lk = lb ? lamNow[b.limb] : 1
    const ax = lb ? lb.ax : 0, ay = lb ? lb.ay : 0
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    const put = (x: number, y: number, rr: number) => {
      const px = X(x, y), py = Y(y)
      PX[cnt] = px; PY[cnt] = py; PR[cnt] = girthOf(rr); cnt++
      if (px < x0) x0 = px
      if (px > x1) x1 = px
      if (py < y0) y0 = py
      if (py > y1) y1 = py
    }
    for (let i = 0; i <= end; i++) put(ax + (b.xs[i] - ax) * lk, ay + (b.ys[i] - ay) * lk, b.kind === 0 ? TR[i] : r * b.taper[i])
    if ((growing || cut) && fr > 0.002 && end < len - 1) {
      const xx = b.xs[end] + (b.xs[end + 1] - b.xs[end]) * fr, yy = b.ys[end] + (b.ys[end + 1] - b.ys[end]) * fr
      put(ax + (xx - ax) * lk, ay + (yy - ay) * lk, b.kind === 0 ? TR[end] + (TR[end + 1] - TR[end]) * fr : r * (b.taper[end] + (b.taper[end + 1] - b.taper[end]) * fr))
    } else fr = 0
    if (cnt < 2) continue
    // (nothing of it on screen or near it: only the trunk is needed whatever)
    const pad = 180 + PR[0] * 2
    if (b.kind !== 0 && (x1 < -pad || x0 > W + pad || y1 < -pad || y0 > H + pad)) continue
    // how far each point is from the end, along the wood
    DL[cnt - 1] = 0
    for (let i = cnt - 2; i >= 0; i--) DL[i] = DL[i + 1] + Math.hypot(PX[i + 1] - PX[i], PY[i + 1] - PY[i])
    const total = DL[0]
    if (b.kind === 0) {
      // the trunk's leading shoot: a long taper from the newest limb up to its tip
      // (most of it near the top: below that it is nearly as stout as the trunk it rises from)
      // (slender at the top like a shoot, filling out below: never a cone)
      // (and never stout for its length: when the limbs have caught up with it and it is short, it is
      // an arm of the fork at the top, not a horn. The cap eases in just below the join.)
      const cap = leadPx * 0.085 + 2
      // (pulled back, a willow's trunk runs up into no shoot: it ends in the round crotch its limbs fork from)
      const wk = m.style.kind === 'willow' && m.limbs.length > 1 ? farA : 0
      for (let i = 0; i < cnt; i++) {
        const f = clamp01(DL[i] / leadPx), p0 = PR[i]
        let pr = p0 * (0.06 + 0.94 * Math.pow(smooth(f / 0.9), 1.2))
        const slim = cap * (0.1 + 0.9 * Math.pow(Math.min(1.3, DL[i] / leadPx), 0.8))
        if (pr > slim) pr += (slim - pr) * smooth((leadPx * 1.3 - DL[i]) / (leadPx * 0.42))
        if (wk) pr += (p0 * (0.78 + 0.22 * smooth(f / 0.9)) - pr) * wk
        PR[i] = pr
      }
    } else if (b.kind !== 4) {
      // a growing branch is a shoot: it narrows over a long stretch to its tip. A finished one rounds off.
      // (and it is never stout for its length: a young limb is a slender shoot that fills out as it lengthens)
      const slim = Math.min(1, (total * (cut ? 0.06 : 0.085) + 1.5) / Math.max(0.01, PR[0]))
      // (cut short, it keeps half its width to the end, where the twig it carries takes over at about
      // that width: narrowing to a sliver first, then the twig, reads as a step, or a spear)
      // (a finished twig narrows all along it, to a fine end: one as thick at its tip as at its foot is a chopstick)
      const twig = b.kind >= 2 && !cut
      const growK = cut ? 0 : smooth((cap - (endT + frT)) / Math.max(0.5, Math.min(1.5, cap * 0.3)))
      const lpGrow = Math.min(total * 0.6, PR[0] * slim * 14)
      const lpDone = twig ? total * 0.85 : Math.min(total * 0.3, PR[cnt - 1] * slim * 6)
      const Lp = (cut ? total * 0.7 : lpDone + (lpGrow - lpDone) * growK) + 1
      const lowDone = twig ? 0.24 : 0.34
      const low = cut ? 0.58 : b.kind === 1 ? 0.46 : lowDone + (0.32 - lowDone) * growK
      for (let i = 0; i < cnt; i++) PR[i] *= slim * (low + (1 - low) * Math.pow(clamp01(DL[i] / Lp), 0.75))
      // and it swells where it leaves the wood it grows from: a collar, not a stick pushed into a hole
      const pr = girthOf(b.parent === 0 ? TR[b.at] : base[b.parent] * bs[b.parent].taper[b.at])
      // (where the wood it grows from stops at it, it is that wood going on: no collar there, one tube)
      const goesOn = b.parent > 0 && cutAt[b.parent] >= 0 && b.at >= cutAt[b.parent] - 1
      // (a twig's is its own: a third wider than it, over a few of its widths; one the size of the bough it
      // grows from made every twig a thorn)
      const small = b.kind >= 2 && b.parent !== 0
      // (a willow's limb going away behind its trunk swells less there: its collar stood out past the trunk's edge as a pale flap)
      // (and a willow's limbs not at all: up close on a phone their collars at the fork still stood out as pale flaps)
      const reach = small ? Math.min(pr * 1.6, PR[0] * 4) : pr * (b.parent === 0 ? 2.7 : 2.2), amt = m.style.kind === 'willow' && b.kind === 1 ? 0 : b.parent === 0 ? (isBack && m.style.kind === 'willow' ? 0.3 : 1) : goesOn ? 0 : cut ? 0.25 : small ? 0.3 : 0.5
      for (let i = 0; i < cnt; i++) { const d = total - DL[i]; if (d > reach) break; const u = 1 - d / reach; PR[i] *= 1 + amt * u * u }
    }
    // it ends in a bud, not a cut: a growing one in a pointed bud, a finished one rounded off
    // (a needle there, with no leaves on it, reads as a thorn)
    if (b.kind !== 4) {
      const dx = PX[cnt - 1] - PX[cnt - 2], dy = PY[cnt - 1] - PY[cnt - 2], l = Math.hypot(dx, dy) || 1, rt = PR[cnt - 1]
      // (only a shoot thick enough to hold a bud gets the pointed one: on a hair-thin twig, or the
      // stalk of a twig cut short up close, a point is a thorn)
      const sharp = growing && !cut && b.kind === 2 && rt > 1.6
      if (sharp) {
        PX[cnt] = PX[cnt - 1] + (dx / l) * rt * 1.2; PY[cnt] = PY[cnt - 1] + (dy / l) * rt * 1.2; PR[cnt] = rt * 0.7; cnt++
        PX[cnt] = PX[cnt - 2] + (dx / l) * rt * 1.9; PY[cnt] = PY[cnt - 2] + (dy / l) * rt * 1.9; PR[cnt] = rt * 0.16; cnt++
      } else {
        // a finished end is a dome (a flat end reads as a sawn plank)
        const ex = PX[cnt - 1], ey = PY[cnt - 1]
        for (const [u, w] of [[0.45, 0.89], [0.75, 0.66], [0.93, 0.34]]) { PX[cnt] = ex + (dx / l) * rt * u; PY[cnt] = ey + (dy / l) * rt * u; PR[cnt] = rt * w; cnt++ }
      }
      if (growing && b.kind <= 2 && nearA > 0.5) {
        const rem = smooth((cap - (endT + frT)) / Math.max(0.5, Math.min(1.6, cap * 0.35)))
        const tipK = rem * smooth((rt - 0.65) / 0.8)
        if (tipK > 0.03) tips.push(PX[cnt - 1], PY[cnt - 1], Math.atan2(dy, dx), rt, bi, tipK)
      }
    }
    // smooth curves: more points where the piece is long on screen
    let seg = 0
    for (let i = 1; i < cnt - (b.kind !== 4 ? 2 : 0); i++) seg = Math.max(seg, DL[i - 1] - DL[i])
    let maxR = 0
    for (let i = 0; i < cnt; i++) if (PR[i] > maxR) maxR = PR[i]
    // (a thin twig gets its curve too: drawn in two straight pieces it bends like wire)
    const sub = Math.max(1, Math.min(maxR < 2 ? 4 : 6, Math.ceil(seg / 12)))
    // and its foot is rounded too, inside the wood it grows from: where that wood stops at it, a
    // flat-cut foot sticks out beside the other's end like a pipe fitting
    // (thick wood is painted a branch at a time, the newest first, so there the end of the wood it
    // grows from is painted over its foot anyway; its bark is laid along the model's points, so no extra points there)
    const thick = maxR >= (quality >= 0.5 ? BARK_MIN + (1 - quality) * 3 : 15) || (held.has(bi) && maxR >= BARK_MIN)
    if (!thick && b.kind >= 1 && b.kind <= 3 && cnt >= 2) {
      const dx = PX[1] - PX[0], dy = PY[1] - PY[0], l = Math.hypot(dx, dy) || 1, r0 = PR[0]
      for (let i = cnt - 1; i >= 0; i--) { PX[i + 3] = PX[i]; PY[i + 3] = PY[i]; PR[i + 3] = PR[i] }
      const sx = PX[3], sy = PY[3]
      for (const [j, u, w] of [[0, 0.93, 0.34], [1, 0.75, 0.66], [2, 0.45, 0.89]]) { PX[j] = sx - (dx / l) * r0 * u; PY[j] = sy - (dy / l) * r0 * u; PR[j] = r0 * w }
      cnt += 3
    }
    cnt = refine(cnt, sub)
    if (b.kind === 0) {
      trunkTopX = PX[cnt - 1]; trunkTopY = PY[cnt - 1]
      if (TX.length < cnt) { TX = new Float32Array(cnt + 8); TY = new Float32Array(cnt + 8); TW = new Float32Array(cnt + 8) }
      for (let i = 0; i < cnt; i++) { TX[i] = PX[i]; TY[i] = PY[i]; TW[i] = PR[i] }
      nT = cnt
    }
    // the trunk and its roots are painted as one shaded column (below); branches are tubes
    if (b.kind === 0 || b.kind === 4) {
      tubeOutline(pTrunk, cnt, 1); if (b.kind === 0) tubeOutline(pStem, cnt, 1)
      keepWood(bi, cnt, 0, 1, PX, PY, PR, sub, end + fr)
      continue
    }
    // the part of a branch inside its parent gets no shading of its own
    let skip = 0
    if (b.parent === 0) {
      while (skip < cnt - 2 && nT > 1 && PY[skip] > TY[nT - 1]) {
        let j = 0
        while (j < nT - 1 && TY[j + 1] > PY[skip]) j++
        if (Math.abs(PX[skip] - TX[j]) > TW[j] * 0.92) break
        skip++
      }
    } else {
      const pr = girthOf(base[b.parent] * bs[b.parent].taper[b.at])
      while (skip < cnt - 2 && Math.hypot(PX[skip] - PX[0], PY[skip] - PY[0]) < pr * 1.05) skip++
    }
    const w = isBack ? back : front
    // (on a machine that is falling behind, only the thickest limbs: the rest are flat tones)
    if (thick) {
      // A limb comes out from behind the wood it grows from (that wood is painted after it), swelling
      // into its collar as it nears it, and shaded where the two meet.
      const ki = KEPT.length
      keepWood(bi, cnt, 0, isBack ? 0 : 2, PX, PY, PR, sub, end + fr, 0)
      if (!isBack) tubeOutline(pTrunk, cnt, 1, b.parent === 0 ? skip : 0)
      tubeOutline(isBack ? pLimbsB : pLimbsF, cnt, 1, 0)
      if (skip < cnt - 1) {
        // (a limb on our side grows out of the trunk's face: where its middle is half way out to the
        // trunk's edge its bark begins to show through the trunk's, see feet below)
        let foot = -1
        if (!isBack && b.parent === 0 && nT > 1) {
          foot = 0
          while (foot < skip) {
            let j = 0
            while (j < nT - 1 && TY[j + 1] > PY[foot]) j++
            if (Math.abs(PX[foot] - TX[j]) > TW[j] * 0.45) break
            foot++
          }
        }
        const [nx, ny] = normal(skip, cnt)
        crotches.push(PX[skip], PY[skip], PR[skip], isBack ? 0 : 2, ki, foot, skip, nx, ny)
      }
      if (w.snow) band(w.snow, cnt, 0, -1, 1.1, 0.5, true, skip)
      continue
    }
    // a limb in front of the trunk comes out of its bark rather than being drawn across it
    addTube(b, cnt, w.shadow, b.kind >= 2 ? w.inner : w.body, w.light, w.snow, lx, ly, skip)
  }
  /** Paint the thick wood of one group (and, of the trunk's group, only the roots or only the trunk).
   *  The newest first: a branch starts under the wood it grows from, so it comes out from behind it. */
  const paintThick = (group: number, kind = -1) => {
    for (let i = KEPT.length - KS; i >= 0; i -= KS) {
      if (KEPT[i + 4] !== group || (kind >= 0 && bs[KEPT[i]].kind !== kind)) continue
      paintBark(g, m, KEPT[i], WX, WY, WR, KEPT[i + 1], KEPT[i + 2], KEPT[i + 3], KEPT[i + 5], KEPT[i + 6], KEPT[i + 7])
    }
  }
  /** The shade where each thick limb of a group meets the wood it grows from: on the limb, deepest at the join. */
  const shadeFeet = (group: number) => {
    let any = false
    for (let i = 0; i < crotches.length; i += CS) {
      if (crotches[i + 3] !== group || crotches[i + 5] >= 0) continue
      if (!any) { g.save(); g.clip(group ? pLimbsF : pLimbsB); any = true }
      const x = crotches[i], y = crotches[i + 1], rr = crotches[i + 2] * 2.6 + 5
      const gr = g.createRadialGradient(x, y, 0, x, y, rr)
      gr.addColorStop(0, `rgba(30,18,40,${0.62 * (1 - dim * 0.4)})`); gr.addColorStop(0.45, `rgba(30,18,40,${0.3 * (1 - dim * 0.4)})`); gr.addColorStop(1, 'rgba(30,18,40,0)')
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill()
    }
    if (any) g.restore()
  }
  /**
   * A limb on our side of the trunk is painted under it and so far only comes out from behind its
   * edge. Here its foot is painted again over the trunk, its bark fading in from where it leaves
   * the trunk's face, with the shade it throws on the trunk below it and in the corners where the
   * two meet: so it grows out of the trunk, and the trunk's edge doesn't cut across it.
   */
  const feet = () => {
    const sh = 1 - dim * 0.4
    const footLook = `${shadow.map(Math.round)}|${body.map(Math.round)}|${light.map(Math.round)}|${(pal.dusk * 0.5).toFixed(2)}|${lx.toFixed(2)}|${ly.toFixed(2)}|${refPx.toFixed(1)}|${quality}|${dev}`
    for (let i = 0; i < crotches.length; i += CS) {
      const foot = crotches[i + 5]
      if (foot < 0) continue
      const x = crotches[i], y = crotches[i + 1], r = crotches[i + 2], ki = crotches[i + 4], skip = crotches[i + 6]
      let nx = crotches[i + 7], ny = crotches[i + 8]
      if (ny < 0) { nx = -nx; ny = -ny }
      const o = KEPT[ki + 1], n = KEPT[ki + 2], fx = WX[o + foot], fy = WY[o + foot]
      // its shadow on the trunk's face, under where it leaves and away from the sun
      g.save(); g.clip(pStem)
      const cx = (fx + x) / 2 - lx * r * 0.5, cy = (fy + y) / 2 + r * 0.7, cr0 = r * 2.3 + 4
      const cs = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, cr0)
      cs.addColorStop(0, `rgba(28,16,40,${0.36 * sh})`); cs.addColorStop(0.5, `rgba(28,16,40,${0.17 * sh})`); cs.addColorStop(1, 'rgba(28,16,40,0)')
      g.fillStyle = cs; g.beginPath(); g.arc(cx, cy, cr0, 0, Math.PI * 2); g.fill()
      g.restore()
      // the foot, painted aside and faded in along the limb (bark, furrows and all), then laid over the trunk
      // (kept from frame to frame while the limb's shape on screen and the light hold: the camera only moves it)
      const to = Math.min(n - 1, skip + 3)
      if (to > foot && typeof document !== 'undefined') {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
        for (let j = foot; j <= to; j++) { const q = o + j, pr = WR[q] + 3; x0 = Math.min(x0, WX[q] - pr); x1 = Math.max(x1, WX[q] + pr); y0 = Math.min(y0, WY[q] - pr); y1 = Math.max(y1, WY[q] + pr) }
        x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.ceil(x1); y1 = Math.ceil(y1)
        const bi = KEPT[ki], len = (to - foot + 1) * 3
        let F = FEET.get(bi)
        let same = !!F && F.m === m && F.look === footLook && F.geo.length === len + 1 && F.geo[len] === skip - foot && F.whole
        if (same) for (let j = foot, q = 0; j <= to; j++, q += 3) {
          const p = o + j
          if (Math.abs(WX[p] - fx - F!.geo[q]) > 0.45 || Math.abs(WY[p] - fy - F!.geo[q + 1]) > 0.45 || Math.abs(WR[p] - F!.geo[q + 2]) > 0.3) { same = false; break }
        }
        if (same) { F!.used = frameNo; g.drawImage(F!.cv, 0, 0, F!.cw, F!.ch, fx + F!.ox, fy + F!.oy, F!.cw / dev, F!.ch / dev) }
        else if (x1 > x0 && y1 > y0 && x1 > -8 && x0 < W + 8 && y1 > -8 && y0 < H + 8 && (x1 - x0) * (y1 - y0) < W * H) {
          if (!F) {
            // (a few at a time: the least lately used goes)
            if (FEET.size >= 10) { let old = -1, at = Infinity; for (const [k2, f2] of FEET) if (f2.used < at) { at = f2.used; old = k2 } FEET.delete(old) }
            F = { cv: document.createElement('canvas'), m, look: '', geo: new Float32Array(0), ox: 0, oy: 0, cw: 0, ch: 0, used: 0, whole: false }
            FEET.set(bi, F)
          }
          const footCv = F.cv
          const cw = Math.ceil((x1 - x0) * dev), ch = Math.ceil((y1 - y0) * dev)
          if (footCv.width < cw || footCv.height < ch) { footCv.width = Math.max(footCv.width, cw + 32); footCv.height = Math.max(footCv.height, ch + 32) }
          if (F.geo.length !== len + 1) F.geo = new Float32Array(len + 1)
          for (let j = foot, q = 0; j <= to; j++, q += 3) { const p = o + j; F.geo[q] = WX[p] - fx; F.geo[q + 1] = WY[p] - fy; F.geo[q + 2] = WR[p] }
          F.geo[len] = skip - foot
          Object.assign(F, { m, look: footLook, ox: x0 - fx, oy: y0 - fy, cw, ch, used: frameNo, whole: x0 >= 0 && y0 >= 0 && x1 <= W && y1 <= H })
          const fg = footCv.getContext('2d')!
          fg.setTransform(1, 0, 0, 1, 0, 0); fg.globalCompositeOperation = 'source-over'; fg.globalAlpha = 1
          fg.clearRect(0, 0, cw + 2, ch + 2)
          fg.setTransform(dev, 0, 0, dev, -x0 * dev, -y0 * dev)
          paintBark(fg, m, KEPT[ki], WX, WY, WR, o, to + 1, foot, KEPT[ki + 5], KEPT[ki + 6], 0)
          fg.globalCompositeOperation = 'destination-in'
          // (and past the trunk's edge it fades out again over the limb's own bark, which is there
          // under it: so neither end of it is an edge, and no seam crosses the limb where it stops)
          const ex = WX[o + skip], ey = WY[o + skip], tx = WX[o + to], ty = WY[o + to]
          const gr = fg.createLinearGradient(fx, fy, tx, ty)
          const L2 = (tx - fx) ** 2 + (ty - fy) ** 2 || 1, sk = Math.max(0.2, Math.min(0.85, ((ex - fx) * (tx - fx) + (ey - fy) * (ty - fy)) / L2))
          gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(sk * 0.35, 'rgba(0,0,0,.09)'); gr.addColorStop(sk * 0.72, 'rgba(0,0,0,.7)'); gr.addColorStop(sk, 'rgba(0,0,0,1)')
          gr.addColorStop(sk + (1 - sk) * 0.25, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
          fg.fillStyle = gr; fg.fillRect(x0, y0, x1 - x0, y1 - y0)
          fg.globalCompositeOperation = 'source-over'
          g.drawImage(footCv, 0, 0, cw, ch, x0, y0, cw / dev, ch / dev)
        }
      }
      // the corners: deep under the limb, lighter above it
      g.save(); g.clip(pTrunk)
      for (const [side, a, k] of [[1, 0.46, 1.5], [-1, 0.22, 1.0]] as const) {
        const px = x + nx * side * r * 0.95, py = y + ny * side * r * 0.95, rr = r * k + 3
        const gr = g.createRadialGradient(px, py, 0, px, py, rr)
        gr.addColorStop(0, `rgba(28,16,40,${a * sh})`); gr.addColorStop(0.5, `rgba(28,16,40,${a * 0.42 * sh})`); gr.addColorStop(1, 'rgba(28,16,40,0)')
        g.fillStyle = gr; g.beginPath(); g.arc(px, py, rr, 0, Math.PI * 2); g.fill()
      }
      g.restore()
    }
  }
  const paintWood = (g: CanvasRenderingContext2D, w: WoodSet, rim = true) => {
    if (rim) { g.fillStyle = rgb(shadow); g.fill(w.shadow) }
    g.fillStyle = rgb(inner); g.fill(w.inner)
    g.fillStyle = rgb(body); g.fill(w.body)
    g.fillStyle = rgb(light, 0.85); g.fill(w.light)
    if (w === back) { paintThick(0); shadeFeet(0) }
    if (w.snow) { g.fillStyle = `rgba(244,248,255,${Math.min(1, 0.55 + 0.6 * snowOn)})`; g.fill(w.snow) }
  }

  // back to front: the far side of the crown, the limbs behind the trunk, the shaded leaves,
  // the trunk, the limbs in front of it, then the lit leaves
  const screen = { x0: 0, y0: 0, x1: W, y1: H, mark: false, over: false }
  const leavesOf = (lg: CanvasRenderingContext2D, layer: 0 | 1 | 2, XX: typeof X, YY: typeof Y, lk: number, tm: number, from: number, to: number, box: Box) =>
    drawLeaves(lg, m, t, st, lk, XX, YY, tint, sunR, tm, still, quality, snow, layer, from, to, box, popDur)
  const sway = { S, x0: v.x0, gy: v.gy, wx }
  /** Bring layer i up to date: repaint it whole, or stamp on the leaves that have finished opening. */
  const layer = (i: 0 | 1 | 2 | 3 | 4) => {
    const kinds: (0 | 1 | 2)[] = i === 0 ? [0, 1] : [2]
    const settle = t - popDur
    // (the deep layer holds clumps a twig's size and more: its "leafK" is that radius in pixels)
    const lk = i === 2 ? sprayR * 1.3 : leafK
    const into = (lg: CanvasRenderingContext2D, XX: typeof X, YY: typeof Y, k: number, from: number, box: Box) => {
      if (i === 2) (m.style.kind === 'willow' ? drawWillowDeep : drawDeep)(lg, m, t, st, k, XX, YY, tint, sunR, from, settle, box)
      else if (i >= 3) drawSprays(lg, { ...sprays!, X: XX, Y: YY, time: 0, still: true, gust: 0, alpha: 1, from, to: settle, box }, i === 3 ? notFront : inFront)
      else for (const kd of kinds) leavesOf(lg, kd, XX, YY, k, 0, from, settle, box)
    }
    if (full[i]) {
      const L = layerFor(i, m, t, key, S, v, kWant[i], X0, Y, i === 2 ? (lk / clumpR(m)) * 1.2 : i >= 3 ? (sprayR * 2.2) / (clumpR(m) * 1.5) : leafK, W, H, Math.max(2, (m.end - m.start) * 0.05), pulling && i < 2)
      if (!L) return null
      Object.assign(L, { settled: settle, when: time, frame: frameNo, leafK: lk, overflow: false })
      if (L.lam.length < lamNow.length) L.lam = new Float32Array(lamNow.length)
      L.lam.set(lamNow.subarray(0, m.limbs.length))
      into(L.g, X0, Y, lk, -Infinity, L.box())
      // (a willow's curtains run on past a cut: feathered there, so one that comes into view mid pull-back is never a hard edge)
      if (m.style.kind === 'willow' && i < 2 && L.open) { L.g.setTransform(1, 0, 0, 1, 0, 0); feather(L.g, L.cw, L.ch, L.open) }
      return L
    }
    const L = layers[i]
    if (!L || L.m !== m) return null
    // (the deep of the crown takes its new leaves only when it is repainted: it is blurred after every change)
    if (settle > L.settled && i !== 2) {
      const Xc = (x: number, _y: number) => L.vx + x * L.S, Yc = (y: number) => L.gy - y * L.S
      const box = L.box()
      into(L.g, Xc, Yc, L.leafK, L.settled, box)
      if (box.over && i < 2) L.overflow = true
      L.settled = settle
    }
    return L
  }
  // the close view's twigs of leaves, drawn live so every leaf moves on its own
  const sprays: SprayCtx | null = nearSet && nearA > 0.01 ? {
    m, t, st, time, X, Y, lam: lamNow, lx, ly, sunR, tint, leaf: nearLeaf, popDur, gust,
    wood: rgb(mixc(body, shadow, 0.3)), woodLit: rgb(light, 0.7), alpha: m.style.kind === 'willow' ? Math.min(1, nearA * 1.5) : nearA, W, H, quality,
    sun: (1 - pal.dusk * 0.55) * (1 - Math.max(wth.rain, wth.fog) * 0.9) * (1 - wth.snow * 0.5), ox: v.x0, oy: v.gy,
  } : null
  // A twig is in front of the wood if it's on our side of the crown, grows from thin wood (one off
  // the trunk or a limb comes out from behind it), and doesn't hang across the trunk.
  const inFront = (l: Leaf) => {
    // (the leader above the last limb is a shoot like any other: its twigs are on both sides of it)
    const lead = l.ab === 0 && trunk.ys[l.ai] > zFork + 0.015
    if (lead ? l.d < -0.06 : l.d < 0.12 || bs[l.ab].kind < 2) return false
    if (l.y > trunk.ys[0] && l.y < trunk.ys[NT - 1]) {
      let j = 0
      while (j < NT - 2 && trunk.ys[j + 1] < l.y) j++
      const f = clamp01((l.y - trunk.ys[j]) / Math.max(1e-6, trunk.ys[j + 1] - trunk.ys[j]))
      const tx = trunk.xs[j] + (trunk.xs[j + 1] - trunk.xs[j]) * f
      if (Math.abs((l.x - tx) * S) < refPx * 0.72 + sprayR * (lead ? 0.2 : 0.45)) return false
    }
    return true
  }
  const notFront = (l: Leaf) => !inFront(l)
  /** The twigs behind the wood (3) or in front of it (4): the ones that have opened from their layer, the rest live. */
  const twigs = (i: 3 | 4) => {
    if (!sprays) return
    const want = i === 3 ? notFront : inFront
    if (!sprayCache) { drawSprays(g, sprays, want); return }
    const L = layer(i)
    if (L) composite(g, L, sway)
    drawSprays(g, { ...sprays, from: L ? L.settled : -Infinity }, want)
  }
  const now = visible
  // the close view: the soft deep of the crown is behind everything
  if (deepOn) {
    // Depth. Behind the tree is the inside of its own crown, out of focus: a soft mass of the
    // season's colour that fills most of the frame once there is a crown to be inside of, and over
    // it the blurred clumps of the far side, hazed toward the sky so nothing back there competes
    // with what is sharp.
    const dg = o.deep ?? g
    const leafy = clamp01((visible - 30) / 150), fallK = smooth(turnOf(m, st) * 1.6)
    const sunAmt = (1 - pal.dusk * 0.55) * (1 - Math.max(wth.rain, wth.fog) * 0.9) * (1 - wth.snow * 0.5)
    const air = mixc(pal.horizon, pal.top, 0.5).map((c) => Math.round(c / 8) * 8) as [number, number, number]
    if (leafy > 0) {
      // (in autumn it stays cool: dusk blue behind the turning leaves, so they and the wood stand out from it)
      let c = mixc([26, 80, 72], [30, 62, 72], fallK)
      // (lighter than the wood in front of it, and of the sky's own light: depth, not smoke)
      c = mixc(mixc(c, air, 0.24), [30, 28, 58], dim * 0.8)
      // (and it thins as the leaves come down: a December crown's far side is mostly sky)
      const cx = (v.x0 + W / 2) / 2, cy = H * 0.42, rad = Math.hypot(W, H) * 0.62, a = 0.46 * leafy * nearA * (1 - 0.8 * fallOf(m, st))
      const gr = dg.createRadialGradient(cx, cy, rad * 0.12, cx, cy, rad)
      gr.addColorStop(0, rgb(c, a)); gr.addColorStop(0.5, rgb(c, a * 0.82)); gr.addColorStop(1, rgb(c, 0))
      dg.fillStyle = gr; dg.fillRect(0, 0, W, H)
      // and on the sun's side the light finds a way in: a pale glade high up
      // (warm: the sun's own light, the key of the whole picture, as in the painting this was made from)
      const sx = W * (0.5 + 0.36 * (sunR * 2 - 1)), sy = H * 0.12, sr = Math.max(W, H) * 0.62, la = 0.6 * leafy * nearA * sunAmt
      const lg = dg.createRadialGradient(sx, sy, 0, sx, sy, sr)
      lg.addColorStop(0, `rgba(255,244,210,${la})`); lg.addColorStop(0.35, `rgba(252,238,200,${la * 0.55})`); lg.addColorStop(1, 'rgba(248,236,206,0)')
      dg.fillStyle = lg; dg.fillRect(0, 0, W, H)
    }
    const L = layer(2)
    // (a sapling has no far side: a few blurred clumps behind its first leaves would be a smudge)
    // (it leaves first as the camera pulls back: stretched to a wider view its blurred clumps read as flat
    // dark shapes in the sky, and the far view's crown already stands in for it)
    // (and as the leaves come down, so does it: by December the far side of the crown is a few
    // blurred clumps against the sky, not a wall behind a bare tree)
    const deepA = smooth((nearA - 0.45) / 0.5) * smooth((visible - 40) / 130) * (1 - 0.7 * smooth(fallOf(m, st)))
    // (and the far side of an autumn crown is hazed further, toward that blue: embers in the dusk, not a wall of red)
    // (a blue-grey distance, not violet: over red and orange leaves violet reads as maroon)
    // (hazed only a little, toward the sky: the far side of an autumn crown is still its own reds and
    // ambers, out of focus; hazed hard toward any blue or grey it was a plum mush)
    const haze = mixc(air, [52, 72, 86], fallK * 0.35).map((c) => Math.round(c / 8) * 8) as [number, number, number]
    // (always drawn: its cut edges are feathered, and a repaint fades in over the last picture)
    // (and while racing through the year it thins away: above)
    // (how much of it there is eases over wall-clock time: setting off on a glide, the leaves counted shoot up
    // with the days while the picture it has is still the last stop's, and that picture flashed in at three
    // times its strength behind the sapling before it thinned away; it still goes quickly, pulling back)
    const ddt = still || !(time > deepAt) || time - deepAt > 0.5 ? Infinity : time - deepAt
    deepAE = ddt === Infinity ? deepA : deepAE + Math.max(-ddt * 6, Math.min(ddt * 0.8, deepA - deepAE))
    deepAt = time
    const dA = deepAE * deepVis * deepVis * (3 - 2 * deepVis)
    if (L && dA > 0.01) { dg.globalAlpha = dA; composite(dg, soften(L, rgb(haze), Math.round((0.2 + 0.04 * fallK) * 25) / 25, time, deepVis < 0.1), sway); dg.globalAlpha = 1 }
    // the sun shines through the blur of the crown: where it is behind it, a bloom of its light (not a
    // dark blot with rays round it)
    // (where the sky put it: the sky's ground sinks slower than the tree's as the camera climbs)
    const s0 = sunOf(scene), sun = sunDrawn ? { ...s0, x: sunDrawn.x, y: sunDrawn.y } : s0, sa = 0.34 * sun.a * leafy * nearA * (0.3 + 0.7 * deepVis * deepVis * (3 - 2 * deepVis))
    if (sa > 0.01 && sun.x > -W * 0.2 && sun.x < W * 1.2 && sun.y > -H * 0.3 && sun.y < H) {
      const r = H * 0.26, bl = dg.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, r)
      bl.addColorStop(0, rgb(sun.c, sa)); bl.addColorStop(0.3, rgb(sun.c, sa * 0.45)); bl.addColorStop(1, rgb(sun.c, 0))
      dg.globalCompositeOperation = 'lighter'; dg.fillStyle = bl; dg.fillRect(sun.x - r, sun.y - r, r * 2, r * 2)
      // and a low sun's disc is the brightest thing there, over the blur, not a dark coin under it
      if (sunDrawn && sunDrawn.disc > 0.01) {
        const k = sunDrawn.disc * leafy * nearA * sun.a, dr = sunDrawn.r, dc = dg.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, dr * 1.15)
        dc.addColorStop(0, rgb([255, 252, 240], k)); dc.addColorStop(0.55, rgb([255, 244, 220], k * 0.85)); dc.addColorStop(1, rgb(sun.c, 0))
        dg.fillStyle = dc; dg.beginPath(); dg.arc(sun.x, sun.y, dr * 1.15, 0, Math.PI * 2); dg.fill()
      }
      dg.globalCompositeOperation = 'source-over'
    }
  }
  if (farA > 0.01) g.globalAlpha = farC
  if (cache) {
    // the limbs behind the trunk, then the back of the crown, then the leaves there still opening
    g.globalAlpha = 1; paintWood(g, back); g.globalAlpha = farC
    const L = layer(0)
    // (still unseen, as the pull-back begins: the layer is made ready, not drawn)
    if (farA > 0.01) {
      if (L) composite(g, L, sway)
      const from = L ? L.settled : -Infinity
      leavesOf(g, 0, X, Y, leafK, time, from, t, screen)
      leavesOf(g, 1, X, Y, leafK, time, from, t, screen)
    }
  } else if (farA > 0.01) {
    // (a willow's limbs pulled back are inside all of its curtains, on the card as in the finale: in front
    // of its far side, thin limbs over the strands read as cracks)
    const wIn = m.style.kind === 'willow' && farA > 0.5
    if (wIn) { g.globalAlpha = 1; paintWood(g, back); g.globalAlpha = farC }
    leavesOf(g, 0, X, Y, leafK, time, -Infinity, t, screen)
    if (!wIn) { g.globalAlpha = 1; paintWood(g, back); g.globalAlpha = farC }
    leavesOf(g, 1, X, Y, leafK, time, -Infinity, t, screen)
  } else paintWood(g, back)
  g.globalAlpha = 1
  // A blossom is painted at the depth of the twig it grows on: with the twigs behind the thick
  // wood (0), or in front; and of those in front, every third opens under the front leaves (1),
  // so the crown has blossoms in it, not on it. Pulled back, they are all on top (2).
  const hostsAll = sprays ? nearSet!.host : null, hosts = hostsAll && nearA > 0.5 ? hostsAll : null
  // (and one with no twig drawn to grow on is not painted up close: it would hang in the air)
  // (save the one the story is showing: that is drawn, on top)
  const bloomAt = hosts ? Uint8Array.from(hosts, (h, k) => (h < 0 ? (pinned(m.flowers[k]) ? 2 : 3) : !inFront(m.leaves[h]) ? 0 : k % 3 === 0 ? 1 : 2)) : null
  // (pulling back, those come in with the far crown's leaves round them: switched on at once half way through
  // the pull-back, a score of blossoms popped up across the crown in one frame)
  const hostW = hostsAll ? 1 - smooth((nearA - 0.3) / 0.4) : 1, hdt = still || !(time > hostAt) || time - hostAt > 0.5 ? Infinity : time - hostAt
  hostEase = hdt === Infinity ? hostW : hostEase + Math.max(-hdt * 2.5, Math.min(hdt * 2.5, hostW - hostEase))
  hostAt = time
  const hostA = hostEase
  const cr = clumpR(m) * lifeK
  // up close only the newest few blossoms are in bloom and the newest birds here (life.ts): the rest
  // have set, or flown on. Pulled back they are all there.
  const fewK = nearSet ? smooth((nearA - 0.3) / 0.4) : 0, wideView = W > 700
  // (fewer as the leaves fall: one white cluster on bare November twigs is a find, five are the focus)
  setBlooms(m, t, nearSet ? (fallOf(m, st) > 0.45 ? 1 : wideView ? 3 : 2) : 0, fewK, time, still, fallOf(m, st))
  // the twigs that hang behind the trunk and the limbs in front
  twigs(3)
  if (bloomAt) drawFlowers(g, m, t, X, Y, cr, still, tint, W, H, (k) => bloomAt[k] === 0)
  // the dark rim of the thin wood in front goes under the trunk, so it grows out of its bark
  g.fillStyle = rgb(shadow); g.fill(front.shadow)
  // the limbs on our side, each shaded where it meets its wood; then the roots and the trunk they
  // come out from behind
  paintThick(2); shadeFeet(2)
  paintThick(1, 4); paintThick(1, 0)
  feet()
  if (sprays) drawDapples(g, sprays, pTrunk)
  // the growing tips: the leader's unfurling leaves, and a pair on every shoot still lengthening
  if (sprays && nT > 2) drawTuft(g, sprays, TX[nT - 1], TY[nT - 1], Math.atan2(TY[nT - 1] - TY[nT - 3], TX[nT - 1] - TX[nT - 3]), ease, 2)
  if (sprays) for (let i = 0; i < tips.length; i += 6) drawTuft(g, sprays, tips[i], tips[i + 1], tips[i + 2], ease * Math.min(1, 0.45 + tips[i + 3] / 12) * (0.45 + 0.55 * tips[i + 5]), 0, tips[i + 4], Math.min(1, tips[i + 5] * 1.6))
  // the squirrel's knothole and the things at the foot of the tree sit on the trunk, under the limbs in front
  // everything that lives on the tree is sized from the radius of a leaf clump on screen
  // (in the close view, of a twig of leaves)
  const tintC = (c: HTMLCanvasElement, key: string) => SP.tinted(c, key, tint)
  const air = { cold: seasonMix(st).winter, wet: wth.rain, bare: fallOf(m, st) }
  // who is here today, and where: where two would sit on top of each other, one steps out (room.ts)
  prepCritters(m, t, fewK)
  birdsHere(m, t, nearSet ? 1 : 0, fewK)
  const spots: Spot[] = []
  critterSpots(m, t, X, Y, cr, air.cold, spots, air.bare)
  const foot = wideView ? 104 : 92
  // (the fruit first: a bird looking for wood keeps clear of it)
  fruitSpot(m, t, X, Y, cr, spots)
  birdSpots(m, t, X, Y, cr, spots, W, H, foot)
  if (fewK > 0.5) flowerSpots(m, t, X, Y, cr, spots)
  // up close: nothing half off the screen or under the timeline, and only a few at a time
  // (pulled back, the whole year's company is there)
  // (fewer once the leaves are down: a bare December crown with five creatures in it is a shelf of ornaments)
  const late = fallOf(m, st) > 0.5 ? 1 : 0
  // (pulling back for the ending, the crown comes into view: what is there stays, and the rest of the
  // year's company comes in as the caps let go; a bird sent off by a cap there flew a lap and came back)
  settle(spots, time, still, fewK > 0.5 ? { W, H, side: 14, foot, big: (wideView ? 4 : 3) - late, small: 1 } : undefined, pulling)
  drawCritters(g, m, t, X, Y, cr, time, still, tintC, 'trunk', air, lx < 0, -1)
  paintWood(g, front, false)

  // two baby leaves at the tip, until the first real ones arrive
  // (up close the leader's own tuft of painted leaves is there instead)
  if (now === 0 && farA > 0.02) {
    g.globalAlpha = farA
    const r = Math.max(5, 0.02 * leafK) * ease
    const c = `hsl(100, 56%, ${44 * (1 - dim)}%)`
    babyLeaf(g, trunkTopX - r * 0.85, trunkTopY - r * 0.3, r, -0.45 - (1 - ease) * 0.8, c)
    babyLeaf(g, trunkTopX + r * 0.85, trunkTopY - r * 0.4, r, Math.PI + 0.55 + (1 - ease) * 0.8, c)
    g.globalAlpha = 1
  }
  if (farA > 0.01) g.globalAlpha = farC
  if (cache) {
    const L = layer(1)
    if (farA > 0.01) {
      if (L) composite(g, L, sway)
      leavesOf(g, 2, X, Y, leafK, time, L ? L.settled : -Infinity, t, screen)
    }
  } else if (farA > 0.01) leavesOf(g, 2, X, Y, leafK, time, -Infinity, t, screen)
  g.globalAlpha = 1
  if (bloomAt) drawFlowers(g, m, t, X, Y, cr, still, tint, W, H, (k) => bloomAt[k] === 1)
  twigs(4)
  // (pulled back, what perches in a willow sits on a short stretch of its limb in front of the curtain: willow.ts)
  const perchA = m.style.kind === 'willow' && farA > 0.35 ? smooth((farA - 0.35) / 0.3) : 0
  if (perchA > 0) drawWillowPerches(g, m, t, X, Y, lamNow, (b, i) => girthOf(base[b] * bs[b].taper[i]), cr, [shadow, body, light], perchA)

  // the blossoms of releases and the golden fruit of the busiest day (life.ts), then whoever
  // lives here in front of them: no blossom opens across an owl's face
  drawFlowers(g, m, t, X, Y, cr, still, tint, W, H, bloomAt ? (k) => bloomAt[k] === 2 : hostsAll ? (k) => hostsAll[k] >= 0 || pinned(m.flowers[k]) : undefined)
  if (hostsAll && hostA > 0.01) { flowerFade(hostA); drawFlowers(g, m, t, X, Y, cr, still, tint, W, H, (k) => hostsAll[k] < 0 && !pinned(m.flowers[k])); flowerFade(1) }
  drawFruit(g, m, t, X, Y, cr, time, still, tint)
  drawCritters(g, m, t, X, Y, cr, time, still, tintC, 'front', air, lx < 0)
  if (perchA > 0) setUnderBird((bg, x, y, a) => willowPerch(bg, x, y, a, 0, cr, 1, X(0, 0.5), [shadow, body, light], perchA))
  drawBirds(g, m, t, X, Y, cr, time, still, tint, W, H, lx < 0, !!sprays)
  setUnderBird(null)
  // the close view's air: shafts of sun, and the leaves nearest the eye (and over them, birds in the air)
  if (sprays) { drawShafts(g, sprays); drawNear(g, sprays); drawBirdsInAir(g) } else nearFans.length = 0
  // (the golden fruit's light comes through whatever hangs in front of it)
  drawFruit(g, m, t, X, Y, cr, time, still, tint, true)

  if (o.background !== false) drawFront(g, scene)
}

/** Add one branch (its points are in PX/PY/PR) to the batched wood paths. */
function addTube(b: Branch, n: number, pShadow: Path2D, pBody: Path2D, pLight: Path2D, pSnow: Path2D | null, lx: number, ly: number, skip: number, from = 0) {
  tubeOutline(pShadow, n, 1, from)
  // too thin to shade: a dark line is all a twig needs
  let maxR = 0
  for (let i = 0; i < n; i++) maxR = Math.max(maxR, PR[i])
  if (maxR < 1.1) return
  // the body sits toward the light, leaving a dark rim on the shaded side
  // a limb's shading eases in where it leaves the trunk, so it grows out of the bark
  const ramp = b.parent === 0
  band(pBody, n, lx, ly, 0.92, -0.45, false, Math.max(0, skip - 1), ramp)
  if (maxR > 1.6) band(pLight, n, lx, ly, 0.78, 0.3, false, skip, ramp)
  if (pSnow && b.kind !== 4 && maxR > 1.2) band(pSnow, n, 0, -1, 1.12, 0.45, true, skip)
}

function tubeOutline(p: Path2D, n: number, w: number, from = 0) {
  for (let i = from; i < n; i++) {
    const [nx, ny] = normal(i, n)
    const x = PX[i] + nx * PR[i] * w, y = PY[i] + ny * PR[i] * w
    if (i > from) p.lineTo(x, y); else p.moveTo(x, y)
  }
  for (let i = n - 1; i >= from; i--) {
    const [nx, ny] = normal(i, n)
    p.lineTo(PX[i] - nx * PR[i] * w, PY[i] - ny * PR[i] * w)
  }
  p.closePath()
}

/** A strip along the branch between two offsets (in radii) on the side facing (lx, ly). */
function band(p: Path2D, n: number, lx: number, ly: number, a: number, b: number, flatOnly = false, from = 0, ramp = false) {
  let started = false
  const outer: number[] = []
  const rq = (i: number) => (ramp ? (i === from ? 0.15 : i === from + 1 ? 0.65 : 1) : 1)
  for (let i = from; i < n; i++) {
    let [nx, ny] = normal(i, n)
    if (nx * lx + ny * ly < 0) { nx = -nx; ny = -ny }
    if (flatOnly && Math.abs(nx) > 0.75) { if (started) break; continue }
    const r = PR[i] * rq(i)
    const x = PX[i] + nx * r * a, y = PY[i] + ny * r * a
    if (started) p.lineTo(x, y); else { p.moveTo(x, y); started = true }
    outer.push(i, nx, ny)
  }
  if (!started) return
  for (let j = outer.length - 3; j >= 0; j -= 3) {
    const i = outer[j], nx = outer[j + 1], ny = outer[j + 2], r = PR[i] * rq(i)
    p.lineTo(PX[i] + nx * r * b, PY[i] + ny * r * b)
  }
  p.closePath()
}

function normal(i: number, n: number): [number, number] {
  const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
  let tx = PX[b] - PX[a], ty = PY[b] - PY[a]
  const l = Math.hypot(tx, ty) || 1
  tx /= l; ty /= l
  return [-ty, tx]
}

/**
 * Smooth the branch in PX/PY/PR: `sub` points to each piece, on a curve through the points it had
 * (so point i becomes point i * sub). Returns the new count.
 */
function refine(n: number, sub: number) {
  if (sub <= 1 || n < 3) return n
  const N = (n - 1) * sub + 1
  if (QX.length < N) { QX = new Float32Array(N + 64); QY = new Float32Array(N + 64); QR = new Float32Array(N + 64) }
  if (SX.length < n) { SX = new Float32Array(n + 32); SY = new Float32Array(n + 32); SH = new Float32Array(n + 32) }
  // the way the curve runs at each point, per pixel along it: from its neighbours, the nearer one counting for more
  for (let i = 0; i < n - 1; i++) SH[i] = Math.hypot(PX[i + 1] - PX[i], PY[i + 1] - PY[i]) || 1e-3
  for (let i = 0; i < n; i++) {
    if (i === 0) { SX[i] = (PX[1] - PX[0]) / SH[0]; SY[i] = (PY[1] - PY[0]) / SH[0] }
    else if (i === n - 1) { SX[i] = (PX[i] - PX[i - 1]) / SH[i - 1]; SY[i] = (PY[i] - PY[i - 1]) / SH[i - 1] }
    else {
      const hp = SH[i - 1], h = SH[i]
      SX[i] = (((PX[i] - PX[i - 1]) / hp) * h + ((PX[i + 1] - PX[i]) / h) * hp) / (hp + h)
      SY[i] = (((PY[i] - PY[i - 1]) / hp) * h + ((PY[i + 1] - PY[i]) / h) * hp) / (hp + h)
    }
  }
  let k = 0
  for (let i = 0; i < n - 1; i++) {
    const h = SH[i]
    for (let j = 0; j < sub; j++) {
      const u = j / sub, u2 = u * u, u3 = u2 * u
      const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = -2 * u3 + 3 * u2, d = (u3 - u2) * h
      QX[k] = a * PX[i] + b * SX[i] + c * PX[i + 1] + d * SX[i + 1]
      QY[k] = a * PY[i] + b * SY[i] + c * PY[i + 1] + d * SY[i + 1]
      // (the radius eases from point to point: no overshoot, softer corners)
      QR[k] = PR[i] + (PR[i + 1] - PR[i]) * (u2 * (3 - 2 * u) * 0.5 + u * 0.5)
      k++
    }
  }
  QX[k] = PX[n - 1]; QY[k] = PY[n - 1]; QR[k] = PR[n - 1]; k++
  if (PX.length < k + 4) { PX = new Float32Array(k + 64); PY = new Float32Array(k + 64); PR = new Float32Array(k + 64); DL = new Float32Array(k + 64) }
  PX.set(QX.subarray(0, k)); PY.set(QY.subarray(0, k)); PR.set(QR.subarray(0, k))
  return k
}

/** Where leaves may go: off it they're skipped, and with mark set, one that doesn't fit sets over,
 *  unless it's off a side that was cut at the screen's edge on purpose (open: 1 left, 2 top, 4 right, 8 bottom). */
interface Box { x0: number; y0: number; x1: number; y1: number; mark: boolean; over: boolean; open?: number }

/** A cached layer of the crown: painted windless in screen pixels at one moment, drawn later. */
interface Layer {
  cv: HTMLCanvasElement; g: CanvasRenderingContext2D; m: TreeModel | null; key: string
  t: number; S: number; vx: number; gy: number; ox: number; oy: number; cw: number; ch: number; k: number
  /** Leaves that opened up to this time are in it. */
  settled: number
  leafK: number; lam: Float32Array; when: number; frame: number; overflow: boolean
  /** The sides where the crown runs on past the layer (close up, the layer only holds what's near the screen). */
  open: number
  box: () => Box
}
const layers: (Layer | null)[] = [null, null, null, null, null]
let frameNo = 0, lastFull = -99
/** How fast the year went by at the last frames (days a second), and how much of the deep crown shows. */
let dayRate = 0, rateT = 0, rateAt = -1, deepVis = 1
/** How far the blossoms with no twig drawn up close have come in (eased over wall-clock time), and when. */
let hostEase = 0, hostAt = NaN
/** The deep crown's strength, eased (see drawTree), and when. */
let deepAE = 0, deepAt = NaN

/** A leaf takes a day and a half to open, less in a year of only a few days. */
const popDurOf = (m: TreeModel) => Math.max(0.45, Math.min(2.0, (m.end - m.start) / 35))

/** Get layer i ready to repaint over the crown's extent now and a little ahead, at k device pixels per CSS pixel. */
function layerFor(i: number, m: TreeModel, t: number, key: string, S: number, v: View, k: number, X: (x: number, y: number) => number, Y: (y: number) => number, leafK: number, W: number, H: number, ahead: number, wide = false) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (const l of m.leaves) {
    if (l.t > t + ahead) continue
    // (an evergreen's deep is stamped a twig's size whatever its clump's own: not cut at the canvas's edge)
    const px = X(l.x, l.y), py = Y(l.y), r = (i === 2 && m.style.kind === 'evergreen' ? Math.max(l.r, clumpR(m)) : l.r) * leafK * 1.5 + 2
    if (px - r < x0) x0 = px - r
    if (px + r > x1) x1 = px + r
    if (py - r < y0) y0 = py - r
    if (py + r > y1) y1 = py + r
  }
  // (a willow's curtains hang from its leaves nearly to the ground: willow.ts)
  // (and flare out toward their hem as they fall)
  if (m.style.kind === 'willow') { y1 = Math.max(y1, Y(0)); x0 -= (x1 - x0) * 0.1; x1 += (x1 - x0) * 0.09 }
  // close up, only what's on screen or near it
  const mx = wide ? 0.32 : MARGIN_X, mu = wide ? 0.32 : MARGIN_UP, md = wide ? 0.32 : MARGIN_DOWN
  const cx0 = -W * mx, cy0 = -H * mu, cx1 = W * (1 + mx), cy1 = H * (1 + md)
  const open = (x0 < cx0 ? 1 : 0) | (y0 < cy0 ? 2 : 0) | (x1 > cx1 ? 4 : 0) | (y1 > cy1 ? 8 : 0)
  x0 = Math.max(cx0, Math.floor(x0)); y0 = Math.max(cy0, Math.floor(y0)); x1 = Math.min(cx1, Math.ceil(x1)); y1 = Math.min(cy1, Math.ceil(y1))
  if (!(x1 > x0 && y1 > y0)) return null
  const cw = Math.ceil((x1 - x0) * k) + 1, ch = Math.ceil((y1 - y0) * k) + 1
  let L = layers[i]
  if (!L) {
    const cv = document.createElement('canvas')
    const nl: Layer = {
      cv, g: cv.getContext('2d')!, m: null, key: '', t: 0, S: 1, vx: 0, gy: 0, ox: 0, oy: 0, cw: 0, ch: 0, k: 1,
      settled: -Infinity, leafK: 1, lam: new Float32Array(16), when: 0, frame: 0, overflow: false, open: 0,
      box: () => ({ x0: nl.ox, y0: nl.oy, x1: nl.ox + nl.cw / nl.k, y1: nl.oy + nl.ch / nl.k, mark: true, over: false, open: nl.open }),
    }
    L = layers[i] = nl
  }
  // grow only, so the canvas isn't reallocated every repaint
  if (L.cv.width < cw || L.cv.height < ch) { L.cv.width = Math.max(L.cv.width, cw + 64); L.cv.height = Math.max(L.cv.height, ch + 64) }
  const g = L.g
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.clearRect(0, 0, Math.max(cw, L.cw) + 1, Math.max(ch, L.ch) + 1)
  g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
  Object.assign(L, { m, key, t, S, vx: v.x0, gy: v.gy, ox: x0, oy: y0, cw, ch, k, open })
  return L
}
/** How far past the screen a layer reaches when the crown is bigger than that (in screens): most
 *  above, where the climb is headed. And how much must be left on a cut side before it is painted again. */
const MARGIN_UP = 0.3, MARGIN_DOWN = 0.12, MARGIN_X = 0.14, MARGIN_MIN = 0.06

/** Does a cut layer still reach past the screen's edges, where the camera is now? */
function covers(L: Layer, S: number, v: View, W: number, H: number) {
  const r = S / L.S
  const x0 = v.x0 + (L.ox - L.vx) * r, y0 = v.gy + (L.oy - L.gy) * r
  const x1 = x0 + (L.cw / L.k) * r, y1 = y0 + (L.ch / L.k) * r
  const mx = W * MARGIN_MIN, my = H * MARGIN_MIN
  return !((L.open & 1 && x0 > -mx) || (L.open & 2 && y0 > -my) || (L.open & 4 && x1 < W + mx) || (L.open & 8 && y1 < H + my))
}

/** Draw a cached layer where the tree is now (moved and scaled with the camera), leaning with the wind. */
function composite(g: CanvasRenderingContext2D, L: Layer, now: { S: number; x0: number; gy: number; wx: (y: number) => number }) {
  const r = now.S / L.S
  const dx = now.x0 + (L.ox - L.vx) * r, dy = now.gy + (L.oy - L.gy) * r
  const dw = (L.cw / L.k) * r, dh = (L.ch / L.k) * r
  // the wind bends the crown more the higher it is: a shear through the layer's top and bottom
  const y1 = dy, y2 = dy + dh
  const o1 = now.wx((now.gy - y1) / now.S) * now.S, o2 = now.wx((now.gy - y2) / now.S) * now.S
  // (close up the layer spans little of the tree's height and the lean across it is a pixel or
  // two: then it just slides, which is far cheaper to draw than a shear)
  if (Math.abs(o2 - o1) < 2.5) { g.drawImage(L.cv, 0, 0, L.cw, L.ch, dx + (o1 + o2) / 2, dy, dw, dh); return }
  const c = (o2 - o1) / (y2 - y1 || 1)
  g.save()
  g.transform(1, 0, c, 1, o1 - c * y1, 0)
  g.drawImage(L.cv, 0, 0, L.cw, L.ch, dx, dy, dw, dh)
  g.restore()
}

// The deep of the crown is painted small; this puts it properly out of focus, once whenever it
// changes: down to a quarter, blurred there (stretching a small picture alone shows its pixels),
// and back up. Where its canvas was cut short of the crown, the cut is feathered away, so an edge
// that comes into view (scrolling back, pulling back) is a soft fade, never a line. And each new
// picture fades in over the last one (a repaint that took in a few new clumps, or the autumn's
// next colour, would otherwise swap the whole back of the crown in one frame).
const FADE = 0.55
interface Soft { c: HTMLCanvasElement[]; stamp: string; prev: Layer | null; now: Layer | null; t0: number; mixed: boolean; dur: number; lin: boolean }
const soft: Soft | null = typeof document === 'undefined' ? null : { c: [0, 1, 2, 3, 4, 5].map(() => document.createElement('canvas')), stamp: '', prev: null, now: null, t0: -99, mixed: false, dur: FADE, lin: false }
/** Fade out the sides of a w x h picture where it was cut (open: 1 left, 2 top, 4 right, 8 bottom). */
function feather(out: CanvasRenderingContext2D, w: number, h: number, open: number) {
  if (!open) return
  out.globalCompositeOperation = 'destination-out'
  const fx = w * 0.09, fy = h * 0.08
  const side = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const gr = out.createLinearGradient(x0, y0, x1, y1)
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
    out.fillStyle = gr; out.fillRect(rx, ry, rw, rh)
  }
  if (open & 1) side(0, 0, fx, 0, 0, 0, fx, h)
  if (open & 4) side(w, 0, w - fx, 0, w - fx, 0, fx, h)
  if (open & 2) side(0, 0, 0, fy, 0, 0, w, fy)
  if (open & 8) side(0, h, 0, h - fy, 0, h - fy, w, fy)
  out.globalCompositeOperation = 'source-over'
}
function soften(L: Layer, haze = '', hazeA = 0, time = 0, fresh = false): Layer {
  if (!soft) return L
  const w = L.cw, h = L.ch, aw = Math.ceil(w / 2), ah = Math.ceil(h / 2), bw = Math.ceil(w / 4), bh = Math.ceil(h / 4)
  const fit = (c: HTMLCanvasElement, cw: number, ch: number) => {
    if (c.width < cw || c.height < ch) { c.width = Math.max(c.width, cw + 16); c.height = Math.max(c.height, ch + 16) }
    const x = c.getContext('2d')!
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, c.width, c.height)
    return x
  }
  const [A, B, C] = soft.c
  const stamp = `${L.frame}|${L.settled}|${w}|${h}|${haze}|${hazeA}`
  if (soft.stamp !== stamp) {
    // the last picture is kept to fade out from (its canvas swaps with the new one's)
    // (mid-fade, what is on screen is the mix: that is what the next fade starts from)
    const was = soft.now, c = soft.c
    if (was && was.m === L.m && !fresh) {
      // (and from there it goes on at the pace it had, not from a standstill: scrolling, a repaint comes
      // every few frames, and a fade that eased in afresh each time would never get far from the
      // first picture: a slab of last season's crown held behind this one's for as long as the scroll)
      if (soft.prev && soft.mixed && time - soft.t0 < soft.dur) { soft.prev = { ...was, cv: c[5] }; [c[4], c[5]] = [c[5], c[4]]; soft.lin = true }
      else { soft.prev = was; [c[3], c[4]] = [c[4], c[3]]; soft.lin = false }
      soft.t0 = time; soft.mixed = false
    } else { soft.prev = null; soft.t0 = -99 }
    soft.stamp = stamp
    const O = soft.c[3]
    fit(A, aw, ah).drawImage(L.cv, 0, 0, w, h, 0, 0, aw, ah)
    fit(B, bw, bh).drawImage(A, 0, 0, aw, ah, 0, 0, bw, bh)
    // two passes of five taps, added up
    const tap = (to: HTMLCanvasElement, from: HTMLCanvasElement, d: number, diag: boolean) => {
      const x = fit(to, bw, bh)
      x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.2
      const e = diag ? d : 0
      x.drawImage(from, 0, 0)
      x.drawImage(from, -d, -e); x.drawImage(from, d, e); x.drawImage(from, e, -d); x.drawImage(from, -e, d)
    }
    tap(C, B, 1.3, false); tap(B, C, 1.1, true)
    fit(A, aw, ah).drawImage(B, 0, 0, bw, bh, 0, 0, aw, ah)
    const out = fit(O, w, h)
    out.drawImage(A, 0, 0, aw, ah, 0, 0, w, h)
    // (far things take on the colour of the air)
    if (haze) { out.globalCompositeOperation = 'source-atop'; out.globalAlpha = hazeA; out.fillStyle = haze; out.fillRect(0, 0, w, h); out.globalAlpha = 1 }
    // (the cut sides fade out)
    feather(out, w, h, L.open)
    out.globalCompositeOperation = 'source-over'
    soft.now = { ...L, cv: O }
    // (the slow fade is for a few new clumps taking their place as the year goes on, a change of light, or
    // a nudge back; a long way through the year since the last picture, or a swipe back, a quick one: a
    // slow fade from another season's crown would hold its colour behind this one's leaves. A change of
    // light in a fifth of a second, wheeling slowly, read as the backdrop morphing)
    // (forward, even some days on, is the year growing: wheeling slowly, a repaint a few days on in a fifth of
    // a second was the blur pulsing darker)
    soft.dur = !soft.prev || L.t < soft.prev.t - 1.5 ? 0.16 : L.t - soft.prev.t > 30 ? 0.3 : FADE
  }
  const now = soft.now!
  const prev = soft.prev, u = (time - soft.t0) / soft.dur
  if (!prev || u >= 1 || u < 0) return now
  // the old picture and the new, mixed (added at a and 1 - a: the mass behind never thins mid-fade),
  // in the new one's frame of the tree
  const a = soft.lin ? u : u * u * (3 - 2 * u)
  const x = fit(soft.c[5], w, h)
  x.globalCompositeOperation = 'lighter'
  x.globalAlpha = a; x.drawImage(now.cv, 0, 0, w, h, 0, 0, w, h)
  const r = (now.S / prev.S) * (now.k / prev.k)
  const px = (now.vx + ((prev.ox - prev.vx) / prev.S) * now.S - now.ox) * now.k
  const py = (now.gy - ((prev.gy - prev.oy) / prev.S) * now.S - now.oy) * now.k
  x.globalAlpha = 1 - a; x.drawImage(prev.cv, 0, 0, prev.cw, prev.ch, px, py, prev.cw * r, prev.ch * r)
  x.globalAlpha = 1
  // (the old picture is cut where the new one's canvas ends: feathered there too, never a straight edge)
  feather(x, w, h, 15)
  x.globalCompositeOperation = 'source-over'
  soft.mixed = true
  return { ...now, cv: soft.c[5] }
}

/** Where a limb's foot is painted before it is laid over the trunk (drawTree feet). */
/** Each limb foot's last painting (by branch), with the shape it was painted for, relative to the foot. */
const FEET = new Map<number, { cv: HTMLCanvasElement; m: TreeModel; look: string; geo: Float32Array; ox: number; oy: number; cw: number; ch: number; used: number; whole: boolean }>()

interface WoodSet { shadow: Path2D; body: Path2D; inner: Path2D; light: Path2D; snow: Path2D | null }
function woodSet(snow: number): WoodSet {
  return { shadow: new Path2D(), body: new Path2D(), inner: new Path2D(), light: new Path2D(), snow: snow > 0.02 ? new Path2D() : null }
}

/** Stamp the leaf clumps of one layer (0 the far side of the crown, 1 the shaded ones in the
 *  middle, 2 the lit ones in front) that opened after `from` and by `to`. */
function drawLeaves(g0: CanvasRenderingContext2D, m: TreeModel, t: number, st: number, leafK: number, X: (x: number, y: number) => number, Y: (y: number) => number, tint: SP.Tint, sunR: number, time: number, still: boolean, quality: number, snow: number, layer: 0 | 1 | 2, from: number, to: number, box: Box, popDur: number) {
  let g = g0
  const style = m.style
  const form: SP.Form = style.kind === 'evergreen' ? 'needle' : style.kind === 'willow' ? 'weep' : 'broad'
  // (a willow's far crown is curtains of hanging strands: willow.ts)
  if (form === 'weep') { drawWillow(g0, m, t, st, leafK, X, Y, tint, sunR, time, quality, layer, from, to, box, popDur, still ? 0 : 0.0028 * Math.min(1, FLUTTER_REF / leafK)); return }
  const turn = turnOf(m, st)
  // C is a cell in the atlas (bigger at higher detail); a clump of radius rr is drawn rr * span wide
  const C = SP.cell(), span = SP.CELL / SP.CLUMP_R
  const atlases: (SP.Sprite | undefined)[] = []
  const caps = snow > 0.05 ? SP.snowCaps(tint, form) : null
  // (a conifer's needles stay dark under the snow on its boughs: only a little frost on them)
  const ltint = form === 'needle' && snow > 0.05 ? { dim: tint.dim, snow: tint.snow * 0.4 } : tint
  const fl = still ? 0 : 0.0028 * Math.min(1, FLUTTER_REF / leafK)
  const spark = Math.min(0.9, popDur * 0.6)
  // (late in autumn the crown thins: whole clumps of the older growth are gone)
  const fall = fallOf(m, st)
  /** Is the clump there, opened by day `to`? (Not fallen, and not one the far side does without.) */
  const shown = (l: Leaf) => {
    if (l.t > to) return false
    // (as many as up close: the ending shows the tree the climb just left, not a fuller one)
    if (fallen(shedOf(fall, t, l), l.h1 * 31 + l.h2 * 17, 0.93)) return false
    // (and the newest growth, still in leaf, is as open as up close: there a third of it is sharp and
    // the rest is the blur behind; pulled back, all of it as solid clumps is a dense red ball on top)
    return !(fall > 0 && fallen(fall, l.h2 * 91.7 + l.h1 * 3.1, 0.45))
  }
  /** Its colour family today: fresh growth is lime, it darkens as it matures, and turns in autumn. */
  const famOf = (l: Leaf) => {
    let fam = style.greens[Math.floor(l.h1 * style.greens.length)]
    const age = t - l.t
    if (age < 9 && style.kind !== 'evergreen') fam = age < 4 ? FAM.lime : (l.h1 < 0.5 ? FAM.lime : fam)
    const tfam = turnFam(m, turn, l.by, l.h1, l.h2)
    return tfam >= 0 ? tfam : fam
  }
  // (a clump much bigger than the tree's own run of them is stretched past its sprite and blurs:
  // past 1.6 times the typical size it grows only a little more)
  const big = clumpR(m) * 1.6
  const radius = (l: Leaf) => (l.r > big ? big + (l.r - big) * 0.3 : l.r)
  // The crown as one volume (crown.ts): its body under the far side, the clumps that fill out its
  // outline, and its light on every clump. Worked out once for the crown as it is now, in the
  // tree's own units, so every layer and every repaint at any zoom shares it.
  const S = X(1, 0) - X(0, 0), ox = X(0, 0), oy = Y(0)
  let crown = form === 'broad' ? lastCrown(m) : null
  let aside: number[] | null = null
  if (form === 'broad' && from === -Infinity) {
    const [lx, ly] = (() => { const x = -0.8 + 1.6 * sunR, y = -1, d = Math.hypot(x, y); return [x / d, y / d] })()
    const ratio = leafK / S
    const key = `${Math.round(to * 2)}|${Math.round(turn * 24)}|${Math.round(fall * 20)}|${Math.round(sunR * 10)}|${Math.round(tint.dim / 0.03)}|${snow}|${ratio.toPrecision(2)}`
    crown = crownOf(m, key, { lx, ly, sun: 1 - Math.min(1, tint.dim / 0.3) * 0.55, dim: tint.dim, snow, bare: fall }, (add) => {
      for (const l of m.order) if (shown(l)) add(l.x, l.y, radius(l) * ratio, famOf(l))
    })
    // (the whole layer is painted aside first, so the crown's light can be glazed over its leaves alone)
    if (crown && glazeCv) {
      const [bx, by, bw, bh] = crownBox(crown, ox, oy, S)
      const x0 = Math.max(bx, box.x0), y0 = Math.max(by, box.y0), x1 = Math.min(bx + bw, box.x1), y1 = Math.min(by + bh, box.y1)
      const k = Math.hypot(g0.getTransform().a, g0.getTransform().b) || 1
      if (x1 > x0 && y1 > y0) {
        const cw = Math.ceil((x1 - x0) * k), ch = Math.ceil((y1 - y0) * k)
        if (glazeCv.width < cw || glazeCv.height < ch) { glazeCv.width = Math.max(glazeCv.width, cw + 32); glazeCv.height = Math.max(glazeCv.height, ch + 32) }
        g = glazeCv.getContext('2d')!
        g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'
        g.clearRect(0, 0, cw + 2, ch + 2)
        g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
        aside = [x0, y0, cw, ch, k]
      }
    }
    if (crown && layer === 0) {
      drawBody(g, crown, ox, oy, S)
      const f = crown.fill
      for (let i = 0; i < f.length; i += 6) {
        const fam = f[i + 3], atlas = atlases[fam] ?? (atlases[fam] = SP.leaves(fam, form, tint, style.leaf)), d = f[i + 2] * S * span
        g.drawImage(atlas, f[i + 5] * C, f[i + 4] * C, C, C, ox + f[i] * S - d / 2, oy - f[i + 1] * S - d / 2, d, d)
      }
    }
  }
  // (a conifer's cone in one light, glazed over its needles alone: conifer.ts)
  let cone: number[] | null = null
  if (form === 'needle' && from === -Infinity && glazeCv) {
    const pad = clumpR(m) * leafK * 2.5
    const x0 = Math.max(box.x0, ox + m.bounds.minX * S - pad), x1 = Math.min(box.x1, ox + m.bounds.maxX * S + pad)
    const y0 = Math.max(box.y0, oy - m.bounds.maxY * S - pad), y1 = Math.min(box.y1, oy + pad)
    const k = Math.hypot(g0.getTransform().a, g0.getTransform().b) || 1
    if (x1 > x0 && y1 > y0) {
      const cw = Math.ceil((x1 - x0) * k), ch = Math.ceil((y1 - y0) * k)
      if (glazeCv.width < cw || glazeCv.height < ch) { glazeCv.width = Math.max(glazeCv.width, cw + 32); glazeCv.height = Math.max(glazeCv.height, ch + 32) }
      g = glazeCv.getContext('2d')!
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'
      g.clearRect(0, 0, cw + 2, ch + 2)
      g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
      cone = [x0, y0, cw, ch, k]
    }
  }
  for (const l of m.order) {
    if (l.t > to || l.t <= from) continue
    if (!shown(l)) continue
    const shade = l.sl + (l.sr - l.sl) * sunR
    const row = Math.min(SP.SHADES - 1, Math.floor(shade * SP.SHADES))
    // (a conifer's tiers are painted whole, bottom up, in front of the trunk: each one's hem over the one below)
    if ((l.d < -0.3 ? 0 : form === 'needle' || row > 1 ? 2 : 1) !== layer) continue
    if (layer === 0 && quality < 1 && l.h1 > 0.65 + 0.35 * quality) continue
    const age = t - l.t
    const pop = Math.min(1, age / popDur)
    const k = pop < 1 ? 1 + 2.7 * Math.pow(pop - 1, 3) + 1.7 * Math.pow(pop - 1, 2) : 1 // ease out, with a little overshoot
    // (a clump out on its own past the crown's outline is a little smaller, and so, less, is one on
    // a corner of it: the outline reads as the crown's, rounded, not as stray sprays sticking out)
    const [deep, lit] = crown ? crownAt(crown, l.x, l.y) : [1, 0.5]
    const rr = radius(l) * leafK * Math.max(0, k) * (0.76 + 0.24 * smooth((deep - 0.08) / 0.34))
    if (rr < 0.6) continue
    const flutter = fl * Math.sin(time * 2.3 + l.h1 * 40) * l.y
    const px = X(l.x + flutter, l.y), py = Y(l.y)
    const d = rr * span, h = d / 2
    if (box.mark) {
      // a leaf that doesn't fit asks for a bigger layer, except past a side that's cut at the screen's edge
      const o = box.open ?? 0
      if ((px - h < box.x0 && !(o & 1)) || (py - h < box.y0 && !(o & 2)) || (px + h > box.x1 && !(o & 4)) || (py + h > box.y1 && !(o & 8))) box.over = true
    }
    if (px + h < box.x0 || px - h > box.x1 || py + h < box.y0 || py - h > box.y1) continue
    const fam = famOf(l)
    const atlas = atlases[fam] ?? (atlases[fam] = SP.leaves(fam, form, ltint, style.leaf))
    // (the darkest shade is for the solid clumps of a needle or weeping crown: a broad crown's shaded
    // side is the same leaves a step darker, not maroon cut-outs against the sky)
    // (and in the last of the autumn, what is left of a crown catches the low light: not dark rust)
    let rowP = form === 'broad' ? Math.max(1, row) + (fall > 0.5 && row === 1 && l.h2 < 0.6 ? 1 : 0) : row
    // (and the crown's own light is over all of it: each lobe lit on the sun's side and deep under
    // and inside, so the clumps read as one mass in one light, not each lit on its own)
    // (at its edge the crown is thin and the sky's light comes through: never the darkest there)
    if (crown) rowP = Math.max(deep < 0.4 ? 2 : 1, Math.min(SP.SHADES - 1, Math.round(rowP * (1 - CROWN_LIGHT) + (0.9 + lit * 4) * CROWN_LIGHT + (l.h2 - 0.5) * 0.9)))
    g.drawImage(atlas, l.v * C, rowP * C, C, C, px - h, py - h, d, d)
    if (caps && row >= 2) { g.globalAlpha = snow; g.drawImage(caps, l.v * C, 0, C, C, px - h, py - h, d, d); g.globalAlpha = 1 }
    if (!still && age < spark && l.h1 < 0.3) sparkle(g, px, py - rr, (1 - age / spark) * 0.9, rr * 0.8)
  }
  if (aside && crown) {
    const [x0, y0, cw, ch, k] = aside
    drawBody(g, crown, ox, oy, S, true)
    g0.drawImage(glazeCv!, 0, 0, cw, ch, x0, y0, cw / k, ch / k)
  }
  if (cone) {
    const [x0, y0, cw, ch, k] = cone
    coniferGlaze(g, m, ox, oy, S, sunR, tint.dim, snow, layer, [x0, y0, cw / k, ch / k])
    g0.drawImage(glazeCv!, 0, 0, cw, ch, x0, y0, cw / k, ch / k)
  }
}
/** Where a layer of the crown is painted before its light is glazed over it (drawLeaves). */
const glazeCv: HTMLCanvasElement | null = typeof document === 'undefined' ? null : document.createElement('canvas')

/** How much the crown's light (crown.ts) decides a clump's shade, over its own. */
const CROWN_LIGHT = 0.6

/** A single pointed leaf. */
function babyLeaf(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, fill: string) {
  const c = Math.cos(a), s = Math.sin(a)
  const p = (u: number, w: number) => [x + u * c - w * s, y + u * s + w * c] as const
  const [x0, y0] = p(-r, 0), [x1, y1] = p(r, 0), [ua, va] = p(0, -r * 0.62), [ub, vb] = p(0, r * 0.62)
  g.fillStyle = fill
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(ua, va, x1, y1); g.quadraticCurveTo(ub, vb, x0, y0); g.fill()
}

function sparkle(g: CanvasRenderingContext2D, x: number, y: number, a: number, s: number) {
  if (a <= 0) return
  g.fillStyle = `rgba(255,252,220,${a})`
  g.beginPath()
  g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s * 0.35, y); g.quadraticCurveTo(x, y, x, y + s)
  g.quadraticCurveTo(x, y, x - s * 0.35, y); g.quadraticCurveTo(x, y, x, y - s); g.fill()
}

function seed(g: CanvasRenderingContext2D, x: number, y: number, spin: number) {
  const gl = g.createRadialGradient(x, y, 0, x, y, 26)
  gl.addColorStop(0, 'rgba(255,230,150,.75)'); gl.addColorStop(1, 'rgba(255,230,150,0)')
  g.fillStyle = gl; g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.fill()
  g.save(); g.translate(x, y); g.rotate(Math.sin(spin) * 0.6)
  const b = g.createLinearGradient(-7, -10, 7, 10)
  b.addColorStop(0, '#c08a55'); b.addColorStop(1, '#6e4524')
  g.fillStyle = b; g.beginPath(); g.ellipse(0, 0, 7, 10, 0.3, 0, Math.PI * 2); g.fill()
  g.fillStyle = 'rgba(255,240,210,.6)'; g.beginPath(); g.ellipse(-2, -4, 2, 4, 0.3, 0, Math.PI * 2); g.fill()
  g.restore()
}
