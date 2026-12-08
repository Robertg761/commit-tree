import { useGame } from '../store'
import { fmtNum } from '../data'
import { sfx } from '../sfx'

export function Intro() {
  const data = useGame((s) => s.data)!
  const lightsOn = useGame((s) => s.lightsOn)
  const turnOn = useGame((s) => s.turnOnLights)
  const startRun = useGame((s) => s.startRun)
  return (
    <div className="panel center intro">
      {!lightsOn ? (
        <>
          <p className="kicker">Hackyard Yard #8 · Wrapped</p>
          <h1>Desk Year</h1>
          <p>A short story about one developer's {data.year}. You make the calls. The git log keeps the receipts.</p>
          <button className="big" onClick={() => { sfx.unlock(); sfx.tick(); turnOn() }} autoFocus>Flip the light switch</button>
        </>
      ) : (
        <>
          <p className="kicker">January 1, {data.year}</p>
          <h1>You are {data.owner}.</h1>
          <p>Every number in this story is real: {fmtNum(data.totals.commits)} commits from {data.totals.reposTouched} public repos. The choices are yours. They change the jokes, never the facts.</p>
          <button className="big" onClick={() => { sfx.unlock(); startRun() }} autoFocus>Sit down</button>
        </>
      )}
    </div>
  )
}
