// The world around the tree. The year plays out as one long day: dawn in January, high noon in
// summer, golden hour in autumn, dusk in December. Everything here is scenery; none of it is data,
// except the weather (weather.ts): it only turns in real stretches with no commits, and it is
// always the weather of the season: snow in winter, rain in spring, a dry spell in summer, fog in
// autumn. The falling and drifting things are placed on the screen, not on the ground, so they
// are still there when the camera has climbed far up the tree.
import { LEAF, flakeBit, leafBit } from './bits'
import { CLEAR, seasonMix, type Weather } from './weather'

// the leaves the autumn wind carries past: rust, gold, wine, ochre
const FALLEN = ['hsl(20, 68%, 50%)', 'hsl(38, 76%, 55%)', 'hsl(10, 62%, 44%)', 'hsl(48, 70%, 52%)']

type RGB = [number, number, number]
const hex = (c: string): RGB => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as RGB
const lerp = (a: number, b: number, f: number) => a + (b - a) * f
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
export const rgb = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
export const mixc = (a: RGB, b: RGB, f: number): RGB => [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)]

// day, sky top, sky middle, horizon, far hills, mid hills, ground, grass, cloud
const KEYS: [number, string, string, string, string, string, string, string, string][] = [
  [0, '#33407a', '#9a8fbe', '#ffc9a3', '#8c8bb4', '#6f7d97', '#7f9a7c', '#9cb486', '#ffd9cf'],
  [55, '#4f7fc4', '#a6c0e6', '#fde6cf', '#9fb1d0', '#86a68f', '#7fa766', '#98c072', '#fff1ea'],
  [120, '#3f95e0', '#93cdf4', '#effaff', '#95c0bb', '#74ae78', '#63a64c', '#86c65a', '#ffffff'],
  [195, '#2a7fda', '#7dc0f2', '#e9f7ff', '#8ab6b5', '#65a36a', '#579c40', '#7cbc4c', '#ffffff'],
  [262, '#4f8ad0', '#a4c7e6', '#ffe6bb', '#b4b28f', '#9ea65e', '#8b9b45', '#b2b24c', '#fff6e6'],
  [318, '#4b5a98', '#c194a4', '#ffbf86', '#a08190', '#8e6f56', '#76743d', '#a08c3c', '#ffd8c4'],
  [366, '#171c48', '#4a4483', '#f39274', '#48457a', '#363a62', '#2c4537', '#3d5a3e', '#c9a7c8'],
]
const PARSED = KEYS.map((k) => k.map((c) => (typeof c === 'string' ? hex(c) : [0, 0, 0])) as RGB[])
export interface Palette { top: RGB; mid: RGB; horizon: RGB; far: RGB; hill: RGB; ground: RGB; grass: RGB; cloud: RGB; dusk: number; noon: number }
export function palette(t: number): Palette {
  let i = 0
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= t) i++
  const a = KEYS[i], b = KEYS[i + 1], ca = PARSED[i], cb = PARSED[i + 1]
  const f = clamp01((t - a[0]) / (b[0] - a[0]))
  const s = (k: number) => mixc(ca[k], cb[k], f)
  return {
    top: s(1), mid: s(2), horizon: s(3), far: s(4), hill: s(5), ground: s(6), grass: s(7), cloud: s(8),
    dusk: clamp01((t - 300) / 66) + clamp01((30 - t) / 30) * 0.5,
    noon: Math.sin(Math.PI * clamp01(t / 366)),
  }
}

/** A tiny seeded hash so the scenery is stable from frame to frame. */
export const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

export interface SceneOpts {
  t: number; time: number; W: number; H: number
  /** Ground line under the tree, and the tree's x on screen. */
  gy: number; cx: number
  /** The weather of a quiet stretch (none when left out). */
  wx?: Weather; still?: boolean
  /** The radius of a leaf clump on screen, in px: what falls past the camera is sized to go with it. */
  leaf?: number
}

/** Where the ground is at screen x: a low hill that peaks under the tree. */
export function groundY(o: { gy: number; cx: number; W: number; H: number }, x: number) {
  const d = (x - o.cx) / Math.max(320, o.W * 0.34)
  const fall = 1 - Math.exp(-d * d)
  return o.gy + o.H * 0.06 * fall + o.H * 0.008 * Math.sin(x * 0.011 + 1.3) * fall
}

