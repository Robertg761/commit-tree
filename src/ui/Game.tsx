import { useEffect, useMemo, useReducer, useRef } from 'react'
import { useGame, live } from '../store'
import { buildYear, dayOfYear, monthStartDay, type PlanItem, type Round } from '../sim'
import { fmtDate, fmtNum, type ItemKind } from '../data'
import { sfx } from '../sfx'
import { Icon, Mug, Robot } from './Icons'

// ---- game rules (not data): how long things wait, how flow and coffee work ----
const LIFE: Record<ItemKind, number> = { fix: 4.4, feature: 6, plain: 5, chore: 999 }
const HOLD = 0.7, HOLD_TIRED = 1.7   // seconds to build an idea
const FLOW_AT = 6                    // handled in a row to enter flow
const COFFEE_SECONDS = 26            // a full mug lasts this long
const FLIP = 2.1, BANNER = 1.5, SHIP = 2.4, TAIL = 5

interface Live {
  p: PlanItem; x: number; y: number; vx: number; vy: number; tx: number; age: number; life: number
  out: null | 'done' | 'miss' | 'robot'; outAge: number; hold: number; hp: number; zapAt: number; seed: number; hitAt: number
}
type Mode = 'flip' | 'banner' | 'seg' | 'ship'
interface Fx { id: number; x: number; y: number; text: string; cls: string; age: number }
interface G {
  rounds: Round[]; ri: number; si: number; mode: Mode; t: number
  items: Live[]; next: number
  kept: number; robot: number; missed: number
  combo: number; bestFlow: number; refills: number; shipsPressed: number; shipsTotal: number
  holding: number | null; seen: Set<string>; hint: { text: string; until: number } | null; clock: number
  locked: boolean; shipPressed: boolean; t0: number; fx: Fx[]; fxId: number; robotBusy: number; done: boolean; madeLock: boolean
}

const HINTS: Record<string, string> = {
  feature: 'An idea! Press and hold it to build it.',
  fix: 'A bug! Tap it before it gets away.',
  chore: 'Clutter. Tap to clear it off the desk.',
  plain: 'Code to file. One tap.',
  robot: 'The robot takes the orange ones. They were signed by an AI agent.',
  coffee: 'Running on empty. Tap the mug!',
  flow: 'FLOW! One tap now clears everything near it.',
  boss: 'The biggest day of the year. Keep tapping!',
}

