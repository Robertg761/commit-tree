import type { YearData } from './data'
import { fmtDate, fmtNum } from './data'
import { buildTree } from './tree/model'
import { drawTree, fit } from './tree/draw'
import { drawBack, drawGround, drawPost } from './tree/scene'
import { CLEAR } from './tree/weather'
import { ART, BLOOMS, coatOf, paintBird, paintBlossom, paintFruit, paintLeaf, rng } from './tree/painters'

export const PLAY_URL = 'robertg761.github.io/commit-tree'
export const APP_NAME = 'Commit Tree'
export const CARD_W = 1080, CARD_H = 1350

const SERIF = '"Fraunces Variable", "Iowan Old Style", Georgia, serif'
const SANS = '"Inter Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'

type IconKind = 'leaf' | 'fruit' | 'squirrel' | 'hive' | 'bird' | 'blossom' | 'sprout'
/** One of the tree's own pictures, painted into a square of side s at (x, y). */
function icon(g: CanvasRenderingContext2D, kind: IconKind, x: number, y: number, s: number, color = '#e8a33a') {
  const R = rng(7)
  g.save(); g.translate(x, y); g.scale(s / 128, s / 128)
  if (kind === 'fruit') { g.translate(60, 8); paintFruit(g, 38) }
  else if (kind === 'blossom') paintBlossom(g, 64, 66, 46, 0.4, BLOOMS[1][0], R)
  else if (kind === 'bird') { g.translate(70, 92); paintBird(g, 62, coatOf(color), 1, R) }
  else if (kind === 'leaf') paintLeaf(g, 14, 96, -0.62, 124, { dark: [34, 96, 56], mid: [78, 156, 62], light: [168, 212, 96], rim: [255, 233, 178] }, 0.9, 0.1)
  else if (kind === 'sprout') { paintLeaf(g, 62, 112, -1.2, 92, { dark: [60, 120, 50], mid: [120, 184, 70], light: [200, 230, 120], rim: [255, 240, 190] }, 0.95, 0.12); paintLeaf(g, 66, 112, -1.95, 80, { dark: [60, 120, 50], mid: [120, 184, 70], light: [200, 230, 120], rim: [255, 240, 190] }, 0.9, -0.1) }
  else { const a = ART[kind], k = 120 / Math.max(a.w, a.h); g.translate(64, 64); g.scale(k, k); a.paint(g, R) }
  g.restore()
}

/** The sky the card is painted under goes with the tree's name: a Moonlit tree gets the finale's night and moon. */
const SKY: Record<string, number> = { Midnight: 365, Sleepless: 2, Dawn: 14, Morning: 62, Noonday: 168, Sunlit: 214, Sunset: 312, Dusk: 326, Starlit: 336, Moonlit: 358 }

/** The shareable 1080x1350 card, set as a poster: the finished tree under the sky of its name, its
 *  name below it like a nameplate, and three of the year's facts, each with the thing on the tree
 *  that stands for it. */