function ridge(g: CanvasRenderingContext2D, W: number, H: number, base: number, amp: number, seed: number, color: string, shift = 0) {
  g.fillStyle = color
  g.beginPath(); g.moveTo(0, H)
  for (let x = 0; x <= W + 20; x += 16) {
    const u = (x + shift) / W
    const y = base - amp * (0.55 * Math.sin(u * 5.1 + seed) + 0.3 * Math.sin(u * 11.7 + seed * 2.3) + 0.15 * Math.sin(u * 23 + seed * 5))
    g.lineTo(x, y)
  }
  g.lineTo(W, H); g.closePath(); g.fill()
}

// A cloud is painted once (per colour of the sky's light, and per cloud) as soft puffs that melt into
// one another, lit along the top and cool beneath, with no hard edge anywhere: cut-out discs with an
// oval of light stuck on read as clip art against a painted sky.
const CLOUD_S = 44
const clouds = new Map<string, HTMLCanvasElement>()
function cloudSprite(c: RGB, i: number) {
  const q = c.map((v) => Math.round(v / 8) * 8) as RGB, key = `${q.join(',')}|${i}`
  let cv = clouds.get(key)
  if (cv) return cv
  const s = CLOUD_S, w = Math.ceil(s * 4.8), h = Math.ceil(s * 2.6), cx = w / 2, cy = h * 0.6
  cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const g = cv.getContext('2d')!
  const puffs: [number, number, number][] = [[0, 0, 1], [0.9, 0.15, 0.75], [-0.9, 0.2, 0.7], [0.4, -0.45, 0.8], [-0.35, -0.3, 0.6], [1.6, 0.35, 0.45], [-1.55, 0.4, 0.42], [0.05, 0.35, 0.9]]
  for (const [k, [dx, dy, r0]] of puffs.entries()) {
    const x = cx + (dx + (hash(i * 31 + k) - 0.5) * 0.25) * s, y = cy + (dy + (hash(i * 37 + k) - 0.5) * 0.18) * s * 0.8, r = r0 * s * (0.9 + hash(i * 41 + k) * 0.25) * 1.2
    const gr = g.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, rgb(q, 0.9)); gr.addColorStop(0.55, rgb(q, 0.8)); gr.addColorStop(0.85, rgb(q, 0.3)); gr.addColorStop(1, rgb(q, 0))
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // its flat underside, where the air it floats on cuts it off softly
  g.globalCompositeOperation = 'destination-out'
  const base = g.createLinearGradient(0, cy + s * 0.25, 0, cy + s * 0.75)
  base.addColorStop(0, 'rgba(0,0,0,0)'); base.addColorStop(1, 'rgba(0,0,0,1)')
  g.fillStyle = base; g.fillRect(0, cy + s * 0.25, w, h)
  // lit from above, in the shade of itself below
  g.globalCompositeOperation = 'source-atop'
  const lit = g.createLinearGradient(0, cy - s * 1.2, 0, cy + s * 0.6)
  const sh = mixc(q, [104, 116, 146], 0.32)
  lit.addColorStop(0, 'rgba(255,253,244,0.55)'); lit.addColorStop(0.42, 'rgba(255,253,244,0.08)'); lit.addColorStop(0.62, rgb(sh, 0)); lit.addColorStop(1, rgb(sh, 0.5))
  g.fillStyle = lit; g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'source-over'
  if (clouds.size > 24) clouds.delete(clouds.keys().next().value!)
  clouds.set(key, cv)
  return cv
}
function cloud(g: CanvasRenderingContext2D, x: number, y: number, s: number, c: RGB, a: number, i = 0) {
  if (a <= 0.005) return
  const cv = cloudSprite(c, i), k = s / CLOUD_S
  g.globalAlpha = Math.min(1, a * 1.15)
  g.drawImage(cv, x - (cv.width / 2) * k, y - cv.height * 0.6 * k, cv.width * k, cv.height * k)
  g.globalAlpha = 1
}

const BOW = ['255,96,96', '255,172,76', '255,236,112', '124,220,134', '112,172,255', '172,134,240']

/** Where the sun is on screen, its colour, and how much of it there is to see (0..1): for light over the blur of the crown. */
/** Where the last drawBack put the sun (its sky may be drawn with the ground further off than the tree's: the
 *  far hills sink slower as the camera climbs), how big its disc is and how much of it shows. */
export let sunDrawn: { x: number; y: number; r: number; disc: number; c: RGB } | null = null
export function sunOf(o: SceneOpts) {
  const { t, W, H } = o, wx = o.wx ?? CLEAR, p = palette(t)
  const over = Math.min(1, wx.snow + wx.rain + wx.fog), hz = o.gy - H * 0.13, f = clamp01(t / 366)
  const low = 1 - p.noon, night = clamp01((t - 335) / 25)
  return { x: W * (0.06 + 0.88 * f), y: hz + H * 0.06 - Math.pow(Math.sin(Math.PI * f), 1.4) * H * 0.66, c: mixc([255, 250, 228], [255, 170, 110], low), a: (1 - over * 0.85) * (1 + wx.dry * 0.45) * (1 - night) }
}

