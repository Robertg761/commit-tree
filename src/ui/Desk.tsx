import { useGame } from '../store'

export function Desk() {
  const data = useGame((s) => s.data)!
  const results = useGame((s) => s.results)
  const start = useGame((s) => s.startShift)
  const setPhase = useGame((s) => s.setPhase)
  const played = Object.keys(results).length
  return (
    <div className="panel bottom slim">
      <p><b>Eight shifts.</b> Click a sticky note on the wall (or a name below). Each one is 20 seconds of real commit messages from that project.</p>
      <div className="chips">
        {data.shifts.map((s) => (
          <button key={s.id} className={results[s.id] ? 'chip done' : 'chip'} onClick={() => start(s.id)}>
            {s.name}{results[s.id] ? (results[s.id].lockMissed ? ' ✗' : ' ✓') : ''}
          </button>
        ))}
      </div>
      <div className="row">
        <span className="muted">{played}/8 shifts played{played === 0 ? ' · play one to unlock your card' : ' · every shift adds a row to your card'}</span>
        <button className="primary" disabled={played < 1} onClick={() => setPhase('reveal')}>Clock out and see your card</button>
      </div>
    </div>
  )
}
