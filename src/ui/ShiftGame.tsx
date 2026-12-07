import { useCallback, useEffect, useRef, useState } from 'react'
import { useGame, type ShiftResult } from '../store'
import { fmtDate, type Kind, type Shift } from '../data'

const DURATION = 30
const HERMIT_LOCK_AT = 5 // seconds left when Hermit's ship lock slams (he missed Yard #7 by 5 minutes)
const KEYS: Record<string, Kind> = { ArrowLeft: 'fix', a: 'fix', A: 'fix', ArrowDown: 'chore', s: 'chore', S: 'chore', ArrowRight: 'feature', d: 'feature', D: 'feature' }
const LABEL: Record<Kind, string> = { fix: 'Fix', chore: 'Chore', feature: 'Feature' }

type Stage = 'ready' | 'play' | 'done'

export function ShiftGame() {
  const data = useGame((s) => s.data)!
  const id = useGame((s) => s.activeShift)!
  const shift = data.shifts.find((s) => s.id === id)!
  const [round, setRound] = useState(0)
  return <Round key={`${id}-${round}`} shift={shift} onReplay={() => setRound((r) => r + 1)} />
}

function Round({ shift, onReplay }: { shift: Shift; onReplay: () => void }) {
  const setMug = useGame((s) => s.setMug)
  const setPhase = useGame((s) => s.setPhase)
  const finish = useGame((s) => s.finishShift)
  const [stage, setStage] = useState<Stage>('ready')
  const [i, setI] = useState(0)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [best, setBest] = useState(0)
  const [correct, setCorrect] = useState(0)
  const [seen, setSeen] = useState(0)
  const [flash, setFlash] = useState<{ ok: boolean; kind: Kind; raw: string } | null>(null)
  const [checkpoint, setCheckpoint] = useState<string | null>(null)
  const [left, setLeft] = useState(DURATION)
  const [lockMissed, setLockMissed] = useState(false)
  const tagIdx = useRef(0)
  const startAt = useRef(0)
  const deck = shift.deck
  const card = deck[i % deck.length]

  const end = useCallback((missed = false) => {
    setStage('done')
    setLockMissed(missed)
    setMug(missed ? 0.15 : 0)
  }, [setMug])

  // record result once the round ends
  const recorded = useRef(false)
  useEffect(() => {
    if (stage !== 'done' || recorded.current) return
    recorded.current = true
    const r: ShiftResult = { score, correct, seen, bestStreak: best, lockMissed }
    finish(shift.id, r)
  }, [stage, score, correct, seen, best, lockMissed, finish, shift.id])

  // timer → mug drains
  useEffect(() => {
    if (stage !== 'play') return
    let raf = 0
    const tick = () => {
      const t = DURATION - (performance.now() - startAt.current) / 1000
      setLeft(Math.max(0, t))
      setMug(Math.max(0, t / DURATION))
      if (shift.cursed && t <= HERMIT_LOCK_AT) return end(true)
      if (t <= 0) return end(false)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [stage, shift.cursed, end, setMug])

  const answer = useCallback((k: Kind) => {
    if (stage !== 'play' || flash) return
    const ok = k === card.kind
    const nextStreak = ok ? streak + 1 : 0
    setStreak(nextStreak)
    setBest((b) => Math.max(b, nextStreak))
    setSeen((n) => n + 1)
    if (ok) { setCorrect((n) => n + 1); setScore((s) => s + 100 * (1 + Math.floor(nextStreak / 3) * 0.5)) }
    setFlash({ ok, kind: card.kind, raw: card.raw })
    // release tags between this card and the next one are checkpoints
    const nextCard = deck[(i + 1) % deck.length]
    let shipped: string | null = null, count = 0
    while (tagIdx.current < shift.tags.length && shift.tags[tagIdx.current].date <= nextCard.date && i + 1 < deck.length) {
      shipped = shift.tags[tagIdx.current].name; count++; tagIdx.current++
    }
    if (shipped) {
      setCheckpoint(count > 1 ? `Shipped ${shipped} (+${count - 1} more releases)` : `Shipped ${shipped}`)
      setScore((s) => s + 50 * Math.min(count, 4))
      setTimeout(() => setCheckpoint(null), 1300)
    }
    setTimeout(() => { setFlash(null); setI((n) => n + 1) }, ok ? 260 : 650)
  }, [stage, flash, card, streak, deck, i, shift.tags])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (stage === 'ready' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); begin() }
      else if (stage === 'play' && KEYS[e.key]) { e.preventDefault(); answer(KEYS[e.key]) }
      else if (e.key === 'Escape') setPhase('desk')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function begin() {
    startAt.current = performance.now()
    setMug(1)
    setStage('play')
  }

  const aiPct = Math.round((shift.aiCommits / Math.max(1, shift.commits)) * 100)

  return (
    <div className="monitor">
      <div className="monitor-bar">
        <span>{shift.repo}</span>
        <span>{stage === 'play' ? `☕ ${left.toFixed(1)}s` : shift.yard ? `Yard #${shift.yard}` : 'side project'}</span>
      </div>

      {stage === 'ready' && (
        <div className="monitor-body center">
          <h2>{shift.name} shift</h2>
          {shift.blurb && <p className="muted">{shift.blurb}</p>}
          <p>Real commit messages from {shift.repo} scroll in, oldest first. Tag each one the way it reads.</p>
          <div className="keys"><kbd>←/A</kbd> Fix <kbd>↓/S</kbd> Chore <kbd>→/D</kbd> Feature</div>
          <p className="muted">The mug is your clock: 30 seconds of coffee.{shift.tags.length ? ' Release tags are checkpoints worth bonus points.' : ''}</p>
          <div className="row center">
            <button onClick={() => setPhase('desk')}>Back</button>
            <button className="primary" onClick={begin} autoFocus>Start (Space)</button>
          </div>
        </div>
      )}

      {stage === 'play' && (
        <div className="monitor-body">
          <div className="hud"><span>Score {Math.round(score)}</span><span>Streak {streak}{streak >= 3 ? ' 🔥' : ''}</span></div>
          <div className={`commit ${flash ? (flash.ok ? 'ok' : 'bad') : ''}`} key={i}>
            <div className="commit-meta">{fmtDate(card.date)}{card.ai ? ' · AI-assisted' : ''}</div>
            <div className="commit-msg">{card.msg}</div>
            {flash && <div className="commit-answer">{flash.ok ? '✓' : '✗'} {LABEL[flash.kind]} <span className="muted">· “{flash.raw}”</span></div>}
          </div>
          {checkpoint && <div className="checkpoint">🚀 {checkpoint}</div>}
          <div className="row center answers">
            {(['fix', 'chore', 'feature'] as Kind[]).map((k) => (
              <button key={k} className={`ans ${k}`} onClick={() => answer(k)}>{LABEL[k]}</button>
            ))}
          </div>
        </div>
      )}

      {stage === 'done' && (
        <div className="monitor-body center">
          {lockMissed ? (
            <>
              <h2 className="bad-text">SHIP LOCK CLOSED</h2>
              <p>The lock slammed with {HERMIT_LOCK_AT} seconds of coffee left. Hermit missed Yard #7 by five minutes, and no exception was given. This shift can't be won either.</p>
            </>
          ) : <h2>Shift over</h2>}
          <div className="stats">
            <div><b>{Math.round(score)}</b><span>score</span></div>
            <div><b>{correct}/{seen}</b><span>tagged right</span></div>
            <div><b>{best}</b><span>best streak</span></div>
          </div>
          <p className="muted">
            {shift.repo} in {shift.first ? `${fmtDate(shift.first)} – ${fmtDate(shift.last!)}` : 'this year'}: {shift.commits} commits on {shift.activeDays} days, {aiPct}% AI-assisted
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