/** Sky, sun and moon, stars, clouds and the far hills. Painted before the tree. */
export function drawBack(g: CanvasRenderingContext2D, o: SceneOpts) {
  const { W, H, t, time } = o
  const p = palette(t)
  const wx = o.wx ?? CLEAR
  // each weather has its own sky: flat grey for snow, darker and bluer for rain, pale and blank
  // for fog, bleached and hazy for a dry spell
  if (wx.snow > 0) { p.top = mixc(p.top, [150, 160, 178], wx.snow * 0.7); p.mid = mixc(p.mid, [190, 198, 212], wx.snow * 0.7); p.horizon = mixc(p.horizon, [222, 226, 234], wx.snow * 0.6); p.cloud = mixc(p.cloud, [205, 210, 222], wx.snow) }
  if (wx.rain > 0) { p.top = mixc(p.top, [88, 102, 126], wx.rain * 0.78); p.mid = mixc(p.mid, [130, 144, 166], wx.rain * 0.78); p.horizon = mixc(p.horizon, [180, 190, 204], wx.rain * 0.68); p.cloud = mixc(p.cloud, [142, 152, 170], wx.rain); p.far = mixc(p.far, [120, 136, 150], wx.rain * 0.5); p.hill = mixc(p.hill, [92, 120, 110], wx.rain * 0.4) }
  if (wx.fog > 0) { p.top = mixc(p.top, [188, 190, 194], wx.fog * 0.82); p.mid = mixc(p.mid, [206, 206, 206], wx.fog * 0.86); p.horizon = mixc(p.horizon, [226, 224, 220], wx.fog * 0.86); p.cloud = mixc(p.cloud, [224, 224, 224], wx.fog); p.far = mixc(p.far, [214, 214, 212], wx.fog * 0.75); p.hill = mixc(p.hill, [198, 200, 194], wx.fog * 0.65) }
  if (wx.dry > 0) { p.top = mixc(p.top, [222, 198, 138], wx.dry * 0.45); p.mid = mixc(p.mid, [240, 220, 166], wx.dry * 0.55); p.horizon = mixc(p.horizon, [255, 236, 188], wx.dry * 0.65); p.far = mixc(p.far, [206, 186, 128], wx.dry * 0.5); p.hill = mixc(p.hill, [192, 176, 106], wx.dry * 0.55) }
  /** how much of the sun the weather hides */
  const over = Math.min(1, wx.snow + wx.rain + wx.fog)
  const hz = o.gy - H * 0.13
  const sky = g.createLinearGradient(0, 0, 0, hz + H * 0.05)
  sky.addColorStop(0, rgb(p.top)); sky.addColorStop(0.55, rgb(p.mid)); sky.addColorStop(1, rgb(p.horizon))
  g.fillStyle = sky; g.fillRect(0, 0, W, H)

  // stars at dawn and dusk
  const starA = Math.max(clamp01((t - 325) / 35), clamp01((18 - t) / 18) * 0.7)
  if (starA > 0) {
    g.fillStyle = 'rgb(255,250,235)'
    for (let i = 0; i < 140; i++) {
      const x = hash(i) * W, y = hash(i + 500) * hz * 0.85
      const tw = o.still ? 1 : 0.6 + 0.4 * Math.sin(time * (1 + hash(i + 9) * 3) + i)
      g.globalAlpha = clamp01(starA * tw * (1 - y / hz) * (0.5 + hash(i + 77) * 0.5))
      g.fillRect(x, y, hash(i + 3) > 0.9 ? 2 : 1.2, hash(i + 3) > 0.9 ? 2 : 1.2)
    }
    g.globalAlpha = 1
  }

  // the sun walks across the sky over the year, setting in December
  const f = clamp01(t / 366)
  const sx = W * (0.06 + 0.88 * f), sy = hz + H * 0.06 - Math.pow(Math.sin(Math.PI * f), 1.4) * H * 0.66
  const low = 1 - p.noon
  const sunC: RGB = mixc([255, 250, 228], [255, 170, 110], low)
  // (a dry spell is all sun: a bigger, harder glare)
  const glowR = H * (0.35 + 0.25 * low) * (1 + wx.dry * 0.4)
  // (once the moon is up, what is left of the sun is a warm band low in the sky, no rays)
  const night = clamp01((t - 335) / 25)
  const glare = (1 - over * 0.8) * (1 + wx.dry * 0.45) * (1 - 0.6 * night)
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, glowR)
  // (high in the sky the sun is light, not a disc: a bright heart and a wide glow)
  glow.addColorStop(0, rgb(sunC, Math.min(1, (0.55 + 0.25 * (1 - low)) * glare))); glow.addColorStop(0.25, rgb(sunC, (0.18 + 0.08 * (1 - low)) * glare)); glow.addColorStop(1, rgb(sunC, 0))
  g.fillStyle = glow; g.fillRect(0, 0, W, H)
  // rays of light, turning slowly
  // (only a low sun throws rays: overhead, thin spokes round a glow read as a lens sparkle)
  const rayA = (1 - over) * (0.06 + 0.06 * low) * (1 + wx.dry * 0.8) * (1 - night) * (0.25 + 0.75 * clamp01((low - 0.2) / 0.4))
  if (rayA > 0.018) {
    g.save(); g.globalCompositeOperation = 'lighter'
    const L = H * 1.3, ray = g.createRadialGradient(sx, sy, 0, sx, sy, L)
    ray.addColorStop(0, rgb(sunC, rayA)); ray.addColorStop(0.35, rgb(sunC, rayA * 0.45)); ray.addColorStop(1, rgb(sunC, 0))
    g.fillStyle = ray
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (o.still ? 0 : time * 0.03) + hash(i + 70)
      const w = 0.05 + hash(i + 71) * 0.08, s0 = 0.6 + hash(i + 72) * 0.6
      // (each ray two wedges, one inside the other, so its edges are soft light, not a cut-out)
      for (const [f, k] of [[1, 0.42], [0.5, 0.58]]) {
        g.globalAlpha = s0 * k
        g.beginPath(); g.moveTo(sx, sy); g.arc(sx, sy, L, a - w * f, a + w * f); g.closePath(); g.fill()
      }
    }
    g.restore()
  }
  // the disc itself only low in the sky, where it is a coin of light: brighter than its rays, with
  // a bloom round it and a soft edge (overhead, behind the blur of the crown, a disc reads as a smudge)
  // (and it rises into view, and goes behind cloud, by degrees: never on or off in one frame)
  const discA = clamp01((low - 0.25) * 2.5) * (1 - night) * clamp01((hz + H * 0.06 - sy) / (H * 0.04)) * clamp01((0.6 - over) / 0.3)
  sunDrawn = { x: sx, y: sy, r: Math.max(14, H * 0.035), disc: discA, c: sunC }
  if (discA > 0.01) {
    const r = Math.max(14, H * 0.035)
    g.save(); g.globalCompositeOperation = 'lighter'
    const bl = g.createRadialGradient(sx, sy, r * 0.6, sx, sy, r * 4)
    bl.addColorStop(0, rgb(sunC, 0.42 * discA)); bl.addColorStop(1, rgb(sunC, 0))
    g.fillStyle = bl; g.fillRect(sx - r * 4, sy - r * 4, r * 8, r * 8)
    g.restore()
    // (added light, not paint over the sky: so the disc is always the brightest thing there, and as it
    // fades into the night it dims, rather than turning to a see-through coin with a ring)
    const dc = g.createRadialGradient(sx, sy, 0, sx, sy, r)
    dc.addColorStop(0, rgb(mixc(sunC, [255, 252, 238], 0.8), discA)); dc.addColorStop(0.6, rgb(mixc(sunC, [255, 246, 222], 0.45), discA * 0.9)); dc.addColorStop(0.85, rgb(sunC, discA * 0.55)); dc.addColorStop(1, rgb(sunC, 0))
    g.save(); g.globalCompositeOperation = 'lighter'
    g.fillStyle = dc; g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill()
    g.restore()
  }
  // the moon comes up as the year ends
  // (once the sun's disc has gone: one light in the sky at a time)
  const moonA = clamp01((t - 343) / 18) * (1 - discA)
  if (moonA > 0) {
    // (in the top left corner on a phone, above the finale's title; high on the right on a wide screen)
    const mx = W < 600 ? W * 0.13 : W * 0.9, my = W < 600 ? Math.max(40, H * 0.065) : H * 0.13, mr = Math.max(14, H * 0.032)
    const mg = g.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 5)
    mg.addColorStop(0, `rgba(255,240,200,${0.42 * moonA})`); mg.addColorStop(0.3, `rgba(255,236,200,${0.12 * moonA})`); mg.addColorStop(1, 'rgba(255,236,200,0)')
    g.fillStyle = mg; g.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10)
    // a crescent: the disc, less a slightly offset disc
    g.save(); g.beginPath(); g.arc(mx, my, mr, 0, Math.PI * 2); g.clip()
    g.fillStyle = `rgba(255,248,226,${moonA})`
    g.beginPath(); g.rect(mx - mr, my - mr, mr * 2, mr * 2); g.arc(mx + mr * 0.45, my - mr * 0.2, mr * 0.9, 0, Math.PI * 2); g.fill('evenodd')
    g.restore()
  }

  // the commits come back after a rainy spell, and so does the sun: a rainbow for a few days.
  // It is drawn across the screen, not over the far hills, so a camera high in the tree sees it.
  if (wx.bow > 0.02) {
    const cx = W * 0.5, cy = H * 1.1, R = Math.max(W * 0.54, H * 0.88), bw = Math.max(5, H * 0.012)
    g.lineWidth = bw + 0.8
    BOW.forEach((c, i) => { g.strokeStyle = `rgba(${c},${0.36 * wx.bow})`; g.beginPath(); g.arc(cx, cy, R - i * bw, Math.PI, Math.PI * 2); g.stroke() })
  }

  // clouds drift with the clock and with the scroll (none in a dry spell)
  const cloudA = (0.8 - 0.45 * p.dusk + over * 0.2) * (1 - wx.dry * 0.9)
  for (let i = 0; i < 4; i++) {
    const s = H * (0.028 + hash(i + 40) * 0.025)
    const speed = 6 + hash(i + 41) * 10
    const x = ((hash(i + 42) * (W + 600) + (o.still ? 0 : time * speed) + t * 3 * (1 + i * 0.2)) % (W + 600)) - 300
    const y = H * ((o.still ? 0.3 : 0.08) + hash(i + 43) * 0.26)
    // (thinner over the middle of the sky, where the tree stands: no cloud for a hat on the crown)
    const mid = 0.3 + 0.7 * clamp01((Math.abs(x - W / 2) - W * 0.08) / (W * 0.2))
    cloud(g, x, y, s, p.cloud, cloudA * (0.45 + hash(i + 44) * 0.35) * mid, i)
  }

  // far hills, with haze
  const haze = (c: RGB, k: number) => rgb(mixc(c, p.horizon, k))
  ridge(g, W, H, hz + H * 0.02, H * 0.05, 1.7, haze(p.far, 0.45), t * 0.4)
  ridge(g, W, H, hz + H * 0.07, H * 0.04, 4.2, haze(p.hill, 0.2), t * 0.8)
  // a soft band of mist where the hills meet the meadow
  const mist = g.createLinearGradient(0, hz + H * 0.02, 0, hz + H * 0.12)
  mist.addColorStop(0, rgb(p.horizon, 0)); mist.addColorStop(0.6, rgb(p.horizon, 0.25)); mist.addColorStop(1, rgb(p.horizon, 0))
  g.fillStyle = mist; g.fillRect(0, hz, W, H * 0.14)
}

