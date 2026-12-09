import { useGame } from '../store'
import { fmtDate, fmtNum } from '../data'
import { sfx } from '../sfx'

export function Intro() {
  const data = useGame((s) => s.data)!
  const startRun = useGame((s) => s.startRun)
  const goHome = useGame((s) => s.goHome)
  const r = data.repo
  return (
    <div className="panel center intro">
      <p className="kicker">{r ? `${r.fullName} · ${data.year}` : `January 1, ${data.year}`}</p>
      <h1>{r ? r.name : `You are ${data.owner}.`}</h1>
      {r ? (
        <p>{r.description ? `“${r.description}” ` : ''}You sit at its desk for {data.year}. Every number in this story is real: {fmtNum(data.totals.commits)} commits on {r.branch}, read from GitHub on {fmtDate(r.fetchedAt.slice(0, 10))}. The choices are yours. They change the jokes, never the facts.</p>
      ) : (
        <p>Every number in this story is real: {fmtNum(data.totals.commits)} commits from {data.totals.reposTouched} public repos. The choices are yours. They change the jokes, never the facts.</p>
      )}
      <p className="goal"><b>Your goal: survive the year.</b> Keep ⚡ Energy, ☕ Coffee and 🙂 Morale above zero until December. Every answer costs something, and the real year costs more: busy weeks drain you, quiet ones let you recover.</p>
      <button className="big" onClick={() => { sfx.unlock(); startRun() }} autoFocus>Sit down</button>
      <p><button className="link" onClick={goHome}>Pick another repo</button></p>
    </div>
  )
}
