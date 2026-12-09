import type { YearData } from './data'
import { fmtDate, fmtNum } from './data'
import { buildTree } from './tree/model'
import { drawTree, fit } from './tree/draw'
import { drawPost } from './tree/scene'

export const PLAY_URL = 'robertg761.github.io/commit-tree'
export const APP_NAME = 'Commit Tree'
export const CARD_W = 1080, CARD_H = 1350

const SERIF = '"Fraunces Variable", "Iowan Old Style", Georgia, serif'
const SANS = '"Inter Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'

/** The shareable 1080x1350 card: the finished tree in a golden evening, its name, and the real numbers that grew it. */
export function drawCard(canvas: HTMLCanvasElement, data: YearData) {
  canvas.width = CARD_W; canvas.height = CARD_H
  const g = canvas.getContext('2d')!
  const t = data.totals, r = data.repo
  const model = buildTree(data)
  const serif = (w: number, s: number) => `${w} ${s}px ${SERIF}`
  const sans = (w: number, s: number) => `${w} ${s}px ${SANS}`
  const P = 72
  /** Shrink a line until it fits the width. */
  const fitText = (text: string, max: number, w: number, size: number, face = sans) => {
    let s = size
    g.font = face(w, s)
    while (g.measureText(text).width > max && s > 12) { s -= 1; g.font = face(w, s) }
    return s
  }

  // the tree, at the end of its year, on a golden evening
  const v = fit(model, CARD_W - 80, CARD_H * 0.765, 0.985, 0.36)
  drawTree(g, model, model.end + 3, CARD_W, CARD_H, v, { weather: false, sceneT: 312 })

  // a soft shade at the top and bottom, so the words sit well
  const topShade = g.createLinearGradient(0, 0, 0, 380)
  topShade.addColorStop(0, 'rgba(25,20,55,.55)'); topShade.addColorStop(1, 'rgba(25,20,55,0)')
  g.fillStyle = topShade; g.fillRect(0, 0, CARD_W, 380)
  const botShade = g.createLinearGradient(0, CARD_H - 420, 0, CARD_H)
  botShade.addColorStop(0, 'rgba(20,25,15,0)'); botShade.addColorStop(1, 'rgba(20,25,15,.75)')
  g.fillStyle = botShade; g.fillRect(0, CARD_H - 420, CARD_W, 420)

  // header
  g.textBaseline = 'alphabetic'
  g.fillStyle = 'rgba(255,236,205,.95)'; g.font = sans(800, 24)
  g.letterSpacing = '5px'
  g.fillText(`${APP_NAME.toUpperCase()} ${data.year}`, P, 96)
  g.letterSpacing = '0px'
  g.textAlign = 'right'; g.fillStyle = 'rgba(255,245,230,.85)'
  fitText(r ? r.fullName : `@${data.owner} · ${t.reposTouched} public repos`, 520, 600, 26)
  g.fillText(r ? r.fullName : `@${data.owner} · ${t.reposTouched} public repos`, CARD_W - P, 96)
  g.textAlign = 'left'
  g.fillStyle = 'rgba(255,240,215,.8)'; g.font = sans(600, 26); g.fillText('My year grew into', P, 160)
  g.save()
  g.shadowColor = 'rgba(255,190,90,.55)'; g.shadowBlur = 40
  g.fillStyle = '#fff7e6'
  fitText(model.name.title, CARD_W - 2 * P, 800, 96, serif)
  g.fillText(model.name.title, P - 4, 252)
  g.restore()
  g.fillStyle = 'rgba(255,236,205,.92)'
  fitText(model.name.why.join('  ·  '), CARD_W - 2 * P, 600, 27)
  g.fillText(model.name.why.join('  ·  '), P, 300)

  // stats along the ground
  const people = r ? r.people : data.shifts.length
  const stats: [string, string, string][] = [
    ['🍃', fmtNum(t.commits), 'commits'],
    ['☀', String(t.activeDays), 'days of growth'],
    ['🌸', fmtNum(t.releases), t.releases === 1 ? 'release' : 'releases'],
    ['🐦', fmtNum(people), r ? (people === 1 ? 'committer' : 'committers') : 'projects'],
  ]
  const y0 = CARD_H - 322, gap = 16, w = (CARD_W - 2 * P - 3 * gap) / 4
  stats.forEach(([icon, val, label], i) => {
    const x = P + i * (w + gap)
    g.save(); g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 24; g.shadowOffsetY = 8
    g.fillStyle = 'rgba(255,250,240,.93)'
    g.beginPath(); g.roundRect(x, y0, w, 116, 22); g.fill(); g.restore()
    g.font = sans(400, 22); g.fillText(icon, w - 30 + x - 8, y0 + 36)
    g.fillStyle = '#2a1c12'; fitText(val, w - 44, 800, 52, serif); g.fillText(val, x + 20, y0 + 66)
    g.fillStyle = '#7a5a42'; g.font = sans(600, 19); g.fillText(label, x + 20, y0 + 98)
  })
  // the year as a strip of weekly commits, January to December
  const wk = model.weeks, sx = P, sw = CARD_W - 2 * P, sy = CARD_H - 168, sh = 44
  const maxW = Math.max(1, ...wk.map((x) => x.commits))
  const bw = sw / Math.max(1, wk.length)
  g.fillStyle = 'rgba(255,244,214,.55)'; g.font = sans(700, 14)
  g.letterSpacing = '2px'; g.fillText(wk[0]?.len === 1 ? "THE YEAR, DAY BY DAY" : "THE YEAR, WEEK BY WEEK", sx, sy - 8); g.letterSpacing = '0px'
  wk.forEach((x, i) => {
    const h = x.commits ? 3 + (sh - 3) * Math.pow(x.commits / maxW, 0.8) : 2
    g.fillStyle = x.commits ? (model.fruit && x.start <= model.fruit.date && model.fruit.date < addDaysISO(x.start, x.len) ? '#ffd84a' : 'rgba(255,214,170,.9)') : 'rgba(255,255,255,.25)'
    g.beginPath(); g.roundRect(sx + i * bw + bw * 0.15, sy + sh - h, Math.max(1.5, bw * 0.7), h, Math.min(3, bw * 0.3)); g.fill()
  })
  g.fillStyle = '#fff4d6'
  const gold = `✨ Golden day: ${fmtDate(t.biggestDay)}, ${fmtNum(t.biggestDayCount)} commits.  Longest streak: ${t.longestStreak} days.`
  fitText(gold, CARD_W - 2 * P, 700, 25); g.fillText(gold, P, CARD_H - 84)
  g.fillStyle = 'rgba(255,244,214,.75)'
  const foot = `${r ? `Real GitHub data: ${r.branch} branch, merges not counted.` : 'Real GitHub data: public repos only.'}   Grow yours at ${PLAY_URL}`
  fitText(foot, CARD_W - 2 * P, 500, 19); g.fillText(foot, P, CARD_H - 46)
  drawPost(g, CARD_W, CARD_H, 0, { vignette: 0.3 })
}

const addDaysISO = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