/** How the ground and the grass take the weather: straw in a dry spell, dark and lush in the rain, faded in fog. */
function weathered(c: RGB, wx: Weather): RGB {
  if (wx.dry > 0) c = mixc(c, [206, 184, 106], wx.dry * 0.66)
  if (wx.rain > 0) c = mixc(c, [52, 96, 66], wx.rain * 0.32)
  if (wx.fog > 0) c = mixc(c, [182, 188, 176], wx.fog * 0.52)
  return c
}
/** How white the ground is: snowed under in a quiet winter stretch, a touch of frost in any winter. */
const whiteness = (wx: Weather, t: number) => Math.max(wx.snow, seasonMix(t).winter * 0.42)

/** The meadow the tree stands in, in the season's weather when the repo goes quiet. */
export function drawGround(g: CanvasRenderingContext2D, o: SceneOpts) {
  const { W, H, t } = o
  const p = palette(t)
  const wx = o.wx ?? CLEAR, white = whiteness(wx, t)
  const ground = weathered(p.ground, wx)
  const snowC: RGB = mixc([238, 243, 250], p.top, 0.25 * p.dusk + 0.1)
  const top = mixc(ground, snowC, white), bottom = mixc(mixc(ground, [20, 30, 25], 0.35), mixc(snowC, [150, 160, 190], 0.4), white)
  const grad = g.createLinearGradient(0, o.gy - H * 0.02, 0, H)
  grad.addColorStop(0, rgb(top)); grad.addColorStop(1, rgb(bottom))
  g.fillStyle = grad
  g.beginPath(); g.moveTo(0, H)
  for (let x = 0; x <= W + 12; x += 12) g.lineTo(x, groundY(o, x))
  g.lineTo(W, H); g.closePath(); g.fill()
  // the light catches the rim of the hill
  g.strokeStyle = rgb(mixc(top, [255, 244, 214], 0.35), 0.7); g.lineWidth = 2
  g.beginPath()
  for (let x = 0; x <= W + 12; x += 12) { const y = groundY(o, x) + 1; if (x) g.lineTo(x, y); else g.moveTo(x, y) }
  g.stroke()
  // the tree's shadow, thrown away from the sun
  const f = clamp01(t / 366)
  const lean = (0.5 - f) * 2
  const sh = g.createRadialGradient(o.cx + lean * H * 0.06, o.gy + 4, 2, o.cx + lean * H * 0.06, o.gy + 4, H * 0.16)
  sh.addColorStop(0, 'rgba(20,25,30,.28)'); sh.addColorStop(1, 'rgba(20,25,30,0)')
  g.save(); g.translate(0, o.gy); g.scale(1, 0.18); g.translate(0, -o.gy)
  g.fillStyle = sh; g.beginPath(); g.arc(o.cx + lean * H * 0.06, o.gy + 4, H * 0.16, 0, Math.PI * 2); g.fill()
  g.restore()
}

