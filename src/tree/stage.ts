// How a frame gets to the screen cheaply. The picture is split into layers:
//  - the scenery (sky, sun, hills, ground) on its own opaque canvas at a lower resolution. It is all
//    soft gradients, so the lower resolution doesn't show, and it costs a fraction of the pixels;
//  - the tree, grass, weather and effects on a transparent canvas at screen resolution;
//  - grain, vignette and frost as CSS layers, which the compositor blends for free.
// A governor watches the real frame rate and trades resolution for smoothness on slower machines.

/** Quality steps, best first: the cap on the tree canvas's pixel ratio, and the scenery's scale. */
const LEVELS = [
  { dpr: 2, sky: 1 },
  { dpr: 1.5, sky: 0.8 },
  { dpr: 1.25, sky: 0.65 },
  { dpr: 1, sky: 0.5 },
  { dpr: 0.8, sky: 0.4 },
]
const LAST = LEVELS.length - 1
// read once at startup: the app rewrites the address bar after loading a year
const PARAMS = new URLSearchParams(location.search)

export class Governor {
  level = 0
  /** Set from ?q=0..4 to pin a level (for testing); the governor then never moves. */
  readonly pinned: boolean
  private hist: number[] = []
  private since = 0
  private smooth = 0
  /** The best level this machine has held. An upgrade that fails raises it. */
  private best = 0
  private tried = -1
  /** The display's own frame interval, measured from requestAnimationFrame. */
  vsync = 1000 / 60
  /** On a 120 Hz (or faster) screen that we can't fill, draw every other refresh: an even 60 beats an uneven 90. */
  capped = false
  private raw: number[] = []
  private seen = 0
  private lastTick = 0
  private lastDraw = 0

  constructor() {
    const q = PARAMS.get('q')
    this.pinned = q !== null && q !== '' && !isNaN(+q)
    if (this.pinned) this.level = Math.max(0, Math.min(LAST, Math.round(+q!)))
    // phones and tablets have dense screens and small GPUs: start a step down and let it climb
    else if (matchMedia('(pointer: coarse)').matches && (window.devicePixelRatio || 1) > 1.5) this.level = 1
  }
  /** Pixel ratio for the tree canvas. */
  get dpr() { return Math.min(window.devicePixelRatio || 1, LEVELS[this.level].dpr) }
  /** Pixels per CSS pixel for the scenery canvas. */
  get skyScale() { return Math.min(window.devicePixelRatio || 1, 1) * LEVELS[this.level].sky }
  /** 1 at full quality, down to 0 at the lowest step: for the tree's own detail. */
  get quality() { return 1 - this.level / LAST }
  /** Glass blur behind the HUD is dropped on the two lowest steps. */
  get lowFx() { return this.level >= LAST - 1 }

  /** Call on every requestAnimationFrame. False means skip drawing this one (we're pacing to half the refresh). */
  due(now: number) {
    const d = now - this.lastTick
    this.lastTick = now
    if (d > 2 && d < 100) {
      this.raw.push(d)
      if (this.raw.length >= 60) {
        // the refresh interval is about the shortest common gap: slow frames only make gaps longer, and
        // the odd early callback is rarer than one in five. Two windows in a row must agree.
        const v = this.raw.sort((a, b) => a - b)[12]
        this.vsync = Math.abs(v - this.seen) < 2 ? v : Math.max(v, this.vsync)
        this.seen = v
        this.raw = []
      }
    }
    if (this.capped && now - this.lastDraw < this.vsync * 2 - 2) return false
    this.lastDraw = now
    return true
  }