export function drawCard(canvas: HTMLCanvasElement, data: YearData) {
  canvas.width = CARD_W; canvas.height = CARD_H
  const g = canvas.getContext('2d')!
  const t = data.totals, r = data.repo
  const model = buildTree(data)
  const serif = (w: number, s: number) => `${w} ${s}px ${SERIF}`
  const sans = (w: number, s: number) => `${w} ${s}px ${SANS}`
  const P = 68, CREAM = '#fff8ea', SOFT = 'rgba(255,241,221,.9)', AMBER = '#ffe3b5'
  /** Shrink a line until it fits the width. */
  const fitText = (text: string, max: number, w: number, size: number, face = sans) => {
    let s = size
    g.font = face(w, s)
    while (g.measureText(text).width > max && s > 12) { s -= 1; g.font = face(w, s) }
    return s
  }

  // the tree, at the end of its year, as big as the card allows
  const GROUND = 892, TOP = 146
  const v = fit(model, CARD_W + 30, CARD_H, GROUND / CARD_H, TOP / CARD_H)
  v.x0 -= 15
  // the sky of the name's hour, behind the tree as the finale leaves it (its leaves keep the season the year ended in)
  const sky = { t: SKY[model.name.title.split(' ')[1]] ?? 312, time: 0, W: CARD_W, H: CARD_H, gy: v.gy, cx: v.x0, wx: CLEAR, still: true }
  drawBack(g, sky); drawGround(g, sky)
  drawTree(g, model, model.end + 3, CARD_W, CARD_H, v, { weather: false, sceneT: model.end, background: false })

  // dusk at the top for the header, and the dark of the hill for the words
  const topShade = g.createLinearGradient(0, 0, 0, 220)
  topShade.addColorStop(0, 'rgba(22,18,52,.62)'); topShade.addColorStop(1, 'rgba(22,18,52,0)')
  g.fillStyle = topShade; g.fillRect(0, 0, CARD_W, 220)
  const botShade = g.createLinearGradient(0, 770, 0, CARD_H)
  botShade.addColorStop(0, 'rgba(24,20,52,0)'); botShade.addColorStop(0.24, 'rgba(24,20,52,.74)'); botShade.addColorStop(0.5, 'rgba(24,20,52,.92)'); botShade.addColorStop(1, 'rgba(20,16,44,.97)')
  g.fillStyle = botShade; g.fillRect(0, 770, CARD_W, CARD_H - 770)

  // header: what this is, and where its numbers come from
  g.textBaseline = 'alphabetic'
  g.fillStyle = AMBER; g.font = sans(800, 25)
  g.letterSpacing = '6px'
  g.fillText(`${APP_NAME.toUpperCase()} · ${data.year}`, P, 90)
  g.letterSpacing = '0px'
  g.textAlign = 'right'; g.fillStyle = 'rgba(255,241,221,.86)'; g.font = sans(600, 26)
  g.fillText(`${r ? `${r.branch} branch, no merges` : 'public repos'} · to ${fmtDate(data.sim.lastDay)}`, CARD_W - P, 90)
  g.textAlign = 'left'

  // The words are set from the bottom up, so a long name takes its room from the hill and never from the link.
  // where to grow your own
  const callA = 'Grow your own at ', callB = PLAY_URL
  g.font = sans(600, 33); g.fillStyle = SOFT; g.fillText(callA, P, 1300)
  const aW = g.measureText(callA).width
  g.font = sans(800, 33); g.fillStyle = CREAM; g.fillText(callB, P + aW, 1300)

  // three facts on one grid, each with the thing on the tree that stands for it (never one the name already told)
  const people = r ? r.people : data.shifts.length
  const facts: [IconKind, string, string][] = [['leaf', fmtNum(t.commits), t.commits === 1 ? 'commit' : 'commits'], ['fruit', fmtNum(t.biggestDayCount), 'commits in one day']]
  if (t.longestStreak >= 7) facts.push(['squirrel', String(t.longestStreak), 'day streak'])
  else if (t.releases && model.name.noun !== 'Cherry') facts.push(['blossom', fmtNum(t.releases), t.releases === 1 ? 'release' : 'releases'])
  else if (!r && t.aiCommits / Math.max(1, t.commits) >= 0.01) facts.push(['hive', `${Math.round((t.aiCommits / t.commits) * 100)}%`, 'made with AI'])
  else if (people > 1) facts.push(['bird', fmtNum(people), r ? 'people' : 'projects'])
  else facts.push(['sprout', String(t.activeDays), t.activeDays === 1 ? 'active day' : 'active days'])
  const IC = 52, COL = (CARD_W - 2 * P) / 3, PAD = 28
  const labelY = 1300 - 66, numY = labelY - 44, top = numY - 66
  let size = 84
  for (; size > 44; size -= 2) { g.font = serif(800, size); if (facts.every(([, v]) => g.measureText(v).width <= COL - IC - 8 - 2 * PAD)) break }
  facts.forEach(([kind, val, label], i) => {
    const x = P + i * COL + (i ? PAD : 0)
    if (i) { g.fillStyle = 'rgba(255,236,205,.22)'; g.fillRect(P + i * COL - 1, top + 8, 2, labelY - top - 4) }
    icon(g, kind, x - 5, numY - IC + 2, IC, model.birds[0]?.color)
    g.fillStyle = CREAM; g.font = serif(800, size); g.fillText(val, x + IC + 4, numY)
    g.fillStyle = AMBER; fitText(label, COL - 2 * PAD, 600, 29); g.fillText(label, x, labelY)
  })

  // why it is called that: one line, or one line for each reason when they are long
  const SEP = '    ·    '
  const MAXW = CARD_W - 2 * P
  g.font = sans(650, 29)
  const stack = g.measureText(model.name.why.join(SEP)).width > MAXW
  const whyY = top - 36 - (stack ? 40 : 0)
  model.name.why.forEach((line, i) => {
    const [word, ...rest] = line.split(': ')
    const size = stack ? fitText(line, MAXW, 650, 29) : 29
    let wx = stack || i === 0 ? P : P + (g.font = sans(650, 29), g.measureText(model.name.why[0] + SEP).width)
    const wy = whyY + (stack ? i * 40 : 0)
    if (!stack && i) { g.fillStyle = 'rgba(255,241,221,.45)'; g.font = sans(550, size); g.fillText('·', wx - g.measureText(SEP).width / 2 - 4, wy) }
    g.font = sans(800, size); g.fillStyle = CREAM; g.fillText(word + ':', wx, wy); wx += g.measureText(word + ': ').width
    g.font = sans(550, size); g.fillStyle = SOFT; g.fillText(rest.join(': '), wx, wy)
  })

  // the nameplate: the name it grew into, and above it whose year this is
  g.save()
  g.shadowColor = 'rgba(255,196,110,.45)'; g.shadowBlur = 40
  g.fillStyle = CREAM
  const ts = fitText(model.name.title, MAXW, 800, 104, serif)
  const ty = whyY - 58
  g.fillText(model.name.title, P - 5, ty)
  g.restore()
  const lead = r ? `${r.fullName} in ${data.year} grew into` : `@${data.owner}'s ${data.year} on GitHub grew into`
  g.fillStyle = CREAM; fitText(lead, MAXW, 650, 36); g.fillText(lead, P, ty - ts * 0.84 - 30)
  drawPost(g, CARD_W, CARD_H, 0, { vignette: 0.3 })
}