/** Grass, wildflowers, and the weather. Painted after the tree. */
export function drawFront(g: CanvasRenderingContext2D, o: SceneOpts) {
  const { W, H, t, time } = o
  const p = palette(t)
  const wx = o.wx ?? CLEAR, mix = seasonMix(t), white = whiteness(wx, t)
  const over = Math.min(1, wx.snow + wx.rain + wx.fog)
  const k = Math.min(1.4, Math.max(0.7, H / 800))
  // (in a dry spell the air is dead still: not a blade moves)
  const wind = (x: number) => o.still ? 0 : (Math.sin(time * 1.7 + x * 0.02) * 3 + Math.sin(time * 0.6 + x * 0.004) * 2) * (1 - wx.dry)
  const grass = mixc(weathered(p.grass, wx), [236, 241, 248], white * 0.85)
  const dark = mixc(grass, [20, 40, 20], 0.35)
  g.lineCap = 'round'
  const bl = blades(W), hk = k * (1 - wx.snow * 0.6) * (1 - wx.dry * 0.18)
  // (once the camera has climbed off the ground there is no grass to draw)
  const grounded = o.gy < H + 60 * k
  for (let b = 0; grounded && b < SHADES * 2; b++) {
    g.strokeStyle = rgb(mixc(dark, grass, ((b % SHADES) + 0.5) / SHADES))
    g.lineWidth = b < SHADES ? 1.65 : 2.15
    g.beginPath()
    for (let n = 0; n < bl.x.length; n++) {
      if (bl.bucket[n] !== b) continue
      const x = bl.x[n], y = groundY(o, x) + bl.dy[n], h = bl.h[n] * hk, w = wind(x)
      g.moveTo(x, y); g.quadraticCurveTo(x + w * 0.4, y - h * 0.6, x + w + bl.lean[n], y - h)
    }
    g.stroke()
  }
  // wildflowers in spring and summer (they shrivel in a dry spell)
  const bloom = clamp01((t - 85) / 20) * clamp01((260 - t) / 25) * (1 - Math.max(wx.snow, wx.dry * 0.85))
  if (bloom > 0 && grounded) {
    const cols = ['#fff4f8', '#ffd84d', '#f6a6c8', '#c9b6ff', '#ffffff']
    const n = Math.floor(W / 22)
    // petals by colour, then all the hearts in one go
    for (let c = 0; c <= cols.length; c++) {
      g.fillStyle = c < cols.length ? cols[c] : '#ffcf3a'
      g.beginPath()
      for (let i = c < cols.length ? c : 0; i < n; i += c < cols.length ? cols.length : 1) {
        if (hash(i + 900) > bloom) continue
        const x = hash(i + 901) * W
        if (Math.abs(x - o.cx) < 30) continue
        const y = groundY(o, x) + 4 + hash(i + 902) * H * 0.06
        const r = (2 + hash(i + 903) * 2) * k * (c < cols.length ? 1 : 0.35)
        const fx = x + wind(x) * 0.3, fy = y - 6 * k
        g.moveTo(fx + r, fy); g.arc(fx, fy, r, 0, Math.PI * 2)
      }
      g.fill()
    }
  }
  if (o.still) return

  // Everything below drifts or falls across the screen. It slides a little as the camera pans
  // (nearer things more), so climbing the tree feels like moving through the air, not past a sticker.
  const panX = o.cx, panY = o.gy
  // close on the tree, a snowflake the size of a pixel would read as dust: size things with the leaves
  const nz = Math.min(2, Math.max(0.8, Math.sqrt((o.leaf ?? 34) / 34)))
  const wrap = (v: number, n: number) => ((v % n) + n) % n

  // pollen on the air in spring and summer, when the weather is clear
  const motes = clamp01(mix.spring + mix.summer) * (1 - over) * (1 - wx.dry)
  if (motes > 0.02) {
    for (let i = 0; i < 26; i++) {
      const x = wrap(hash(i + 300) * W + Math.sin(time * 0.3 + i) * 40 + time * 8 + panX * 0.25, W)
      const y = wrap(hash(i + 301) * H + Math.sin(time * 0.7 + i * 2) * 14 + panY * 0.25, H)
      const a = motes * (0.35 + 0.35 * Math.sin(time * 2 + i * 3))
      if (a <= 0.02) continue
      g.fillStyle = `rgba(255,252,230,${a * 0.8})`; g.beginPath(); g.arc(x, y, 1.6 * nz, 0, Math.PI * 2); g.fill()
    }
  }
  // autumn leaves blow across the meadow
  // (more of them come down in the fog, and none once the snow has them)
  const fall = clamp01((t - 255) / 20) * clamp01((350 - t) / 20) * (1 + wx.fog * 0.7) * (1 - wx.snow)
  for (let i = 0; i < Math.round(14 * fall); i++) {
    // every fourth one is close to the camera: as big as a leaf on the tree, and faster
    const near = i % 4 === 3, z = (near ? 2.8 : 1.15) * nz, par = near ? 0.9 : 0.4
    const sp = (40 + hash(i + 600) * 50) * (near ? 1.5 : 1)
    const x = wrap(hash(i + 601) * (W + 200) + time * sp + panX * par, W + 200) - 100
    const y = wrap(hash(i + 602) * H * 0.8 + time * (25 + hash(i + 603) * 25) * (near ? 1.5 : 1) + panY * par, H * 0.95)
    const a = time * (1.5 + hash(i + 604) * 2) + i
    // a painted leaf, tumbling: it turns its face to us and away
    const turn = Math.sin(a * 0.7), lw = 12 * (LEAF.w / LEAF.len), lh = lw * (LEAF.h / LEAF.w)
    g.save(); g.translate(x, y + Math.sin(time * 2 + i) * 20); g.rotate(a); g.scale(z, z * (turn < 0 ? -1 : 1) * (Math.abs(turn) * 0.8 + 0.2))
    g.drawImage(leafBit(FALLEN[i % 4]), -lw / 2, -lh / 2, lw, lh)
    g.restore()
  }
  // snow: a quiet stretch in winter
  if (wx.snow > 0.01) {
    for (let b = 0; b < 4; b++) {
      g.fillStyle = `rgba(255,255,255,${wx.snow * (0.45 + 0.5 * (0.4 + (b + 0.5) * 0.225))})`
      g.beginPath()
      for (let i = 0; i < 160; i++) {
        const depth = 0.4 + hash(i + 700) * 0.9
        if (Math.min(3, Math.floor((depth - 0.4) / 0.225)) !== b) continue
        const x = wrap(hash(i + 701) * W + Math.sin(time * 0.8 + i) * 18 * depth + time * 12 * depth + panX * 0.45 * depth, W)
        const y = wrap(hash(i + 702) * H + time * 38 * depth + panY * 0.45 * depth, H)
        const r = (0.9 + depth * 1.9) * nz
        g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2)
      }
      g.fill()
    }
    // a few big soft flakes close to the camera, out of focus
    g.globalAlpha = Math.min(1, wx.snow * 0.8)
    for (let i = 0; i < 12; i++) {
      const x = wrap(hash(i + 741) * W + Math.sin(time * 0.6 + i * 2.3) * 40 + time * 22 + panX * 0.9, W)
      const y = wrap(hash(i + 742) * H + time * (86 + hash(i + 743) * 30) + panY * 0.9, H + 40) - 20
      const r = (4 + hash(i + 744) * 3.5) * nz * 1.5
      g.drawImage(flakeBit(), x - r, y - r, r * 2, r * 2)
    }
    g.globalAlpha = 1
  }
  // rain: a quiet stretch in spring. Sheets of slanted streaks, the nearer ones longer and brighter.
  if (wx.rain > 0.01) {
    const n = Math.round(70 * Math.min(1.7, Math.max(0.6, (W * H) / 9e5)))
    for (let b = 0; b < 3; b++) {
      const depth = [0.6, 1, 2.2][b]
      g.strokeStyle = `rgba(222,234,248,${wx.rain * [0.3, 0.5, 0.34][b]})`; g.lineWidth = [1, 1.5, 2.4][b] * nz
      g.beginPath()
      for (let i = 0; i < (b === 2 ? Math.round(n / 5) : n); i++) {
        const sp = (780 + hash(i + 811 + b * 97) * 360) * depth, len = (18 + hash(i + 812 + b * 31) * 18) * depth * nz
        const y = wrap(hash(i + 813 + b * 53) * (H + 80) + time * sp + panY * 0.5 * depth, H + 80) - 40
        const x = wrap(hash(i + 814 + b * 71) * (W + 160) - time * sp * 0.2 + panX * 0.5 * depth, W + 160) - 80
        g.moveTo(x + len * 0.2, y - len); g.lineTo(x, y)
      }
      g.stroke()
    }
  }
  // a dry spell: a quiet stretch in summer. Dust hangs in the heat and drifts up.
  if (wx.dry > 0.01) {
    g.fillStyle = `rgba(255,232,170,${0.5 * wx.dry})`
    g.beginPath()
    for (let i = 0; i < 38; i++) {
      const x = wrap(hash(i + 851) * W + Math.sin(time * 0.22 + i * 1.7) * 36 + time * 5 + panX * 0.3, W)
      const y = wrap(hash(i + 852) * H - time * (6 + hash(i + 853) * 9) + panY * 0.3, H)
      const r = (0.9 + hash(i + 854) * 1.5) * nz
      g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2)
    }
    g.fill()
  }
}

