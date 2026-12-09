// The world around the tree. The year plays out as one long day: dawn in January, high noon in
// summer, golden hour in autumn, dusk in December. Everything here is scenery; none of it is data,
// except the snow, which only falls in real stretches with no commits.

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
  snow: number; still?: boolean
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

function cloud(g: CanvasRenderingContext2D, x: number, y: number, s: number, c: RGB, a: number) {
  g.fillStyle = rgb(c, a)
  g.beginPath()
  for (const [dx, dy, r] of [[0, 0, 1], [0.9, 0.15, 0.75], [-0.9, 0.2, 0.7], [0.4, -0.45, 0.8], [-0.35, -0.3, 0.6], [1.6, 0.35, 0.45], [-1.55, 0.4, 0.42]]) {
    g.moveTo(x + dx * s + r * s, y + dy * s); g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2)
  }
  g.fill()
  g.fillStyle = rgb([255, 255, 255], a * 0.35)
  g.beginPath(); g.ellipse(x - 0.2 * s, y - 0.5 * s, s * 0.9, s * 0.35, 0, 0, Math.PI * 2); g.fill()
}

/** Sky, sun and moon, stars, clouds and the far hills. Painted before the tree. */
export function drawBack(g: CanvasRenderingContext2D, o: SceneOpts) {
  const { W, H, t, time } = o
  const p = palette(t)
  if (o.snow > 0) { const grey: RGB = [150, 160, 178]; p.top = mixc(p.top, grey, o.snow * 0.7); p.mid = mixc(p.mid, [190, 198, 212], o.snow * 0.7); p.horizon = mixc(p.horizon, [222, 226, 234], o.snow * 0.6); p.cloud = mixc(p.cloud, [205, 210, 222], o.snow) }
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
  const glowR = H * (0.35 + 0.25 * low)
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, glowR)
  glow.addColorStop(0, rgb(sunC, 0.55 * (1 - o.snow * 0.8))); glow.addColorStop(0.25, rgb(sunC, 0.18 * (1 - o.snow * 0.8))); glow.addColorStop(1, rgb(sunC, 0))
  g.fillStyle = glow; g.fillRect(0, 0, W, H)
  // rays of light, turning slowly
  const rayA = (1 - o.snow) * (0.06 + 0.06 * low)
  if (rayA > 0.01) {
    g.save(); g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (o.still ? 0 : time * 0.03) + hash(i + 70)
      const w = 0.05 + hash(i + 71) * 0.08, L = H * 1.3
      const ray = g.createRadialGradient(sx, sy, 0, sx, sy, L)
      ray.addColorStop(0, rgb(sunC, rayA * (0.6 + hash(i + 72) * 0.6))); ray.addColorStop(1, rgb(sunC, 0))
      g.fillStyle = ray; g.beginPath(); g.moveTo(sx, sy); g.arc(sx, sy, L, a - w, a + w); g.closePath(); g.fill()
    }
    g.restore()
  }
  if (sy < hz + H * 0.06 && o.snow < 0.6) {
    g.fillStyle = rgb(sunC); g.beginPath(); g.arc(sx, sy, Math.max(14, H * 0.035), 0, Math.PI * 2); g.fill()
  }
  // the moon comes up as the year ends
  const moonA = clamp01((t - 335) / 25)
  if (moonA > 0) {
    const mx = W * 0.82, my = H * 0.14, mr = Math.max(12, H * 0.028)
    const mg = g.createRadialGradient(mx, my, 0, mx, my, mr * 5)
    mg.addColorStop(0, `rgba(230,230,255,${0.25 * moonA})`); mg.addColorStop(1, 'rgba(230,230,255,0)')
    g.fillStyle = mg; g.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10)
    // a crescent: the disc, less a slightly offset disc
    g.save(); g.beginPath(); g.arc(mx, my, mr, 0, Math.PI * 2); g.clip()
    g.fillStyle = `rgba(250,246,230,${moonA})`
    g.beginPath(); g.rect(mx - mr, my - mr, mr * 2, mr * 2); g.arc(mx + mr * 0.45, my - mr * 0.2, mr * 0.9, 0, Math.PI * 2); g.fill('evenodd')
    g.restore()
  }

  // clouds drift with the clock and with the scroll
  const cloudA = 0.8 - 0.45 * p.dusk + o.snow * 0.2
  for (let i = 0; i < 4; i++) {
    const s = H * (0.028 + hash(i + 40) * 0.025)
    const speed = 6 + hash(i + 41) * 10
    const x = ((hash(i + 42) * (W + 600) + (o.still ? 0 : time * speed) + t * 3 * (1 + i * 0.2)) % (W + 600)) - 300
    const y = H * ((o.still ? 0.3 : 0.08) + hash(i + 43) * 0.26)
    cloud(g, x, y, s, p.cloud, cloudA * (0.45 + hash(i + 44) * 0.35))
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

/** The meadow the tree stands in, with snow when the repo goes quiet. */
export function drawGround(g: CanvasRenderingContext2D, o: SceneOpts) {
  const { W, H, t } = o
  const p = palette(t)
  const snowC: RGB = mixc([238, 243, 250], p.top, 0.25 * p.dusk + 0.1)
  const top = mixc(p.ground, snowC, o.snow), bottom = mixc(mixc(p.ground, [20, 30, 25], 0.35), mixc(snowC, [150, 160, 190], 0.4), o.snow)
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
  const k = Math.min(1.4, Math.max(0.7, H / 800))
  const wind = (x: number) => o.still ? 0 : Math.sin(time * 1.7 + x * 0.02) * 3 + Math.sin(time * 0.6 + x * 0.004) * 2
  const grass = mixc(p.grass, [236, 241, 248], o.snow * 0.85)
  const dark = mixc(grass, [20, 40, 20], 0.35)
  g.lineCap = 'round'
  const bl = blades(W), hk = k * (1 - o.snow * 0.6)
  for (let b = 0; b < SHADES * 2; b++) {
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
  // wildflowers in spring and summer
  const bloom = clamp01((t - 85) / 20) * clamp01((260 - t) / 25) * (1 - o.snow)
  if (bloom > 0) {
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

  // drifting motes: pollen by day, fireflies at dusk
  const motes = 0.4 + 0.6 * Math.max(clamp01((t - 90) / 40) * clamp01((290 - t) / 40), clamp01((t - 320) / 30))
  const fire = clamp01((t - 320) / 30)
  for (let i = 0; i < 26; i++) {
    const x = (hash(i + 300) * W + Math.sin(time * 0.3 + i) * 40 + time * 8) % W
    const y = o.gy - H * (0.05 + hash(i + 301) * 0.5) + Math.sin(time * 0.7 + i * 2) * 14
    const a = motes * (0.35 + 0.35 * Math.sin(time * 2 + i * 3))
    if (a <= 0.02) continue
    const r = fire ? 2.2 : 1.6
    const c = fire ? `rgba(255,226,120,${a})` : `rgba(255,252,230,${a * 0.8})`
    if (fire) { g.globalAlpha = clamp01(a); g.drawImage(glowSprite(), x - 10, y - 10, 20, 20); g.globalAlpha = 1 }
    g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill()
  }
  // autumn leaves blow across the meadow
  const fall = clamp01((t - 255) / 20) * clamp01((350 - t) / 20)
  for (let i = 0; i < Math.round(14 * fall); i++) {
    const sp = 40 + hash(i + 600) * 50
    const x = ((hash(i + 601) * (W + 200) + time * sp) % (W + 200)) - 100
    const y = ((hash(i + 602) * H * 0.8 + time * (25 + hash(i + 603) * 25)) % (H * 0.95))
    const a = time * (1.5 + hash(i + 604) * 2) + i
    g.save(); g.translate(x, y + Math.sin(time * 2 + i) * 20); g.rotate(a); g.scale(1, Math.abs(Math.sin(a * 0.7)) + 0.2)
    g.fillStyle = ['#d9642b', '#e8a43a', '#b8452a', '#c98a2e'][i % 4]
    g.beginPath(); g.moveTo(-6, 0); g.quadraticCurveTo(0, -5, 6, 0); g.quadraticCurveTo(0, 5, -6, 0); g.fill()
    g.restore()
  }
  // snow, in real quiet stretches only
  if (o.snow > 0.01) {
    for (let b = 0; b < 4; b++) {
      g.fillStyle = `rgba(255,255,255,${o.snow * (0.45 + 0.5 * (0.4 + (b + 0.5) * 0.225))})`
      g.beginPath()
      for (let i = 0; i < 160; i++) {
        const depth = 0.4 + hash(i + 700) * 0.9
        if (Math.min(3, Math.floor((depth - 0.4) / 0.225)) !== b) continue
        const x = ((hash(i + 701) * W + Math.sin(time * 0.8 + i) * 18 * depth + time * 12 * depth) % W + W) % W
        const y = ((hash(i + 702) * H + time * 38 * depth) % H)
        const r = 0.9 + depth * 1.9
        g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2)
      }
      g.fill()
    }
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
/** A soft warm glow, for fireflies and lanterns. Drawn once, stamped many times. */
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
