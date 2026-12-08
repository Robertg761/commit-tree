import { useGame } from '../store'
import { fmtNum } from '../data'
import { sfx } from '../sfx'

export function Intro() {
  const data = useGame((s) => s.data)!
  const lightsOn = useGame((s) => s.lightsOn)
  const turnOn = useGame((s) => s.turnOnLights)
  const startRun = useGame((s) => s.startRun)
  const best = useGame((s) => s.best)
  return (
    <div className="panel center intro">
      {!lightsOn ? (
        <>
          <p className="kicker">Hackyard Yard #8 · Wrapped</p>
          <h1>Desk Year</h1>
          <p>Live a developer's whole {data.year} in two minutes. Every bug, idea and late night on this desk comes from {data.owner}'s real commits.</p>
          <button className="big" onClick={() => { sfx.unlock(); sfx.tick(); turnOn() }} autoFocus>Flip the light switch</button>
        </>
      ) : (
        <>
          <p className="kicker">January 1, {data.year}</p>
          <h1>Clean desk. Full mug.</h1>
          <p>{fmtNum(data.totals.commits)} commits are coming. See how many you can keep up with.</p>
          <ul className="howto">
            <li><b>Tap</b> bugs, clutter and code</li>
            <li><b>Hold</b> lightbulbs to build them</li>
            <li><b>Refill</b> the mug before it runs dry</li>
          </ul>
          <button className="big" onClick={() => { sfx.unlock(); startRun() }} autoFocus>Sit down</button>
          {best && <p className="muted">Your best: {fmtNum(best.kept + best.robot)} of {fmtNum(best.total)}</p>}
        </>
      )}
    </div>
  )
}