// grass blades for a given width: where each stands, how tall, and which batch it is drawn in
const SHADES = 6
let bladeCache: { W: number; x: Float32Array; dy: Float32Array; h: Float32Array; lean: Float32Array; bucket: Uint8Array } | null = null
function blades(W: number) {
  if (bladeCache && bladeCache.W === W) return bladeCache
  const xs: number[] = [], idx: number[] = []
  for (let i = 0, x = -4; x < W + 6; i++, x += 4 + hash(i) * 5) { xs.push(x); idx.push(i) }
  const n = xs.length
  const c = { W, x: new Float32Array(xs), dy: new Float32Array(n), h: new Float32Array(n), lean: new Float32Array(n), bucket: new Uint8Array(n) }
  idx.forEach((i, j) => {
    c.dy[j] = 2 + hash(i + 3) * 6
    c.h[j] = 5 + hash(i + 7) * 11
    c.lean[j] = (hash(i + 17) - 0.5) * 5
    c.bucket[j] = Math.min(SHADES - 1, Math.floor(hash(i + 11) * SHADES)) + (hash(i + 13) < 0.5 ? 0 : SHADES)
  })
  return (bladeCache = c)
}

let glow: HTMLCanvasElement | null = null
/** A soft warm glow, for the lanterns at the year's end. Drawn once, stamped many times. */
export function glowSprite() {
  if (glow) return glow
  glow = document.createElement('canvas'); glow.width = glow.height = 48
  const n = glow.getContext('2d')!
  const gl = n.createRadialGradient(24, 24, 0, 24, 24, 24)
  gl.addColorStop(0, 'rgba(255,220,110,.5)'); gl.addColorStop(1, 'rgba(255,220,110,0)')
  n.fillStyle = gl; n.fillRect(0, 0, 48, 48)
  return glow
}

