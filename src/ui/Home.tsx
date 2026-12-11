import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { parseRepo } from '../repo/github'
import { EXAMPLES } from '../repo/load'
import { sfx } from '../sfx'
import { SoundToggle } from './SoundToggle'
import { iconURL } from '../icons'

const year = new Date().getFullYear()
/** The full entrance (letters falling into place) plays on the first visit only; coming back is a quick fade. */
let seen = false
/** Phones get no autofocus: the keyboard would cover the page before anyone has read it. */
const finePointer = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches

/** When GitHub's limit opens up again, in words: a time, or "in a minute" when it's that close. */
function reopensAt(at?: number) {
  if (!at) return 'It opens up within the hour.'
  const s = (at - Date.now()) / 1000
  return s < 90 ? 'It opens up in about a minute.' : `It opens up at ${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0')}.`
}

/** What's wrong with a paste that isn't a repo yet, said kindly. */
function hintFor(text: string): string {
  const s = text.trim().replace(/^(https?:\/\/)?(www\.)?/i, '')
  if (/^github\.com\/?$/i.test(s)) return 'Add the owner and repo after it: github.com/owner/repo'
  if (/^github\.com\/[A-Za-z0-9-]{1,39}\/?$/i.test(s) || /^[A-Za-z0-9-]{1,39}\/$/.test(s)) return `That's a person, not a repo. Add the repo's name: ${s.replace(/^github\.com\//i, '').replace(/\/$/, '')}/repo`
  if (/^[A-Za-z0-9._-]{1,100}$/.test(s)) return `Add the owner too: owner/${s}`
  { const m = /^([A-Za-z0-9-]{1,39})\s+([A-Za-z0-9._-]{1,100})$/.exec(s); if (m) return `Put a slash between them: ${m[1]}/${m[2]}` }
  if (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(s) && !/^github\.com/i.test(s)) return 'Only GitHub repos for now: github.com/owner/repo'
  if (/^(github\.com\/)?(orgs|sponsors|topics|marketplace|settings|explore|users|organizations)\//i.test(s)) return 'That\'s a GitHub page, not a repo. Paste a repo: github.com/owner/repo'
  return 'Paste a GitHub repo, like github.com/Robertg761/hermit or Robertg761/hermit'
}

/** The start screen: paste a repo, or pick one that's ready to go. Loading happens right here too. */
export function Home() {
  const error = useGame((s) => s.error)
  const phase = useGame((s) => s.phase)
  const step = useGame((s) => s.step)
  const loadRepo = useGame((s) => s.loadRepo)
  const loadRobert = useGame((s) => s.loadRobert)
  const cancelLoad = useGame((s) => s.cancelLoad)
  const setError = useGame((s) => s.setError)
  const target = useGame((s) => s.target)
  const leaving = useGame((s) => s.leaving)
  const again = useGame((s) => s.again)
  const [text, setText] = useState(error?.repo ?? '')
  const [token, setToken] = useState(() => sessionStorage.getItem('commit-tree:token') ?? '')
  const [showToken, setShowToken] = useState(false)
  const [nudge, setNudge] = useState(0)          // bumps when Plant is pressed with nothing plantable
  const [shake, setShake] = useState(false)
  const [first] = useState(() => !seen)
  const [cold] = useState(() => !seen && useGame.getState().phase === 'loading')
  const [slow, setSlow] = useState(false)        // the load has taken a while: offer a way out
  const [pausedFor, setPausedFor] = useState<string | null>(null) // typing has stopped for a moment: a bad paste can be pointed out
  const [secs, setSecs] = useState(0)            // how long this load has run, shown once it's a wait
  const input = useRef<HTMLInputElement>(null)
  const tokenInput = useRef<HTMLInputElement>(null)
  const busy = phase === 'loading'
  const paused = pausedFor === text
  const [prevSync, setPrevSync] = useState({ busy, target, error })
  if (prevSync.busy !== busy || prevSync.target !== target || prevSync.error !== error) {
    setPrevSync({ busy, target, error })
    // a shared link (?repo=...) says which repo it is planting, in the box
    if (busy && target && text !== target) setText(target)
    // an error from a deep link (?repo=...) brings its repo back into the box, ready to fix
    if (error !== prevSync.error && error?.repo) setText(error.repo)
    if (prevSync.busy !== busy) { setSlow(false); setSecs(0) }
  }
  const parsed = parseRepo(text)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { seen = true; root.current?.closest('.overlay')?.scrollTo({ top: 0 }) }, [])
  // (the caret at the end of the name, so a typed key edits it rather than replacing it)
  useEffect(() => {
    if (error && finePointer) requestAnimationFrame(() => { const el = input.current; if (!el) return; el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length) })
  }, [error])
  // (Escape walks away from a load, as Cancel does; either way the box has the focus again)
  const cancel = () => { sfx.tick(440); cancelLoad(); if (finePointer) requestAnimationFrame(() => input.current?.focus({ preventScroll: true })) }
  useEffect(() => {
    if (!busy) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy])
  useEffect(() => {
    if (!busy) return
    const id = setTimeout(() => setSlow(true), 2500)
    const t0 = performance.now(), tick = setInterval(() => setSecs(Math.floor((performance.now() - t0) / 1000)), 1000)
    return () => { clearTimeout(id); clearInterval(tick) }
  }, [busy])

  const go = (name: string) => {
    if (busy && name.toLowerCase() === target.toLowerCase()) return
    sfx.unlock(); sfx.tick(660)
    if (token.trim()) sessionStorage.setItem('commit-tree:token', token.trim()); else sessionStorage.removeItem('commit-tree:token')
    loadRepo(name)
  }
  const robert = () => { if (busy && !target) return; sfx.unlock(); sfx.tick(660); loadRobert() }
  const submit = () => {
    if (parsed) return go(parsed)
    setNudge((n) => n + 1); setShake(true); sfx.tick(330)
    input.current?.focus()
  }
  useEffect(() => { const id = setTimeout(() => setPausedFor(text), 1200); return () => clearTimeout(id) }, [text])
  useEffect(() => { if (!shake) return; const id = setTimeout(() => setShake(false), 420); return () => clearTimeout(id) }, [shake])
  // (said after a press of Plant, or once typing stops: never while someone is halfway through a name)
  const hint = !busy && (text.trim() ? (!parsed && (paused || nudge) ? hintFor(text) : null) : nudge ? 'Paste a GitHub repo link first.' : null)

  return (
    <div ref={root} className={`home ${cold ? 'cold' : first ? 'first' : 'again'} ${busy && again ? 'reopen' : ''} ${busy && slow ? 'slow' : ''} ${busy ? 'busy' : ''} ${leaving ? 'leaving' : ''} ${error && !busy ? 'has-err' : ''}`}>
      <div className="topbar"><SoundToggle /></div>
      <p className="kicker">Hackyard · Yard #8 · Wrapped</p>
      <h1 aria-label="Commit Tree">{'Commit Tree'.split(' ').map((w, wi) => <span className="word" key={wi}>{[...w].map((ch, ci) => <span key={ci} style={{ animationDelay: `${0.1 + ('Commit Tree'.split(' ').slice(0, wi).join('').length + ci) * 0.045}s` }}>{ch}</span>)}</span>)}</h1>
      <p className="tagline">Plant any GitHub repo and <span className="by-mouse">scroll</span><span className="by-touch">swipe</span> through its&nbsp;{year}. <br />Watch a year of real commits grow into a tree.</p>
      {/* (the wrapper carries the entrance, the form only the shake: ending a shake must not replay the entrance) */}
      <div className="paste-wrap">
      <form className={`paste glass ${shake ? 'shake' : ''}`} onSubmit={(e) => { e.preventDefault(); submit() }}>
        <input ref={input} value={text} onChange={(e) => { setText(e.target.value); setNudge(0); if (error) setError(null) }} placeholder="github.com/owner/repo" aria-label="GitHub repo URL or owner/name" aria-describedby="paste-note" autoFocus={finePointer && !cold} readOnly={busy} spellCheck={false} autoCapitalize="off" autoCorrect="off" enterKeyHint="go" />
        <button className={`primary ${parsed || busy ? '' : 'idle'}`} aria-busy={busy}>{busy ? <><span className="spinner dark" aria-hidden />Planting…</> : 'Plant the seed'}</button>
      </form>
      </div>
      <div className="paste-note" id="paste-note" aria-live="polite">
        {busy ? (
          <p className="status" role="status"><span>{step}…{secs >= 5 && <i className="secs"> {secs} s</i>}</span>{slow && <button type="button" className="link" onClick={cancel}>Cancel</button>}</p>
        ) : error ? (
          <div className="err" role="alert">
            <p><b>{cold ? 'That link didn\'t take root.' : 'That one didn\'t take root.'}</b> {error.message}
              {error.kind === 'ratelimit' && <> {reopensAt(error.resetAt)}</>}
            </p>
            <p className="fix">
              {error.kind === 'ratelimit' && <><button type="button" className="link" onClick={() => { setShowToken(true); setTimeout(() => tokenInput.current?.focus(), 30) }}>Add a GitHub token</button> to keep going now.</>}
              {error.kind === 'notfound' && <>Only public repos can grow here. Check the name.</>}
              {error.kind === 'empty' && <>Try a busier repo.</>}
              {(error.kind === 'network' || error.kind === 'stats') && <button type="button" className="pill again" onClick={() => error.repo ? go(error.repo) : robert()}>Try again</button>}
              {error.kind === 'input' && <button type="button" className="pill again" onClick={() => { setToken(''); sessionStorage.removeItem('commit-tree:token'); if (error.repo) loadRepo(error.repo) }}>Clear the token and try again</button>}
            </p>
          </div>
        ) : hint ? <p className="hint">{hint}</p> : null}
      </div>
      <div className="examples">
        <small>{busy && slow ? 'or grow one of these while you wait' : 'or grow one of these'}</small>
        {/* (the one being planted says so on itself too) */}
        {EXAMPLES.map((e) => <button className={`pill dark ${busy && target.toLowerCase() === e.toLowerCase() ? 'chosen' : ''}`} key={e} onClick={() => go(e)}>{busy && target.toLowerCase() === e.toLowerCase() && <span className="spinner" aria-hidden />}{e.split('/')[1]}</button>)}
        <button className={`pill dark star ${busy && !target ? 'chosen' : ''}`} onClick={robert}>{busy && !target ? <span className="spinner" aria-hidden /> : '✦ '}Robert’s whole {year}</button>
      </div>
      <p className="fine legend">
        <span><img alt="" src={iconURL('leaf', null)} />leaves are commits</span>
        <span><img alt="" src={iconURL('blossom', null)} />blossoms are releases</span>
        <span><img alt="" src={iconURL('bird:', null)} />birds are people or projects</span>
        <span><img alt="" src={iconURL('fruit', null)} />the golden fruit is the busiest day</span>
      </p>
      <p className="fine note">
        Reads public repos from the GitHub API, right in your browser. No sign-in.{' '}
        <button type="button" className="link" onClick={() => setShowToken((v) => !v)}>{showToken ? 'Hide token' : 'Got a token?'}</button>
      </p>
      {showToken && (
        <p className="fine tokenbox glass">
          <input ref={tokenInput} className="token" type="password" value={token} onChange={(e) => setToken(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit() } }} placeholder="GitHub token (optional)" aria-label="GitHub token" />
          Without one, GitHub allows about 5 repos an hour. A fine-grained token with no permissions raises that. It stays in this tab only.
        </p>
      )}
    </div>
  )
}
