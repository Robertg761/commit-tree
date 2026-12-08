import type { YearData } from './data'
import { MONTHS, fmtDate, fmtHour, fmtNum, persona } from './data'
import type { RunResult } from './store'

export const PLAY_URL = 'robertg761.github.io/desk-year'
export const CARD_W = 1080, CARD_H = 1350

/** Three reviewers on how the player kept up. A game rule for fun: none of this is a stat about the real year. */
export function reviews(run: RunResult) {
  const own = run.total - run.robot
  const pct = own > 0 ? run.kept / own : 1
  const score = Math.max(1, Math.min(10, Math.round(pct * 10)))
  const manager = pct >= 0.97 ? 'Suspiciously perfect. Promote them.' : pct >= 0.85 ? 'Solid year. Meets expectations, loudly.' : pct >= 0.6 ? 'We should talk about October.' : 'Let us circle back on this.'
  const robotScore = Math.max(1, Math.min(10, Math.round(4 + (run.bestFlow / 25) * 6)))
  const robot = run.bestFlow >= 25 ? 'Flow like that is almost machine-like.' : run.bestFlow >= 10 ? 'Good rhythm, for a human.' : 'I handled my share. Just saying.'
  const mugScore = run.refills >= 4 ? 9 : run.refills >= 2 ? 7 : run.refills === 1 ? 4 : 1
  const mug = run.refills >= 4 ? 'Never once left me empty.' : run.refills >= 2 ? 'We had some dry spells.' : run.refills === 1 ? 'One refill. All year. One.' : 'You forgot I existed.'
  return [
    { who: 'Your manager', score, line: manager },
    { who: 'The robot', score: robotScore, line: robot },
    { who: 'The coffee mug', score: mugScore, line: mug },
  ]
}

const NOTE = ['#ffd866', '#ff9e64', '#a9dc76', '#78dce8', '#ab9df2', '#ff6188', '#fce566', '#7bd88f']

/** Draws the shareable 1080x1350 card. Every stat on it is the real year; only the last line is the player's. */
export function drawCard(canvas: HTMLCanvasElement, data: YearData, run: RunResult | null) {
  canvas.width = CARD_W; canvas.height = CARD_H
  const g = canvas.getContext('2d')!
  const t = data.totals
  const font = (w: number, s: number) => `${w} ${s}px ui-rounded, "SF Pro Rounded", "Nunito", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`
  const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill() }

  // warm wall, desk along the bottom
  const bg = g.createLinearGradient(0, 0, 0, CARD_H)
  bg.addColorStop(0, '#fff3dc'); bg.addColorStop(1, '#ffd9a8')
  g.fillStyle = bg; g.fillRect(0, 0, CARD_W, CARD_H)
  g.fillStyle = '#b9825a'; g.fillRect(0, CARD_H - 150, CARD_W, 150)
  g.fillStyle = '#9c6a45'; g.fillRect(0, CARD_H - 150, CARD_W, 14)

  const P = 72
  g.fillStyle = '#c2571f'; g.font = font(800, 30); g.fillText(`DESK YEAR ${data.year}`, P, 104)
  g.fillStyle = '#7a6552'; g.font = font(600, 28); g.fillText(`@${data.owner} · a year in a developer's chair`, P, 146)
  g.fillStyle = '#2b1d12'; g.font = font(900, 96); g.fillText(persona(t), P - 4, 262)

  // stat tiles
  const aiPct = Math.round((t.aiCommits / Math.max(1, t.commits)) * 100)
  const stats: [string, string][] = [
    [fmtNum(t.commits), 'commits'],
    [String(t.activeDays), 'days at the desk'],
    [`${t.longestStreak} days`, 'longest streak'],
    [fmtHour(t.peakHour), 'busiest hour'],
    [MONTHS[t.peakMonth].slice(0, 3), `busiest month (${fmtNum(data.months[t.peakMonth])})`],
    [`${aiPct}%`, 'signed by an AI agent'],
  ]
  stats.forEach(([v, l], i) => {
    const x = P + (i % 3) * 318, y = 316 + Math.floor(i / 3) * 172
    g.fillStyle = '#fffaf0'; rr(x, y, 300, 152, 22)
    g.fillStyle = '#2b1d12'; g.font = font(900, 58); g.fillText(v, x + 22, y + 76)
    g.fillStyle = '#7a6552'; g.font = font(600, 23); g.fillText(l, x + 22, y + 118)
  })

  // the wall calendar
  const hx = P, hy = 700, s = 17.6
  g.fillStyle = '#2b1d12'; rr(hx - 18, hy - 20, 53 * s + 33, 7 * s + 37, 18)
  const start = Date.UTC(data.year, 0, 1), off = new Date(start).getUTCDay()
  for (let d = 0; d < 365; d++) {
    const key = new Date(start + d * 86400000).toISOString().slice(0, 10)
    const n = data.days[key] || 0
    const col = Math.floor((d + off) / 7), row = (d + off) % 7
    const v = n ? Math.min(1, Math.log1p(n) / Math.log1p(120)) : 0
    g.fillStyle = n ? `hsl(${42 - v * 14}, ${75 + v * 20}%, ${30 + v * 38}%)` : '#45362b'
    g.beginPath(); g.roundRect(hx + col * s, hy + row * s, s - 3.5, s - 3.5, 3); g.fill()
  }
  g.fillStyle = '#c2571f'; g.font = font(700, 27)
  g.fillText(`Biggest day ${fmtDate(t.biggestDay)}: ${t.biggestDayCount} commits. ${t.releases} releases shipped.`, P, 884)

  // sticky notes: the year's projects
  g.font = font(800, 24)
  let nx = P, ny = 906
  data.shifts.forEach((sh, i) => {
    const label = sh.yard ? `${sh.name} · Yard #${sh.yard}` : sh.name
    const w = g.measureText(label).width + 36
    if (nx + w > CARD_W - P) { nx = P; ny += 60 }
    g.save(); g.translate(nx + w / 2, ny + 26); g.rotate(((i * 37) % 7 - 3) * 0.012)
    g.fillStyle = NOTE[i % NOTE.length]; rr(-w / 2, -26, w, 52, 8)
    g.fillStyle = '#2b1d12'; g.textAlign = 'center'; g.fillText(label, 0, 9); g.textAlign = 'left'
    g.restore()
    nx += w + 14
  })

  // the player's line
  const y0 = 1096
  g.fillStyle = '#2b1d12'; rr(P, y0, CARD_W - P * 2, 96, 22)
  g.fillStyle = '#fff3dc'; g.font = font(800, 36)
  g.fillText(run ? `I kept up with ${fmtNum(run.kept + run.robot)} of ${fmtNum(run.total)}` : `Can you keep up with ${fmtNum(t.commits)}?`, P + 28, y0 + 60)
  if (run) {
    const top = reviews(run)[0]
    g.textAlign = 'right'; g.fillStyle = '#ffd84a'; g.font = font(900, 36)
    g.fillText(`${top.score}/10`, CARD_W - P - 28, y0 + 60); g.textAlign = 'left'
  }

  g.fillStyle = '#fff3dc'; g.font = font(600, 22)
  g.fillText(`Real data: git history of ${t.reposTouched} public repos, Newfoundland time. Private repos excluded.`, P, CARD_H - 84)
  g.fillText(`Play it: ${PLAY_URL}  ·  Hackyard Yard #8 · Wrapped`, P, CARD_H - 48)
}