let grainC: HTMLCanvasElement | null = null
/** Film grain and a vignette over everything: the last thing painted. */
export function drawPost(g: CanvasRenderingContext2D, W: number, H: number, time: number, o: { frost?: number; vignette?: number } = {}) {
  const vg = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.8)
  vg.addColorStop(0, 'rgba(10,8,30,0)'); vg.addColorStop(1, `rgba(10,8,30,${o.vignette ?? 0.38})`)
  g.fillStyle = vg; g.fillRect(0, 0, W, H)
  if (o.frost && o.frost > 0.01) {
    const fg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75)
    fg.addColorStop(0, 'rgba(235,245,255,0)'); fg.addColorStop(1, `rgba(235,245,255,${0.55 * o.frost})`)
    g.fillStyle = fg; g.fillRect(0, 0, W, H)
  }
  try {
    if (!grainC) {
      grainC = document.createElement('canvas'); grainC.width = grainC.height = 160
      const n = grainC.getContext('2d')!, img = n.createImageData(160, 160)
      for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255 }
      n.putImageData(img, 0, 0)
    }
    const pat = g.createPattern(grainC, 'repeat')!
    pat.setTransform(new DOMMatrix().translate((hash(Math.floor(time * 24)) * 160) | 0, (hash(Math.floor(time * 24) + 1) * 160) | 0))
    g.save(); g.globalAlpha = 0.045; g.globalCompositeOperation = 'overlay'; g.fillStyle = pat; g.fillRect(0, 0, W, H); g.restore()
  } catch { /* no grain */ }
}
