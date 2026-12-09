import { useEffect, useMemo, useState } from 'react'
import { useGame, live } from '../store'
import { fmtDate, fmtNum } from '../data'
import { addDays, dayOfYear } from '../sim'
import { buildStory, personaFor, PERSONAS, type Trait } from '../story'
import { buildRepoStory, repoEnding, REPO_PERSONAS } from '../repo/story'
import { makeRules, METERS, START, apply, out, type Between, type Meter, type Meters } from '../survive'
import { sfx } from '../sfx'

const SPEED = 55 // characters a second
const OUT_LINE: Record<Meter, string> = { energy: 'Out of energy', coffee: 'Out of coffee', morale: 'Morale hit zero' }

/** Little "+8 ⚡ −5 ☕" chips for a change to the meters. */
function Fx({ fx }: { fx: Partial<Meters> }) {
  return <span className="fx">{METERS.filter((m) => fx[m.id]).map((m) => <i key={m.id} className={fx[m.id]! > 0 ? 'up' : 'down'}>{fx[m.id]! > 0 ? '+' : '−'}{Math.abs(fx[m.id]!)} {m.icon}</i>)}</span>
}

function Bars({ m, flash }: { m: Meters; flash: Partial<Meters> | null }) {
  return (
    <div className="meters" aria-label="Your meters">
      {METERS.map((x) => (
        <div key={x.id} className={`meter ${m[x.id] <= 20 ? 'low' : ''}`} title={`${x.name}: ${m[x.id]}`}>
          <span>{x.icon} {x.name}</span>
          <b><i style={{ width: `${m[x.id]}%` }} /></b>
          <em>{m[x.id]}{flash?.[x.id] ? <small className={flash[x.id]! > 0 ? 'up' : 'down'}> {flash[x.id]! > 0 ? '+' : '−'}{Math.abs(flash[x.id]!)}</small> : null}</em>
        </div>
      ))}
    </div>
  )
}

/** The year as a short story you have to survive. Each scene is a real moment; each answer costs
 *  Energy, Coffee or Morale; the real year between scenes drains or restores them. */
