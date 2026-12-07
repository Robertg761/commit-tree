import { useGame } from '../store'

export function Intro() {
  const data = useGame((s) => s.data)!
  const lightsOn = useGame((s) => s.lightsOn)
  const turnOn = useGame((s) => s.turnOnLights)
  const setPhase = useGame((s) => s.setPhase)
  return (
    <div className="panel center">
      {!lightsOn ? (
        <>
          <p className="kicker">Hackyard Yard #8 · Wrapped</p>
          <h1>Desk Year</h1>
          <p>A year of {data.owner}'s public commits, replayed at the desk where they happened.</p>
          <button className="big" onClick={turnOn} autoFocus>Flip the light switch</button>
        </>
      ) : (
        <>
          <h1>{data.year}. Same desk.</h1>
          <p>{data.totals.commits.toLocaleString()} commits across {data.totals.reposTouched} public repos.</p>
          <button className="big" onClick={() => setPhase('rhythm')} autoFocus>Sit down</button>
        </>
      )}
    </div>
  )
}
