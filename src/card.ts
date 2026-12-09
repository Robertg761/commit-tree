import type { YearData } from './data'
import { fmtDate, fmtNum } from './data'
import { buildTree } from './tree/model'
import { drawTree, fit } from './tree/draw'

export const PLAY_URL = 'robertg761.github.io/commit-tree'
export const CARD_W = 1080, CARD_H = 1350

/** The shareable 1080x1350 card: the finished tree, its name, and the real numbers that grew it. */
export function drawCard(canvas: HTMLCanvasElement, data: YearData) {
  canvas.width = CARD_W; canvas.height = CARD_H
  const g = canvas.getContext('2d')!
  const t = data.totals, r = data.repo
  const model = buildTree(data)
  const font = (w: number, s: number) => `${w} ${s}px ui-rounded, "SF Pro Rounded", "Nunito", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`
  const rr = (x: number, y: number, w: number, h: number, rad: number) => { g.beginPath(); g.roundRect(x, y, w, h, rad); g.fill() }

  // the tree, full bleed, at the end of the year
  const v = fit(model, CARD_W, CARD_H * 0.78, 0.94, 0.3)
  drawTree(g, model, model.end + 3, CARD_W, CARD_H, v, { snow: false })

  const P = 64
  g.fillStyle = 'rgba(255,250,240,.9)'; rr(P - 20, 44, CARD_W - 2 * P + 40, 200, 28)
  g.fillStyle = '#c2571f'; g.font = font(800, 28); g.fillText(`COMMIT TREE ${data.year}`, P + 4, 92)
  g.fillStyle = '#7a6552'; g.font = font(600, 26); g.textAlign = 'right'
  g.fillText(r ? r.fullName : `@${data.owner} · ${t.reposTouched} public repos`, CARD_W - P - 4, 92); g.textAlign = 'left'
  g.fillStyle = '#2b1d12'; g.font = font(900, model.name.title.length > 18 ? 70 : 84); g.fillText(model.name.title, P, 182)
  g.fillStyle = '#7a6552'; g.font = font(700, 25); g.fillText(model.name.why.join('  ·  '), P + 4, 224)

  // stats along the ground
  const people = r ? r.people : data.shifts.length
  const stats: [string, string][] = [
    [fmtNum(t.commits), 'commits (leaves)'],
    [String(t.activeDays), 'days of growth'],
    [fmtNum(t.releases), t.releases === 1 ? 'release (flowers)' : 'releases (flowers)'],
    [fmtNum(people), r ? (people === 1 ? 'bird (committer)' : 'birds (committers)') : 'birds (projects)'],
  ]
  const y0 = CARD_H - 250, w = (CARD_W - 2 * P - 3 * 16) / 4
  stats.forEach(([val, label], i) => {
    const x = P + i * (w + 16)
    g.fillStyle = 'rgba(255,250,240,.92)'; rr(x, y0, w, 120, 20)
    g.fillStyle = '#2b1d12'; g.font = font(900, 50); g.fillText(val, x + 20, y0 + 62)
    g.fillStyle = '#7a6552'; g.font = font(600, 20); g.fillText(label, x + 20, y0 + 98)
  })
  g.fillStyle = '#fff8e6'; g.font = font(700, 25)
  g.fillText(`Golden fruit: ${fmtDate(t.biggestDay)}, ${fmtNum(t.biggestDayCount)} commits in one day. Longest streak: ${t.longestStreak} days.`, P, CARD_H - 92)
  g.font = font(600, 21)
  g.fillText(`${r ? `Real data from GitHub: ${r.branch} branch only, merges not counted.` : 'Real data: public repos only.'}  Grow yours: ${PLAY_URL}`, P, CARD_H - 52)
}