export function Story() {
  const data = useGame((s) => s.data)!
  const finishRun = useGame((s) => s.finishRun)
  const scenes = useMemo(() => (data.repo ? buildRepoStory(data) : buildStory(data)), [data])
  const rules = useMemo(() => makeRules(data), [data])
  const personas = data.repo ? REPO_PERSONAS : PERSONAS
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [typed, setTyped] = useState(0)
  const [traits, setTraits] = useState<Record<Trait, number>>({ chaos: 0, craft: 0, bot: 0, zen: 0 })
  // the run starts the day before the first scene, so the first scene's own stretch counts
  const [meters, setMeters] = useState<Meters>(() => apply(START, rules.between(addDays(scenes[0]?.date ?? data.sim.lastDay, -1), scenes[0]?.date ?? data.sim.lastDay).fx))
  const [flash, setFlash] = useState<Partial<Meters> | null>(null)
  const [between, setBetween] = useState<(Between & { to: string; last: boolean }) | null>(null)
  const [burnout, setBurnout] = useState<{ meter: Meter; date: string } | null>(null)
  const scene = scenes[i]
  const ended = i >= scenes.length || !!burnout
  const full = scene ? scene.text.length : 0
  const done = typed >= full

  // the room follows the story: calendar, clock, robot, shelf and camera
  useEffect(() => {
    if (!scene || burnout) { live.pose = 'desk'; live.crunch = !!burnout; live.day = dayOfYear(burnout?.date ?? data.sim.lastDay); live.screen = burnout ? 'burned\nout' : `${data.year}\nthat's a wrap`; return }
    const m = +scene.date.slice(5, 7) - 1
    live.day = dayOfYear(scene.date)
    live.hour = scene.hour
    live.pose = scene.pose
    live.screen = scene.screen
    live.crunch = !!scene.crunch
    live.robot = !!data.sim.firstAi && data.sim.firstAi <= scene.date
    live.shipped = data.sim.months.slice(0, m + 1).reduce((a, x) => a + x.releases, 0)
    const silver = data.sim.crunches.find((c) => c.id === 'blockspell')
    live.medal = !!silver && silver.end <= scene.date
    live.mug = Math.max(0.05, meters.coffee / 100)
  }, [scene, i, scenes.length, data, burnout, meters.coffee])

  useEffect(() => {
    if (ended || done) return
    const id = window.setInterval(() => setTyped((n) => { if (n % 3 === 0) sfx.tick(420 + (n % 5) * 30); return Math.min(full, n + 2) }), 2000 / SPEED)
    return () => clearInterval(id)
  }, [ended, done, full, i])

  const choose = (c: number) => {
    if (picked !== null || !done) return
    const fx = rules.choiceFx(scene, scene.choices[c].trait)
    const after = apply(meters, fx)
    setPicked(c)
    setTraits((t) => ({ ...t, [scene.choices[c].trait]: t[scene.choices[c].trait] + 1 }))
    setFlash(fx)
    setMeters(after)
    const gone = out(after)
    if (gone) { sfx.flip(); setBurnout({ meter: gone, date: scene.date }); return }
    sfx.built()
    // what the real year does before the next scene (or the end of the year)
    const isLast = i + 1 >= scenes.length
    const to = isLast ? data.sim.lastDay : scenes[i + 1].date
    setBetween({ ...rules.between(scene.date, to), to, last: isLast })
  }
  const next = () => {
    if (!between) return
    sfx.flip()
    const after = apply(meters, between.fx)
    setMeters(after)
    setFlash(between.fx)
    const gone = out(after)
    if (gone) { setBurnout({ meter: gone, date: between.to }); return }
    setI((n) => n + 1); setPicked(null); setTyped(0); setBetween(null)
  }
  const finish = () => {
    const p = personas[personaFor(traits)]
    finishRun({ persona: p.name, line: p.line, picks: i + 1, survived: !burnout, outMeter: burnout?.meter, outDate: burnout?.date, meters })
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (ended) { if (e.key === 'Enter') finish(); return }
      if (!done) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setTyped(full) } return }
      if (picked === null) { const n = +e.key; if (n >= 1 && n <= scene.choices.length) choose(n - 1) }
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); next() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  if (ended) {
    const t = data.totals
    const p = personas[personaFor(traits)]
    const left = scenes.length - i - 1
    return (
      <div className={`story ending ${burnout ? 'crunch' : ''}`}>
        <Bars m={meters} flash={null} />
        {burnout ? (
          <>
            <p className="kicker">{fmtDate(burnout.date)} · game over</p>
            <h2>{OUT_LINE[burnout.meter]}. You burned out.</h2>
            <p>You made it to {fmtDate(burnout.date)}, {i + 1} of {scenes.length} scenes in.{left > 0 ? ` The real year kept going without you: ${left} more ${left === 1 ? 'moment' : 'moments'} you never got to.` : ''} Next time, watch your {METERS.find((m) => m.id === burnout.meter)!.name.toLowerCase()}.</p>
          </>
        ) : (
          <>
            <p className="kicker">{data.year} · you made it</p>
            <h2>You survived the year</h2>
            <p>{data.repo ? repoEnding(data) : `${fmtNum(t.commits)} commits on ${t.activeDays} days. ${fmtNum(t.releases)} releases. ${data.sim.crunches.length} Hackyard builds, one robot, one silver medal, and one lock missed by five minutes.`} And you're still standing.</p>
          </>
        )}
        <div className="persona">
          <small>You played it as</small>
          <b>{p.name}</b>
          <span>{p.line}</span>
        </div>
        <div className="row center"><button className="primary big2" onClick={finish} autoFocus>See your card</button></div>
      </div>
    )
  }

  return (
    <div className={`story ${scene.crunch ? 'crunch' : ''}`} key={scene.id}>
      <Bars m={meters} flash={flash} />
      <div className="dots" aria-label={`Scene ${i + 1} of ${scenes.length}`}>{scenes.map((s, n) => <i key={s.id} className={n < i ? 'past' : n === i ? 'now' : ''} />)}</div>
      <p className="kicker">{scene.kicker}</p>
      <h2>{scene.title}</h2>
      <p className="text" onClick={() => setTyped(full)}>{scene.text.slice(0, typed)}{!done && <span className="caret" />}</p>
      {done && (
        <>
          {scene.quote && <p className="quote"><small>actual commit</small>{scene.quote}</p>}
          <div className="facts">{scene.facts.map((f) => <span key={f}>{f}</span>)}</div>
          {picked === null ? (
            <>
              <p className="ask">{scene.ask}</p>
              <div className="choices">
                {scene.choices.map((c, n) => (
                  <button key={c.label} onClick={() => choose(n)}><kbd>{n + 1}</kbd><span>{c.label}</span><Fx fx={rules.choiceFx(scene, c.trait)} /></button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="you">“{scene.choices[picked].label}”</p>
              <p className="reply">{scene.choices[picked].reply}</p>
              {between && between.to > scene.date && (
                <p className="meanwhile">
                  <small>Until {fmtDate(between.to)}</small>
                  {between.commits ? `${plural(between.commits, 'commit')} on ${plural(between.days, 'day')}` : 'No commits'}{between.rest ? `, ${plural(between.rest, 'day')} off` : ''}{between.releases ? `, ${plural(between.releases, 'release')}` : ''}.
                  <Fx fx={between.fx} />
                </p>
              )}
              <div className="row"><button className="primary" onClick={next} autoFocus>{i + 1 < scenes.length ? 'Next' : 'Finish the year'}</button></div>
            </>
          )}
        </>
      )}
    </div>
  )
}

const plural = (n: number, w: string) => `${fmtNum(n)} ${w}${n === 1 ? '' : 's'}`
