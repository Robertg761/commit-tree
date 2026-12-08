import { useEffect, useState } from 'react'
import { useGame } from '../store'
import { MONTHS, fmtDate, fmtHour, fmtNum } from '../data'
import { reviews } from '../card'
import { sfx } from '../sfx'

/** Year-end review: the real stats, one at a time, then three reviewers on how well you kept up. */
export function Review() {
  const data = useGame((s) => s.data)!
  const run = useGame((s) => s.run)!
  const setPhase = useGame((s) => s.setPhase)
  const startRun = useGame((s) => s.startRun)
  const t = data.totals
  const aiPct = Math.round((t.aiCommits / t.commits) * 100)
  const rows: [string, string, string][] = [
    [fmtNum(t.commits), 'commits', `across ${t.reposTouched} public repos`],
    [String(t.activeDays), 'days at the desk', `longest run ${t.longestStreak} days, ending ${fmtDate(t.longestStreakEnd)}`],
    [fmtHour(t.peakHour), 'busiest hour', 'the rush always came after dark'],
    [MONTHS[t.peakMonth], 'busiest month', `${fmtNum(data.months[t.peakMonth])} commits, ${Math.round((data.months[t.peakMonth] / t.commits) * 100)}% of the year`],
    [fmtNum(t.biggestDayCount), 'commits in one day', fmtDate(t.biggestDay)],
    [`${aiPct}%`, 'signed by an AI agent', `${fmtNum(t.aiCommits)} commits from the second chair`],
    [String(t.releases), 'releases shipped', `${data.sim.crunches.length} Hackyard builds along the way`],
  ]
  const [shown, setShown] = useState(0)
  const all = rows.length + 1
  useEffect(() => {
    if (shown >= all) return
    const id = window.setTimeout(() => { setShown((n) => n + 1); sfx.tick(500 + shown * 60) }, shown === 0 ? 500 : 650)
    return () => clearTimeout(id)
  }, [shown, all])
  const rv = reviews(run)
  return (
    <div className="panel review">
      <p className="kicker">Year-end review · {data.year}</p>
      <h2>The year, for real</h2>
      <div className="rows">
        {rows.slice(0, shown).map(([v, l, d]) => (
          <div key={l} className="rrow"><b>{v}</b><span>{l}<small>{d}</small></span></div>
        ))}
      </div>
      {shown > rows.length && (
        <div className="verdict">
          <p className="kept">You kept up with <b>{fmtNum(run.kept + run.robot)}</b> of {fmtNum(run.total)}{run.robot ? <> <small>(you {fmtNum(run.kept)}, robot {fmtNum(run.robot)})</small></> : null}</p>
          <div className="scores">
            {rv.map((r) => <div key={r.who}><b>{r.score}/10</b><span>{r.who}</span><small>“{r.line}”</small></div>)}
          </div>
          <div className="row center">
            <button onClick={startRun}>Live it again</button>
            <button className="primary" onClick={() => setPhase('reveal')} autoFocus>See your card</button>
          </div>
        </div>
      )}
      {shown <= rows.length && <div className="row center"><button onClick={() => setShown(all)}>Skip</button></div>}
    </div>
  )
}
