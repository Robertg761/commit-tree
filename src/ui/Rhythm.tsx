import { useGame } from '../store'
import { MONTHS, fmtDate, fmtHour, fmtNum } from '../data'

export function Rhythm() {
  const data = useGame((s) => s.data)!
  const step = useGame((s) => s.rhythmStep)
  const setStep = useGame((s) => s.setRhythmStep)
  const setPhase = useGame((s) => s.setPhase)
  const t = data.totals
  const monthShare = Math.round((data.months[t.peakMonth] / t.commits) * 100)
  const aiOneIn = Math.round(t.commits / Math.max(1, t.aiCommits))
  const slides = [
    { k: 'The wall calendar', h: `${t.activeDays} days at the desk`, p: `${fmtNum(t.commits)} commits. Longest run: ${t.longestStreak} days straight, ending ${fmtDate(t.longestStreakEnd)}. Biggest single day: ${fmtDate(t.biggestDay)}, with ${t.biggestDayCount} commits.` },
    { k: 'The clock', h: `The desk hour: ${fmtHour(t.peakHour)}`, p: `${fmtNum(data.hours[t.peakHour])} commits landed between ${fmtHour(t.peakHour)} and ${fmtHour((t.peakHour + 1) % 24)}, more than any other hour (Newfoundland time).` },
    { k: 'The window', h: `${MONTHS[t.peakMonth]} was the skyline`, p: `${fmtNum(data.months[t.peakMonth])} commits, ${monthShare}% of the whole year, in one month. Each building outside is a month.` },
    { k: 'The second chair', h: `1 in ${aiOneIn} commits was signed by an AI agent`, p: `${fmtNum(t.aiCommits)} commits went in under Claude or Codex's name, from agent sessions in these repos. ${fmtNum(t.humanCommits)} went in under ${data.owner}. Most of the year had company either way.` },
  ]
  const s = slides[step]
  const next = () => (step < slides.length - 1 ? setStep(step + 1) : setPhase('desk'))
  return (
    <div className="panel bottom">
      <p className="kicker">{s.k} · {step + 1}/{slides.length}</p>
      <h2>{s.h}</h2>
      <p>{s.p}</p>
      <div className="row">
        {step > 0 && <button onClick={() => setStep(step - 1)}>Back</button>}
        <button className="primary" onClick={next} autoFocus>{step < slides.length - 1 ? 'Next' : 'Start the shifts'}</button>
      </div>
    </div>
  )
}