  /** Feed one drawn frame's interval in ms. Returns true when the level changed. */
  frame(ms: number) {
    if (this.pinned || ms <= 0 || ms > 250) return false // a stall (tab switch, GC, resize), not a trend
    this.hist.push(ms)
    if (this.hist.length > 30) this.hist.shift()
    this.since += ms
    if (this.hist.length < 30 || this.since < 800) return false
    const s = [...this.hist].sort((a, b) => a - b)
    const median = s[15], p90 = s[27]
    // a fast screen we keep missing: pace to every other refresh before giving up any resolution
    if (!this.capped && this.vsync < 12 && this.hist.filter((x) => x > this.vsync * 1.5).length > 6) {
      this.capped = true
      this.hist = []; this.since = 0; this.smooth = 0
      return false
    }
    // below ~48 fps: step down
    if (median > 21 && this.level < LAST) {
      if (this.tried === this.level && this.since < 5000) this.best = this.level + 1 // the last upgrade didn't hold
      this.set(this.level + 1)
      return true
    }
    // steady 60 (or better) for a few seconds: try a step up, unless that step already failed here
    this.smooth = p90 < 18.5 ? this.smooth + ms : 0
    if (this.smooth > 4000 && this.level > this.best) {
      this.set(this.level - 1)
      this.tried = this.level
      return true
    }
    return false
  }
  private set(l: number) { this.level = l; this.hist = []; this.since = 0; this.smooth = 0 }
}

/** Size a canvas to W x H CSS pixels at `scale` device pixels each, and return its context, scaled to CSS pixels. */
export function fitCanvas(c: HTMLCanvasElement, g: CanvasRenderingContext2D, W: number, H: number, scale: number) {
  const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale))
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
  g.setTransform(w / W, 0, 0, h / H, 0, 0)
  return g
}

/** Clear a transparent canvas, whatever its transform. */
export function clear(g: CanvasRenderingContext2D) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.restore()
}

let grain: string | null = null
/** A tile of film grain for the CSS grain layer: specks of light and dark, made once. */
export function grainTile() {
  if (grain) return grain
  try {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const n = c.getContext('2d')!, img = n.createImageData(128, 128)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 2 - 1
      const w = v > 0 ? 255 : 0
      img.data[i] = img.data[i + 1] = img.data[i + 2] = w
      img.data[i + 3] = Math.round(Math.abs(v) * 13)
    }
    n.putImageData(img, 0, 0)
    grain = `url(${c.toDataURL('image/png')})`
  } catch { grain = 'none' }
  return grain
}

/** A small FPS meter, shown with ?fps, so a slow machine can be checked by eye. It also shows how
 *  long each part of the frame takes to issue on the main thread (laps), averaged over half a second. */
export class Meter {
  private el: HTMLDivElement | null = null
  private acc = 0
  private n = 0
  private t0 = 0
  private laps = new Map<string, number>()
  readonly on: boolean
  constructor(parent: HTMLElement | null) {
    this.on = !!parent && PARAMS.has('fps')
    if (!this.on) return
    this.el = document.createElement('div')
    this.el.className = 'fpsmeter'
    parent!.appendChild(this.el)
  }
  /** Start timing a frame's work. */
  start() { if (this.on) this.t0 = performance.now() }
  /** Close the current lap under a name. */
  lap(name: string) {
    if (!this.on) return
    const now = performance.now()
    this.laps.set(name, (this.laps.get(name) ?? 0) + now - this.t0)
    this.t0 = now
  }
  frame(ms: number, gov: Governor) {
    if (!this.el || ms > 250) return
    this.acc += ms; this.n++
    if (this.acc < 500) return
    const laps = [...this.laps].map(([k, v]) => `${k} ${(v / this.n).toFixed(1)}`).join(' · ')
    // the refresh rate is only knowable when frames keep up with it, so name it only for fast screens
    const hz = gov.vsync < 14 ? ` (${Math.round(1000 / gov.vsync)} Hz screen${gov.capped ? ', paced to half' : ''})` : ''
    this.el.textContent = `${Math.round((1000 * this.n) / this.acc)} fps${hz} · q${gov.level} · ${gov.dpr.toFixed(2)}x${laps ? ` · ms: ${laps}` : ''}`
    this.acc = 0; this.n = 0; this.laps.clear()
  }
  dispose() { this.el?.remove() }
}
