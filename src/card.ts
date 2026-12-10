import type { YearData } from './data'
import { fmtDate } from './data'
import { buildTree } from './tree/model'
import { drawTree, fit } from './tree/draw'
import { drawBack, drawFront, drawGround, drawPost } from './tree/scene'
import { CROWN_T, factsOf, skyOf } from './highlights'
import { paintIcon } from './icons'

export const PLAY_URL = 'robertg761.github.io/commit-tree'
export const APP_NAME = 'Commit Tree'
export const CARD_W = 1080, CARD_H = 1350

const SERIF = '"Fraunces Variable", "Iowan Old Style", Georgia, serif'
const SANS = '"Inter Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'

/** The card's typefaces, loaded (a card drawn before them would set its words in the fallback faces). */
export const cardFonts = () => document.fonts.ready.then(() => Promise.all([document.fonts.load('800 80px "Fraunces Variable"'), document.fonts.load('600 24px "Inter Variable"')])).catch(() => {}).then(() => undefined)

/** The card drawn ahead of time (while the finale is up), so the share screen has it the moment it opens. One at a
    time: asking again for the same year hands back the same drawing. */
let aheadFor: YearData | null = null
let aheadJob: Promise<{ c: HTMLCanvasElement; blob: Blob | null }> | null = null
export const cardDrawn = (data: YearData) => aheadFor === data && aheadJob !== null
export function drawCardAhead(data: YearData) {
  if (aheadFor === data && aheadJob) return aheadJob
  aheadFor = data
  aheadJob = cardFonts().then(() => {
    const c = document.createElement('canvas')
    drawCard(c, data)
    // (encoded off the main thread)
    return new Promise<{ c: HTMLCanvasElement; blob: Blob | null }>((r) => c.toBlob((b) => r({ c, blob: b }), 'image/png'))
  })
  return aheadJob
}

/** The shareable 1080x1350 card: the finished tree under the sky of its name, its name and why,
 *  and the three numbers the finale showed. */
