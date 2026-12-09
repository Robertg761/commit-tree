import '@fontsource-variable/fraunces'
import '@fontsource-variable/inter'
import type { YearData } from '../src/data'
import { buildRepoYear } from '../src/repo/transform'
import { buildTree } from '../src/tree/model'
import * as D from '../src/tree/draw'
import { drawPost } from '../src/tree/scene'
import { drawCard } from '../src/card'

const q = new URLSearchParams(location.search)
const src = q.get('src') ?? 'robert'
const W = +(q.get('w') ?? 640), H = +(q.get('h') ?? 520)
const fracs = (q.get('t') ?? '0.05,0.25,0.5,0.75,1').split(',').map(Number)
const dpr = +(q.get('dpr') ?? 1)

async function load(): Promise<YearData> {
  if (src === 'robert') return (await fetch('../public/data/2026.json')).json()
  const raw = await (await fetch(`../public/examples/Robertg761__${src}.json`)).json()
  return buildRepoYear(raw)
}

async function main() {
  const data = await load()
  const m0 = buildTree(data)
  const m = q.get('wood') ? { ...m0, order: [], flowers: [], birds: [], fruit: null } : m0
  ;(window as any).__model = { leaves: m.leaves.length, branches: m.branches.length, units: m.units.length, species: m.style.kind, flowers: m.flowers.length, birds: m.birds.length, weeks: m.weeks.length, bounds: m.bounds, name: m.name.title }
  const grid = document.getElementById('grid')!
  const boundsAt = D.boundsTimeline(m)
  const span = m.end - m.start
  const frame = (g: CanvasRenderingContext2D, t: number, time: number, bg = true) => {
    const b = boundsAt(t)
    const minH = 0.4 + 0.2 * Math.min(1, (t - m.start) / span)
    const box = { minX: Math.min(b.minX, -minH * 0.5), maxX: Math.max(b.maxX, minH * 0.5), maxY: Math.max(b.maxY, minH) }
    const fin = t >= m.end
    let v = fin ? D.fitBox(m.bounds, W, H, 0.86, 0.12) : D.fitBox(box, W, H, 0.86, 0.14)
    const whole = D.fitBox(m.bounds, W, H, 0.86, 0.14)
    if (!fin && v.s > whole.s * 2.2) { const c = (W / 2 - v.x0) / v.s; v = { ...v, s: whole.s * 2.2 }; v.x0 = W / 2 - c * v.s }
    D.drawTree(g, m, t, W, H, v, { time, background: bg })
    if (bg) drawPost(g, W, H, time, { vignette: 0.38 })
  }
  if (q.get('card')) {
    const c = document.createElement('canvas'); c.style.width = '540px'
    drawCard(c, data); grid.append(c)
  } else for (const f of fracs) {
    const t = m.start + f * span
    const c = document.createElement('canvas'); c.width = W * dpr; c.height = H * dpr; c.style.width = W + 'px'; c.style.height = H + 'px'
    const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0)
    frame(g, t, 3.3)
    const fig = document.createElement('figure'); const cap = document.createElement('figcaption')
    cap.textContent = `${src} t=${Math.round(t)} (${f})`
    fig.append(c, cap); grid.append(fig)
  }
  if (q.get('bench')) {
    const c = document.createElement('canvas'); c.width = W * dpr; c.height = H * dpr
    document.body.append(c)
    const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const res: Record<string, number> = {}
    for (const bg of [false, true]) {
      const times: number[] = []
      for (let i = 0; i < 90; i++) {
        const t = m.start + (0.5 + 0.5 * (i / 90)) * span
        const t0 = performance.now()
        g.clearRect(0, 0, W, H)
        frame(g, t, i / 60, bg)
        g.getImageData(0, 0, 1, 1) // force flush
        times.push(performance.now() - t0)
      }
      times.sort((a, b) => a - b)
      res[bg ? 'withBg_median' : 'treeOnly_median'] = +times[45].toFixed(2)
      res[bg ? 'withBg_p90' : 'treeOnly_p90'] = +times[81].toFixed(2)
    }
    ;(window as any).__bench = res
  }
  ;(window as any).__done = true
}
main().catch((e) => { document.body.append(String(e)); (window as any).__done = String(e) })
