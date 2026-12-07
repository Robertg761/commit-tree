import type { YearData } from './data'
import { MONTHS, fmtDate, fmtHour, fmtNum, persona } from './data'

export const PLAY_URL = 'github.com/Robertg761/desk-year'
import { countedScore, type ShiftResult } from './store'

export const CARD_W = 1080, CARD_H = 1350

/** Draws the shareable 1080x1350 card. Everything on it comes from the real year data + this run's scores. */
export function drawCard(canvas: HTMLCanvasElement, data: YearData, results: Record<string, ShiftResult>) {
  canvas.width = CARD_W; canvas.height = CARD_H
  const g = canvas.getContext('2d')!
  const t = data.totals
  const font = (w: number, s: number) => `${w} ${s}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`

  const bg = g.createLinearGradient(0, 0, 0, CARD_H)
  bg.addColorStop(0, '#1a1726'); bg.addColorStop(1, '#0c0b12')
  g.fillStyle = bg; g.fillRect(0, 0, CARD_W, CARD_H)
  // lamp glow
  const glow = g.createRadialGradient(150, 120, 10, 150, 120, 520)
  glow.addColorStop(0, 'rgba(255,194,119,0.28)'); glow.addColorStop(1, 'rgba(255,194,119,0)')
  g.fillStyle = glow; g.fillRect(0, 0, CARD_W, CARD_H)

  const P = 80
  g.fillStyle = '#ffc277'; g.font = font(700, 30); g.fillText(`DESK YEAR ${data.year}`, P, 110)
  g.fillStyle = '#9b97ad'; g.font = font(500, 28); g.fillText(`@${data.owner}`, P, 152)
  g.fillStyle = '#fff'; g.font = font(800, 88); g.fillText(persona(t), P, 270)

  // stat grid
  const aiOneIn = Math.round(t.commits / Math.max(1, t.aiCommits))
  const stats: [string, string][] = [
    [fmtNum(t.commits), 'commits'],
    [String(t.activeDays), 'days at the desk'],
    [`${t.longestStreak}d`, 'longest streak'],
    [fmtHour(t.peakHour), 'desk hour'],
    [MONTHS[t.peakMonth].slice(0, 3), `peak month (${fmtNum(data.months[t.peakMonth])})`],
    [`1 in ${aiOneIn}`, 'signed by an AI agent'],
  ]
  stats.forEach(([v, l], i) => {
    const x = P + (i % 3) * 310, y = 360 + Math.floor(i / 3) * 150
    g.fillStyle = '#fff'; g.font = font(800, 60); g.fillText(v, x, y + 56)
    g.fillStyle = '#9b97ad'; g.font = font(500, 24); g.fillText(l, x, y + 94)
  })

  // heatmap strip
  const hx = P, hy = 690, s = 16.4
  const start = Date.UTC(data.year, 0, 1), off = new Date(start).getUTCDay()
  for (let d = 0; d < 365; d++) {
    const key = new Date(start + d * 86400000).toISOString().slice(0, 10)
    const n = data.days[key] || 0
    const col = Math.floor((d + off) / 7), row = (d + off) % 7
    const v = n ? Math.min(1, Math.log1p(n) / Math.log1p(120)) : 0
    g.fillStyle = n ? `hsl(${140}, ${50 + v * 40}%, ${18 + v * 45}%)` : '#2a2734'
    g.fillRect(hx + col * s, hy + row * s, s - 3, s - 3)
  }

  // story line
  g.fillStyle = '#ffc277'; g.font = font(600, 28)
  g.fillText(`Biggest day: ${fmtDate(t.biggestDay)}, ${t.biggestDayCount} commits. Longest run ended ${fmtDate(t.longestStreakEnd)}.`, P, 846)

  // shifts actually worked (only the played ones; the card grows as you play)
  const played = data.shifts.filter((sh) => results[sh.id])
  g.fillStyle = '#9b97ad'; g.font = font(700, 24); g.fillText(`SHIFTS WORKED · ${played.length} OF ${data.shifts.length}`, P, 910)
  played.forEach((sh, i) => {
    const x = P + (i % 2) * 470, y = 962 + Math.floor(i / 2) * 58
    const r = results[sh.id]
    g.fillStyle = '#fff'; g.font = font(600, 32); g.fillText(sh.name, x, y)
    g.textAlign = 'right'
    g.fillStyle = r.lockMissed ? '#ff6188' : '#7bffa0'
    g.fillText(r.lockMissed ? 'LOCK MISSED' : fmtNum(Math.round(r.score)), x + 430, y)
    g.textAlign = 'left'
  })

  const total = Object.values(results).reduce((a, r) => a + countedScore(r), 0)
  g.fillStyle = '#fff'; g.font = font(800, 44); g.fillText(`${fmtNum(Math.round(total))} pts`, P, 1215)
  g.fillStyle = '#9b97ad'; g.font = font(500, 22)
  g.fillText(`Real data: git history of ${t.reposTouched} public repos, Newfoundland time. Private repos excluded.`, P, 1262)
  g.fillText(`Play it: ${PLAY_URL}  ·  Hackyard Yard #8 · Wrapped`, P, 1296)
}