export function drawCard(canvas: HTMLCanvasElement, data: YearData) {
  canvas.width = CARD_W; canvas.height = CARD_H
  const g = canvas.getContext('2d')!
  const r = data.repo
  const model = buildTree(data)
  const name = model.name
  const serif = (w: number, s: number) => `${w} ${s}px ${SERIF}`
  const sans = (w: number, s: number) => `${w} ${s}px ${SANS}`
  const P = 64
  /** Shrink a line until it fits the width. */
  const fitText = (text: string, max: number, w: number, size: number, face = sans) => {
    let s = size
    g.font = face(w, s)
    while (g.measureText(text).width > max && s > 12) { s -= 1; g.font = face(w, s) }
    return s
  }

  // the words first, from the numbers up (a second line of why pushes the name up), so the tree can
  // stand on the ground just above them, never behind them
  const gy0 = CARD_H - 196
  const parts = name.why.map((w) => { const i = w.indexOf(':'); return [w.slice(0, i + 1), w.slice(i + 1)] })
  const sz = 27
  const widthOf = (p: string[]) => { g.font = sans(800, sz); const a = g.measureText(p[0]).width; g.font = sans(500, sz); return a + g.measureText(p[1]).width }
  const sep = '   ·   '
  g.font = sans(500, sz)
  const one = widthOf(parts[0]) + g.measureText(sep).width + widthOf(parts[1]) <= CARD_W - 2 * P
  const whyY = gy0 - 112 - (one ? 0 : 38)
  const nameY = whyY - 56, whoseY = nameY - 96
  const ground = whoseY - 64

  // the sky of the name's hour, the tree in its autumn best, the meadow
  const skyT = skyOf(name.word)
  const v = fit(model, CARD_W - 120, CARD_H, ground / CARD_H, 0.085)
  const scene = { t: skyT, time: 0, W: CARD_W, H: CARD_H, gy: v.gy, cx: v.x0, still: true }
  drawBack(g, scene)
  drawGround(g, scene)
  drawTree(g, model, model.end + 3, CARD_W, CARD_H, v, { weather: false, still: true, sceneT: CROWN_T, skyT, background: false })
  drawFront(g, scene)

  // the words sit on a deep fade of the sky's own colour, dense by the time they start
  const f0 = ground - 30, f1 = whoseY - 40
  const shade = g.createLinearGradient(0, f0, 0, CARD_H)
  const at = (y: number) => Math.max(0, Math.min(1, (y - f0) / (CARD_H - f0)))
  shade.addColorStop(0, 'rgba(24,18,48,0)'); shade.addColorStop(at(f1), 'rgba(22,16,42,.84)'); shade.addColorStop(at(f1 + 120), 'rgba(20,14,38,.92)'); shade.addColorStop(1, 'rgba(18,12,34,.95)')
  g.fillStyle = shade; g.fillRect(0, f0, CARD_W, CARD_H - f0)
  const top = g.createLinearGradient(0, 0, 0, 220)
  top.addColorStop(0, 'rgba(20,16,44,.5)'); top.addColorStop(1, 'rgba(20,16,44,0)')
  g.fillStyle = top; g.fillRect(0, 0, CARD_W, 220)
  drawPost(g, CARD_W, CARD_H, 0, { vignette: 0.28 })

  const cream = '#fff8ea', soft = 'rgba(255,241,221,.92)', pale = '#ffe3b5'
  g.textBaseline = 'alphabetic'
  g.shadowColor = 'rgba(12,10,30,.55)'; g.shadowBlur = 14
  // header: the app and the year, and what was counted
  g.fillStyle = pale; g.font = sans(750, 24); g.letterSpacing = '6px'
  g.fillText(`${APP_NAME.toUpperCase()} · ${data.year}`, P, 84)
  g.letterSpacing = '0px'
  g.textAlign = 'right'; g.fillStyle = 'rgba(255,241,221,.8)'
  const scope = `${r ? `${r.branch} branch, no merges` : 'public repos'} · to ${fmtDate(data.sim.lastDay)}`
  fitText(scope, 460, 550, 22); g.fillText(scope, CARD_W - P, 84)
  g.textAlign = 'left'

  // whose year, the name, and why
  const put = (p: string[], x: number, yy: number) => { g.font = sans(800, sz); g.fillStyle = cream; g.fillText(p[0], x, yy); const a = g.measureText(p[0]).width; g.font = sans(500, sz); g.fillStyle = soft; g.fillText(p[1], x + a, yy); return x + a + g.measureText(p[1]).width }
  if (one) { const x = put(parts[0], P, whyY); g.font = sans(500, sz); g.fillStyle = 'rgba(255,241,221,.6)'; g.fillText(sep, x, whyY); put(parts[1], x + g.measureText(sep).width, whyY) }
  else { put(parts[0], P, whyY); put(parts[1], P, whyY + 38) }
  g.save()
  g.shadowColor = 'rgba(255,196,110,.5)'; g.shadowBlur = 44
  g.fillStyle = cream
  fitText(name.title, CARD_W - 2 * P, 800, 96, serif)
  g.fillText(name.title, P - 4, nameY)
  g.restore()
  g.fillStyle = soft
  const whose = r ? `${r.fullName} in ${data.year} grew into` : `@${data.owner}\u2019s ${data.year} on GitHub grew into`
  fitText(whose, CARD_W - 2 * P, 600, 32); g.fillText(whose, P, whoseY)

  // the three numbers, on an even grid with hairlines between
  const facts = factsOf(data)
  const colW = (CARD_W - 2 * P) / 3
  facts.forEach((f, i) => {
    const x = P + i * colW + (i ? 28 : 0)
    if (i) { g.save(); g.shadowBlur = 0; g.fillStyle = 'rgba(255,241,221,.22)'; g.fillRect(P + i * colW, gy0 - 62, 2, 96); g.restore() }
    const ic = document.createElement('canvas'); ic.width = ic.height = 128
    paintIcon(ic.getContext('2d')!, f.icon, model)
    g.save(); g.shadowBlur = 8; g.drawImage(ic, x - 6, gy0 - 58, 52, 52); g.restore()
    g.fillStyle = cream; fitText(f.n, colW - 100, 800, 66, serif); g.fillText(f.n, x + 50, gy0)
    g.fillStyle = soft; g.font = sans(600, 25); g.fillText(f.label, x, gy0 + 40)
  })
  // the way to grow your own
  g.font = sans(500, 29); g.fillStyle = 'rgba(255,241,221,.78)'
  const lead = 'Grow your own at '
  g.fillText(lead, P, CARD_H - 62)
  const lw = g.measureText(lead).width
  g.font = sans(750, 29); g.fillStyle = cream; g.fillText(PLAY_URL, P + lw, CARD_H - 62)
  g.shadowBlur = 0; g.shadowColor = 'transparent'
}