export function Game() {
  const data = useGame((s) => s.data)!
  const finishRun = useGame((s) => s.finishRun)
  const rounds = useMemo(() => buildYear(data), [data])
  const [, force] = useReducer((x: number) => x + 1, 0)
  const area = useRef<HTMLDivElement>(null)
  const lastDayIdx = dayOfYear(data.sim.lastDay)

  const gr = useRef<G | null>(null)
  if (!gr.current) {
    gr.current = {
      // ?from=9 starts in September: for testing only, the result is then not a full year
      rounds, ri: Math.min(rounds.length - 1, Math.max(0, (Number(new URLSearchParams(location.search).get('from')) || 1) - 1)), si: 0, mode: 'flip', t: 0, items: [], next: 0, kept: 0, robot: 0, missed: 0,
      combo: 0, bestFlow: 0, refills: 0, shipsPressed: 0, shipsTotal: rounds.filter((r) => r.releases > 0).length,
      holding: null, seen: new Set(), hint: null, clock: 0, locked: false, shipPressed: false, t0: 0, fx: [], fxId: 1, robotBusy: 0, done: false, madeLock: false,
    }
  }
  const g = gr.current

  const hint = (key: string, secs = 3.2) => {
    if (g.seen.has(key)) return
    g.seen.add(key); g.hint = { text: HINTS[key], until: g.clock + secs }
  }
  const say = (text: string, secs = 2.6) => { g.hint = { text, until: g.clock + secs } }
  const pop = (x: number, y: number, text: string, cls: string) => { g.fx.push({ id: g.fxId++, x, y, text, cls, age: 0 }) }

  const resolve = (it: Live, how: 'done' | 'miss' | 'robot') => {
    if (it.out) return
    it.out = how; it.outAge = 0
    if (g.holding === it.p.id) g.holding = null
    if (how === 'done') {
      g.kept += it.p.value; g.combo++
      g.bestFlow = Math.max(g.bestFlow, g.combo)
      if (g.combo === FLOW_AT) { sfx.flow(); hint('flow'); pop(0.5, 0.3, 'FLOW!', 'big') }
      pop(it.x, it.y, `+${fmtNum(it.p.value)}`, 'plus')
      if (it.p.kind === 'fix') sfx.squash(); else if (it.p.kind === 'feature') sfx.built(); else if (it.p.kind === 'chore') sfx.clear(); else sfx.file()
    } else if (how === 'robot') {
      g.robot += it.p.value; g.robotBusy = 0.35; sfx.robot()
    } else {
      g.missed += it.p.value
      if (g.combo >= FLOW_AT) pop(0.5, 0.3, 'flow lost', 'lost')
      g.combo = 0; sfx.miss()
      pop(it.x, it.y, it.p.kind === 'fix' ? 'got away' : 'missed', 'lost')
    }
  }
  /** A finished tap or build. In flow it also clears whatever is close by. */
  const complete = (it: Live) => {
    const inFlow = g.combo >= FLOW_AT
    resolve(it, 'done')
    if (!inFlow || !area.current) return
    const r = area.current.getBoundingClientRect()
    const reach = Math.max(130, 0.2 * Math.min(r.width, r.height))
    for (const o of g.items) {
      if (o.out || o.p.robot || o.p.boss) continue
      if (Math.hypot((o.x - it.x) * r.width, (o.y - it.y) * r.height) < reach) resolve(o, 'done')
    }
  }
  const tap = (id: number) => {
    sfx.unlock()
    const it = g.items.find((x) => x.p.id === id)
    if (!it || it.out || it.p.robot || g.mode !== 'seg') return
    if (it.p.kind === 'feature' && !it.p.boss) { g.holding = id; return }
    if (it.hp > 1) { it.hp--; it.hitAt = it.age; sfx.squash(); return }
    complete(it)
  }
  const refill = () => {
    if (g.mode !== 'seg' || live.mug > 0.85) return
    live.mug = 1; g.refills++; sfx.sip()
  }
  const ship = () => {
    if (g.mode !== 'ship' || g.shipPressed) return
    g.shipPressed = true; g.t0 = g.t; g.shipsPressed++; sfx.ship()
    live.shipped += g.rounds[g.ri].releases
  }

  const spawn = (p: PlanItem) => {
    const r = (n: number) => { const x = Math.sin(p.id * 99.13 + n * 17.7) * 43758.5453; return x - Math.floor(x) }
    const it: Live = { p, x: 0.5, y: 0.5, vx: 0, vy: 0, tx: 0.5, age: 0, life: LIFE[p.kind], out: null, outAge: 0, hold: 0, hp: 1, zapAt: 0.8 + r(5) * 0.9, seed: r(6) * 10, hitAt: -9 }
    if (p.boss) { it.x = 0.5; it.y = 0.12; it.vx = 0.1; it.vy = 0.07; it.hp = 9; it.life = 11; hint('boss') }
    else if (p.kind === 'fix') {
      const side = Math.floor(r(1) * 4)
      it.x = side === 0 ? 0.04 : side === 1 ? 0.96 : 0.1 + r(2) * 0.8
      it.y = side === 2 ? 0.08 : side === 3 ? 0.9 : 0.15 + r(2) * 0.6
      const a = Math.atan2(0.5 - it.y, 0.5 - it.x) + (r(3) - 0.5)
      it.vx = Math.cos(a) * 0.2; it.vy = Math.sin(a) * 0.2
    } else if (p.kind === 'feature') { it.x = 0.14 + r(1) * 0.66; it.y = 0.9; it.tx = 0.3 + r(2) * 0.25 }
    else if (p.kind === 'plain') { const left = r(1) < 0.5; it.x = left ? -0.1 : 1.1; it.tx = 0.14 + r(2) * 0.66; it.y = 0.2 + r(3) * 0.55 }
    else { it.x = 0.1 + r(1) * 0.74; it.y = 0.2 + r(2) * 0.6 }
    g.items.push(it)
    hint(p.robot ? 'robot' : p.kind)
  }

  const startSeg = (si: number) => {
    const round = g.rounds[g.ri]
    g.si = si; g.items = []; g.next = 0; g.t = 0; g.locked = false; g.madeLock = false; g.holding = null
    g.mode = round.segments[si].type === 'crunch' ? 'banner' : 'seg'
    if (g.mode === 'banner') sfx.tick(300)
  }
  const afterSegs = () => {
    const round = g.rounds[g.ri]
    g.items = []; g.t = 0; g.fx = []
    if (round.releases > 0) { g.mode = 'ship'; g.shipPressed = false } else nextRound()
  }
  const nextRound = () => {
    if (g.mode === 'ship' && !g.shipPressed) live.shipped += g.rounds[g.ri].releases // it shipped either way
    if (g.ri + 1 >= g.rounds.length) {
      if (g.done) return
      g.done = true
      finishRun({ total: data.totals.commits, kept: g.kept, robot: g.robot, missed: g.missed, bestFlow: g.bestFlow, refills: g.refills, shipsPressed: g.shipsPressed, shipsTotal: g.shipsTotal })
      return
    }
    g.ri++; g.si = 0; g.mode = 'flip'; g.t = 0; g.items = []; sfx.flip()
  }

  const step = (dt: number) => {
    if (g.done) return
    g.t += dt; g.clock += dt
    const round = g.rounds[g.ri]
    const seg = round.segments[g.si]
    live.robot = round.robot && (g.mode !== 'flip' || g.ri > 0 && g.rounds[g.ri - 1].robot)
    for (const f of g.fx) f.age += dt
    g.fx = g.fx.filter((f) => f.age < 0.9)
    g.robotBusy = Math.max(0, g.robotBusy - dt)

    // where in the year are we: fills the wall calendar and turns the clock
    const start = monthStartDay(data.year, round.month)
    const dim = monthStartDay(data.year, round.month + 1) - start
    const segs = Math.max(1, round.segments.length)
    const frac = g.mode === 'flip' ? 0 : g.mode === 'ship' ? 1 : (g.si + (g.mode === 'banner' ? 0 : Math.min(1, g.t / seg.duration))) / segs
    live.day = Math.min(lastDayIdx, start - 1 + Math.floor(frac * dim))
    live.crunch = (g.mode === 'seg' || g.mode === 'banner') && seg?.type === 'crunch'
    live.hour = g.mode === 'seg' && seg.type === 'month' ? (6 + 24 * Math.min(1, g.t / seg.duration)) % 24 : live.crunch ? 23 : g.mode === 'ship' ? 20 : 8
    live.screen = live.crunch ? `${seg.crunch!.name}\nYard #${seg.crunch!.yard}` : `${round.name}${round.project ? `\n${round.project}` : ''}`

    if (g.mode === 'flip') { if (g.t > (g.ri === 0 ? FLIP + 1.2 : FLIP)) { if (round.segments.length) startSeg(0); else afterSegs() } return }
    if (g.mode === 'banner') { if (g.t > BANNER) { g.mode = 'seg'; g.t = 0 } return }
    if (g.mode === 'ship') { if (g.t > (g.shipPressed ? Math.min(SHIP, g.t0 + 1.1) : SHIP)) nextRound(); return }

    // ---- playing a segment ----
    const before = live.mug
    live.mug = Math.max(0, live.mug - dt / COFFEE_SECONDS)
    if (before > 0.2 && live.mug <= 0.2) hint('coffee', 4)
    const tired = live.mug <= 0
    while (g.next < seg.items.length && seg.items[g.next].at <= g.t) spawn(seg.items[g.next++])
    if (seg.crunch && !g.locked && g.t >= seg.crunch.lockAt) {
      g.locked = true
      if (seg.crunch.cursed) { sfx.lock(); say('SHIP LOCK CLOSED. Five minutes late.', 4); pop(0.5, 0.4, 'LOCK CLOSED', 'lock') }
    }
    for (const it of g.items) {
      if (it.out) { it.outAge += dt; continue }
      it.age += dt
      const k = it.p.kind
      if (it.p.robot && it.age >= it.zapAt) { resolve(it, 'robot'); continue }
      if (it.p.boss || k === 'fix') {
        const fleeing = !it.p.boss && it.age > it.life * 0.78
        const wob = Math.sin(it.age * 5 + it.seed) * 0.6
        const sp = fleeing ? 2.2 : 1
        it.x += (it.vx * Math.cos(wob * 0.5) - it.vy * Math.sin(wob * 0.5)) * dt * sp
        it.y += (it.vy * Math.cos(wob * 0.5) + it.vx * Math.sin(wob * 0.5)) * dt * sp
        if (!fleeing) {
          if (it.x < 0.07 || it.x > 0.93) { it.vx *= -1; it.x = Math.min(0.93, Math.max(0.07, it.x)) }
          if (it.y < 0.1 || it.y > 0.88) { it.vy *= -1; it.y = Math.min(0.88, Math.max(0.1, it.y)) }
        }
      } else if (k === 'feature') {
        if (g.holding !== it.p.id) it.y += (it.tx - it.y) * dt * 0.55
        it.x += Math.sin(it.age * 2 + it.seed) * 0.012 * dt
      } else if (k === 'plain') {
        it.x += (it.tx - it.x) * Math.min(1, dt * 7)
      }
      if (g.holding === it.p.id) {
        const was = it.hold
        it.hold += dt / (tired ? HOLD_TIRED : HOLD)
        if (Math.floor(was * 5) !== Math.floor(it.hold * 5)) sfx.build(Math.floor(it.hold * 5))
        if (it.hold >= 1) { complete(it); continue }
      } else if (it.hold > 0) it.hold = Math.max(0, it.hold - dt * 3)
      if (it.age > it.life) resolve(it, 'miss')
    }
    g.items = g.items.filter((it) => !it.out || it.outAge < 0.5)

    const waiting = g.items.filter((it) => !it.out && it.p.kind !== 'chore' && !it.p.robot).length
    const robots = g.items.filter((it) => !it.out && it.p.robot).length
    const allOut = g.next >= seg.items.length
    if (allOut && robots === 0 && ((waiting === 0 && g.t >= Math.min(seg.duration, seg.items.at(-1)?.at ?? 0) + 0.4) || g.t >= seg.duration + TAIL)) {
      for (const it of g.items) if (!it.out) resolve(it, 'miss') // clutter still on the desk, or the tail ran out
      if (seg.crunch && !seg.crunch.cursed && !g.locked) say(`${seg.crunch.name} shipped before the lock.`, 2.4)
      if (seg.crunch?.id === 'blockspell') { live.medal = true; say('Blockspell took 2nd place. Silver on the shelf.', 3) }
      if (g.si + 1 < round.segments.length) startSeg(g.si + 1); else afterSegs()
    }
  }

  useEffect(() => {
    let raf = 0, last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      step(dt); force()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    const up = () => { g.holding = null }
    const key = (e: KeyboardEvent) => {
      if (e.key === ' ') { e.preventDefault(); refill() }
      if (e.key === 'Enter') { e.preventDefault(); ship() }
    }
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); window.addEventListener('keydown', key)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); window.removeEventListener('keydown', key) }
    // the loop reads everything through the ref, so it is bound once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const round = g.rounds[g.ri]
  const seg = round.segments[g.si]
  const total = data.totals.commits
  const tired = live.mug <= 0 && g.mode === 'seg'
  const inFlow = g.combo >= FLOW_AT
  const crunch = (g.mode === 'seg' || g.mode === 'banner') && seg?.crunch
  const lockLeft = crunch && g.mode === 'seg' ? Math.max(0, seg.crunch!.lockAt - g.t) : 0
  const hintText = g.hint && g.hint.until > g.clock ? g.hint.text : null

  return (
    <div className={`game ${tired ? 'tired' : ''} ${crunch ? 'crunch' : ''} ${inFlow ? 'flowing' : ''}`} onContextMenu={(e) => e.preventDefault()}>
      <div className="hud">
        <div className="hud-month">
          <b>{round.name}</b>
          <span>{crunch ? `${seg.crunch!.name} · Yard #${seg.crunch!.yard}` : round.project ?? `${data.year}`}</span>
        </div>
        <div className="hud-score">
          <div className="hud-num"><b>{fmtNum(g.kept + g.robot)}</b> <span>of {fmtNum(total)} commits kept up with</span></div>
          <div className="bar" role="img" aria-label="year progress">
            <i className="kept" style={{ width: `${(g.kept / total) * 100}%` }} />
            <i className="bot" style={{ width: `${(g.robot / total) * 100}%` }} />
            <i className="lost" style={{ width: `${(g.missed / total) * 100}%` }} />
          </div>
        </div>
        <div className={`hud-flow ${inFlow ? 'on' : ''}`}>
          {inFlow ? <b>FLOW ×{g.combo}</b> : <span>{Array.from({ length: FLOW_AT }, (_, i) => <i key={i} className={i < g.combo ? 'lit' : ''} />)}</span>}
          <small>{inFlow ? 'one tap clears nearby' : 'in a row for flow'}</small>
        </div>
      </div>

      {crunch && g.mode === 'seg' && (
        <div className={`lock ${g.locked && seg.crunch!.cursed ? 'closed' : ''}`}>
          <span>{g.locked && seg.crunch!.cursed ? 'SHIP LOCK CLOSED' : `SHIP LOCK IN ${lockLeft.toFixed(1)}s`}</span>
          <div><i style={{ width: `${Math.max(0, Math.min(1, lockLeft / seg.crunch!.lockAt)) * 100}%` }} /></div>
        </div>
      )}

      <div className="play" ref={area}>
        {g.mode === 'seg' && g.items.map((it) => {
          const s = it.p.boss ? 2.4 : 1 + Math.min(0.55, Math.log10(it.p.value + 1) * 0.2)
          const shake = it.age - it.hitAt < 0.15
          const fleeing = it.p.kind === 'fix' && !it.p.boss && it.age > it.life * 0.78
          return (
            <button
              key={it.p.id} tabIndex={-1} data-kind={it.p.kind} data-robot={it.p.robot ? '1' : undefined}
              className={`item k-${it.p.kind}${it.p.robot ? ' robot' : ''}${it.p.boss ? ' boss' : ''}${it.out ? ` out-${it.out}` : ''}${shake ? ' shake' : ''}${fleeing ? ' flee' : ''}${g.holding === it.p.id ? ' holding' : ''}`}
              style={{ left: `${it.x * 100}%`, top: `${it.y * 100}%`, ['--s' as string]: s, ['--face' as string]: it.vx < 0 ? -1 : 1 }}
              onPointerDown={(e) => { e.preventDefault(); tap(it.p.id) }}
            >
              <span className="icon"><Icon kind={it.p.kind} boss={it.p.boss} /></span>
              {it.hold > 0 && <svg className="ring" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" pathLength={100} strokeDasharray={`${Math.min(100, it.hold * 100)} 100`} /></svg>}
              {it.p.boss && !it.out && <span className="hp">{fmtNum(it.p.value)} commits · {it.hp} to go</span>}
              {it.p.theme && <span className="theme">{it.p.theme}</span>}
              {it.p.msg && !it.out && <span className="tag">{it.p.msg}</span>}
            </button>
          )
        })}
        {g.fx.map((f) => <span key={f.id} className={`fx ${f.cls}`} style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%` }}>{f.text}</span>)}

        {round.robot && g.mode !== 'flip' && (
          <div className={`robot-pal ${g.robotBusy > 0 ? 'busy' : ''}`} aria-label="AI agent">
            <Robot busy={g.robotBusy > 0} />
            <small>{fmtNum(g.robot)}</small>
          </div>
        )}
        {g.mode === 'seg' && (
          <button className={`mug ${live.mug <= 0.2 ? 'low' : ''}`} onPointerDown={(e) => { e.preventDefault(); refill() }} aria-label="Refill coffee">
            <Mug level={live.mug} />
            <small>{live.mug <= 0.2 ? 'tap to refill' : 'coffee'}</small>
          </button>
        )}
      </div>

      {hintText && <div className="hint" role="status">{hintText}</div>}

      {g.mode === 'flip' && (
        <div className="flip" key={g.ri}>
          <p className="kicker">Month {g.ri + 1} of {g.rounds.length} · {data.year}</p>
          <h1>{round.name}</h1>
          <p className="flip-stat"><b>{fmtNum(round.total)}</b> commits on <b>{round.activeDays}</b> {round.activeDays === 1 ? 'day' : 'days'}</p>
          {round.news.map((n) => <p key={n} className="news">{n}</p>)}
          {g.ri === 0 && <p className="how">Tap what lands on the desk. Hold the lightbulbs.</p>}
        </div>
      )}
      {g.mode === 'banner' && seg?.crunch && (
        <div className="flip crunch-card" key={`c${g.ri}-${g.si}`}>
          <p className="kicker">Crunch week · Hackyard Yard #{seg.crunch.yard}</p>
          <h1>{seg.crunch.name}</h1>
          <p className="flip-stat"><b>{fmtNum(seg.crunch.n)}</b> commits, {fmtDate(seg.crunch.start)} to {fmtDate(seg.crunch.end)}</p>
          <p className="news">Beat the ship lock.</p>
        </div>
      )}
      {g.mode === 'ship' && (
        <div className="ship-wrap">
          <button className={`ship ${g.shipPressed ? 'pressed' : ''}`} onPointerDown={(e) => { e.preventDefault(); ship() }}>
            {g.shipPressed ? 'SHIPPED!' : 'SHIP IT'}
          </button>
          <p><b>{round.releases}</b> {round.releases === 1 ? 'release' : 'releases'} tagged in {round.name}</p>
          {g.shipPressed && <div className="confetti">{Array.from({ length: 36 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${(i * 137) % 360}deg`, ['--d' as string]: `${90 + ((i * 53) % 160)}px`, ['--c' as string]: ['#ffd84a', '#ff4f6d', '#7bd88f', '#78dce8', '#ab9df2'][i % 5] }} />)}</div>}
        </div>
      )}
    </div>
  )
}
