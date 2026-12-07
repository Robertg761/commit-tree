import { useEffect, useRef, useState } from 'react'
import { useGame, mug, type ShiftResult } from '../store'
import { fmtDate, type Kind, type Shift } from '../data'

const DURATION = 20
const HERMIT_LOCK_AT = 5 // seconds of coffee left when Hermit's ship lock closes
const KEYS: Record<string, Kind> = { arrowleft: 'fix', a: 'fix', arrowdown: 'chore', s: 'chore', arrowright: 'feature', d: 'feature' }
const LABEL: Record<Kind, string> = { fix: 'Fix', chore: 'Chore', feature: 'Feature' }
const HINT: Record<Kind, string> = { fix: '← A', chore: '↓ S', feature: '→ D' }
const FLASH_OK = 220, FLASH_BAD = 420

type Stage = 'ready' | 'play' | 'done'
interface Flash { ok: boolean; kind: Kind; why: string }

export function ShiftGame() {
  const data = useGame((s) => s.data)!
  const id = useGame((s) => s.activeShift)!
  const shift = data.shifts.find((s) => s.id === id)!
  const [round, setRound] = useState(0)
  return <Round key={`${id}-${round}`} shift={shift} onReplay={() => setRound((r) => r + 1)} />
}

function Round({ shift, onReplay }: { shift: Shift; onReplay: () => void }) {
  const setPhase = useGame((s) => s.setPhase)
  const finish = useGame((s) => s.finishShift)
  const deck = shift.deck
  const [stage, setStage] = useState<Stage>('ready')
  const [i, setI] = useState(0)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [flash, setFlash] = useState<Flash | null>(null)
  const [checkpoint, setCheckpoint] = useState<string | null>(null)
  const [left, setLeft] = useState(DURATION)
  const [lockMissed, setLockMissed] = useState(false)
  const [tally, setTally] = useState({ correct: 0, seen: 0, best: 0 })

  // Game state lives in a ref so the key handler (bound once) never reads a stale closure.
  const g = useRef({ stage: 'ready' as Stage, i: 0, score: 0, streak: 0, best: 0, correct: 0, seen: 0, busy: false, queued: null as Kind | null, tag: 0, start: 0 })
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)) }

  const end = (missed: boolean) => {
    const s = g.current
    if (s.stage !== 'play') return
    s.stage = 'done'
    mug.level = missed ? HERMIT_LOCK_AT / DURATION : 0
    setLockMissed(missed)
    setStage('done')
    setTally({ correct: s.correct, seen: s.seen, best: s.best })
    const r: ShiftResult = { score: s.score, correct: s.correct, seen: s.seen, bestStreak: s.best, lockMissed: missed }
    finish(shift.id, r)
  }

  const answer = (k: Kind) => {
    const s = g.current
    if (s.stage !== 'play') return
    if (s.busy) { s.queued = k; return } // buffer one press during feedback
    const card = deck[s.i % deck.length]
    const ok = k === card.kind
    s.streak = ok ? s.streak + 1 : 0
    s.best = Math.max(s.best, s.streak)
    s.seen++
    if (ok) { s.correct++; s.score += 100 * (1 + Math.floor(s.streak / 3) * 0.5) }
    // Release tags dated before the next card are checkpoints; a correct answer banks one bonus.
    const next = deck[s.i + 1]
    let shipped: string | null = null, count = 0
    while (next && s.tag < shift.tags.length && shift.tags[s.tag].date <= next.date) { shipped = shift.tags[s.tag].name; count++; s.tag++ }
    if (shipped) {
      if (ok) s.score += 150
      setCheckpoint(`${count > 1 ? `Shipped ${shipped} (+${count - 1} more)` : `Shipped ${shipped}`}${ok ? ' · +150' : ' · bonus missed'}`)
      later(() => setCheckpoint(null), 1200)
    }
    setScore(s.score); setStreak(s.streak)
    setFlash({ ok, kind: card.kind, why: card.why })
    s.busy = true
    later(() => {
      s.busy = false
      s.i++
      setFlash(null); setI(s.i)
      if (s.i >= deck.length) return end(false) // ran out of cards: shift done early
      const q = s.queued; s.queued = null
      if (q) answer(q)
    }, ok ? FLASH_OK : FLASH_BAD)
  }

  const begin = () => {
    const s = g.current
    if (s.stage !== 'ready') return
    s.stage = 'play'; s.start = performance.now()
    mug.level = 1
    setStage('play')
  }

  // timer → mug drains; HUD text updates at 10 Hz
  useEffect(() => {
    if (stage !== 'play') return
    let raf = 0
    const tick = () => {
      const t = DURATION - (performance.now() - g.current.start) / 1000
      mug.level = Math.max(0, t / DURATION)
      setLeft(Math.max(0, Math.ceil(t * 10) / 10))
      if (shift.cursed && t <= HERMIT_LOCK_AT) return end(true)
      if (t <= 0) return end(false)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage])

  const handlers = useRef({ answer, begin })
  handlers.current = { answer, begin }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const st = g.current.stage
      const k = KEYS[e.key.toLowerCase()]
      if (st === 'ready' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); handlers.current.begin() }
      else if (st === 'play' && k) { e.preventDefault(); handlers.current.answer(k) }
      else if (e.key === 'Escape') setPhase('desk')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setPhase])

  const card = deck[Math.min(i, deck.length - 1)]
  const aiPct = Math.round((shift.aiCommits / Math.max(1, shift.commits)) * 100)
  const span = shift.first ? `${fmtDate(shift.first)} – ${fmtDate(shift.last!)}` : 'this year'

  return (
    <div className="monitor" role="dialog" aria-label={`${shift.name} shift`}>
      <div className="monitor-bar">
        <span>{shift.repo}</span>
        <span>{stage === 'play' ? `☕ ${left.toFixed(1)}s` : shift.yard ? `Yard #${shift.yard}` : 'side project'}</span>
      </div>

      {stage === 'ready' && (
        <div className="monitor-body center">
          <h2>{shift.name} shift</h2>
          {shift.blurb && <p className="muted">{shift.blurb}</p>}
          <p>{deck.length} real commit messages from {span}, oldest first. Tag each one by how it reads.</p>
          <div className="keys"><kbd>←/A</kbd> Fix <kbd>↓/S</kbd> Chore <kbd>→/D</kbd> Feature</div>
          <p className="muted">The mug is your clock: {DURATION} seconds of coffee.{shift.tags.length ? ` ${shift.tags.length} release tags are checkpoints: answer right as one ships for a bonus.` : ''}</p>
          <div className="row center">
            <button onClick={() => setPhase('desk')}>Back</button>
            <button className="primary" onClick={begin} autoFocus>Start (Space)</button>
          </div>
        </div>
      )}

      {stage === 'play' && (
        <div className="monitor-body">
          <div className="hud"><span>Score {Math.round(score)}</span><span>{i + 1}/{deck.length}</span><span>Streak {streak}{streak >= 3 ? ' 🔥' : ''}</span></div>
          <div className={`commit ${flash ? (flash.ok ? 'ok' : 'bad') : ''}`} key={i}>
            <div className="commit-meta">{fmtDate(card.date)}{card.ai ? ' · agent session' : ''}</div>
            <div className="commit-msg">{card.msg}</div>
            <div className="commit-answer" aria-live="polite">{flash && <>{flash.ok ? '✓' : '✗'} {LABEL[flash.kind]} <span className="muted">· {flash.why}</span></>}</div>
          </div>
          <div className="checkpoint" aria-live="polite">{checkpoint ? `🚀 ${checkpoint}` : ''}</div>
          <div className="row center answers">
            {(['fix', 'chore', 'feature'] as Kind[]).map((k) => (
              <button key={k} className={`ans ${k}`} onClick={() => answer(k)}>{LABEL[k]} <small>{HINT[k]}</small></button>
            ))}
          </div>
        </div>
      )}

      {stage === 'done' && (
        <div className="monitor-body center">
          {lockMissed ? (
            <>
              <h2 className="bad-text">SHIP LOCK CLOSED</h2>
              <p>Hermit missed the Yard #7 ship lock by five minutes. So its shift closes with {HERMIT_LOCK_AT} seconds of coffee still in the mug. Some shifts are lessons.</p>
            </>
          ) : <h2>{g.current.i >= deck.length ? 'Deck cleared!' : 'Shift over'}</h2>}
          <div className="stats">
            <div><b>{lockMissed ? '—' : Math.round(score)}</b><span>score</span></div>
            <div><b>{tally.correct}/{tally.seen}</b><span>tagged right</span></div>
            <div><b>{tally.best}</b><span>best streak</span></div>
          </div>
          <p className="muted">
            {shift.repo}, {span}: {shift.commits} commits on {shift.activeDays} days, {aiPct}% signed by an AI agent
            {shift.tags.length ? `, ${shift.tags.length} releases` : ''}.
          </p>
          <div className="row center">
            <button onClick={onReplay}>Replay</button>
            <button className="primary" onClick={() => setPhase('desk')} autoFocus>Back to the desk</button>
          </div>
        </div>
      )}
    </div>
  )
}
