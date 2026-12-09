import { useEffect, useMemo, useState } from 'react'
import { useGame, live } from '../store'
import { fmtNum } from '../data'
import { dayOfYear } from '../sim'
import { buildStory, personaFor, PERSONAS, type Trait } from '../story'
import { buildRepoStory, repoEnding, REPO_PERSONAS } from '../repo/story'
import { sfx } from '../sfx'

const SPEED = 55 // characters a second

/** The year as a short story. Read a scene, make a call, hear what the git log has to say about it. */
export function Story() {
  const data = useGame((s) => s.data)!
  const finishRun = useGame((s) => s.finishRun)
  const scenes = useMemo(() => (data.repo ? buildRepoStory(data) : buildStory(data)), [data])
  const personas = data.repo ? REPO_PERSONAS : PERSONAS
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [typed, setTyped] = useState(0)
  const [traits, setTraits] = useState<Record<Trait, number>>({ chaos: 0, craft: 0, bot: 0, zen: 0 })
  const scene = scenes[i]
  const ended = i >= scenes.length
  const full = scene ? scene.text.length : 0
  const done = typed >= full

  // the room follows the story: calendar, clock, robot, shelf and camera
  useEffect(() => {
    if (!scene) { live.pose = 'desk'; live.crunch = false; live.day = dayOfYear(data.sim.lastDay); live.screen = `${data.year}\nthat's a wrap`; return }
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
    live.mug = Math.max(0.15, 1 - i / scenes.length)
  }, [scene, i, scenes.length, data])

  useEffect(() => {
    if (ended || done) return
    const id = window.setInterval(() => setTyped((n) => { if (n % 3 === 0) sfx.tick(420 + (n % 5) * 30); return Math.min(full, n + 2) }), 2000 / SPEED)
    return () => clearInterval(id)
  }, [ended, done, full, i])

  const choose = (c: number) => {
    if (picked !== null || !done) return
    sfx.built()
    setPicked(c)
    setTraits((t) => ({ ...t, [scene.choices[c].trait]: t[scene.choices[c].trait] + 1 }))
  }
  const next = () => { sfx.flip(); setI((n) => n + 1); setPicked(null); setTyped(0) }
  const finish = () => {
    const p = personas[personaFor(traits)]
    finishRun({ persona: p.name, line: p.line, picks: scenes.length })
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
    return (
      <div className="story ending">
        <p className="kicker">{data.year} · that's a wrap</p>
        <h2>One year at this desk</h2>
        <p>{data.repo ? repoEnding(data) : `${fmtNum(t.commits)} commits on ${t.activeDays} days. ${fmtNum(t.releases)} releases. ${data.sim.crunches.length} Hackyard builds, one robot, one silver medal, and one lock missed by five minutes.`}</p>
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
                {scene.choices.map((c, n) => <button key={c.label} onClick={() => choose(n)}><kbd>{n + 1}</kbd>{c.label}</button>)}
              </div>
            </>
          ) : (
            <>
              <p className="you">“{scene.choices[picked].label}”</p>
              <p className="reply">{scene.choices[picked].reply}</p>
              <div className="row"><button className="primary" onClick={next} autoFocus>{i + 1 < scenes.length ? 'Next' : 'Finish the year'}</button></div>
            </>
          )}
        </>
      )}
    </div>
  )
}
