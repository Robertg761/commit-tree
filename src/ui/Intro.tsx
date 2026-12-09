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
      <p className="kicker">{r ? `${r.fullName} · ${data.year}` : `@${data.owner} · ${data.year}`}</p>
      <h1>{r ? r.name : 'One developer\'s year'}</h1>
      <p>{r?.description ? `“${r.description}” ` : ''}Watch its {data.year} grow into a tree, one real day at a time. {fmtNum(data.totals.commits)} commits {r ? `on ${r.branch}, read from GitHub on ${fmtDate(r.fetchedAt.slice(0, 10))}` : `from ${data.totals.reposTouched} public repos`}.</p>
      <ul className="legend">
        <li><b>🌿 Leaves</b> are commits. Busy weeks grow big branches.</li>
        <li><b>🌸 Flowers</b> are releases. <b>🐦 Birds</b> are {r ? 'people' : 'projects'} arriving for the first time.</li>
        <li><b>🍊 The golden fruit</b> is the busiest day. Quiet weeks leave the trunk bare.</li>
      </ul>
      <p className="muted">It stops at the big moments. Tap any leaf to read the real commit.</p>
      <button className="big" onClick={() => { sfx.unlock(); startRun() }} autoFocus>Plant the seed</button>
      <p><button className="link" onClick={goHome}>Pick another repo</button></p>
    </div>
  )
}
