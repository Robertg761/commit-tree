import { useState } from 'react'
import { useGame } from '../store'
import { parseRepo } from '../repo/github'
import { EXAMPLES } from '../repo/load'
import { sfx } from '../sfx'
import { SoundToggle } from './SoundToggle'
import { iconURL } from '../icons'

const year = new Date().getFullYear()

/** The start screen: paste a repo, or pick one that's ready to go. */
export function Home() {
  const error = useGame((s) => s.error)
  const loadRepo = useGame((s) => s.loadRepo)
  const loadRobert = useGame((s) => s.loadRobert)
  const [text, setText] = useState(error?.repo ?? '')
  const [token, setToken] = useState(() => sessionStorage.getItem('commit-tree:token') ?? '')
  const [showToken, setShowToken] = useState(error?.kind === 'ratelimit')
  const parsed = parseRepo(text)
  const [hint, setHint] = useState(false)

  const go = (name: string) => {
    sfx.unlock(); sfx.tick(660)
    if (token.trim()) sessionStorage.setItem('commit-tree:token', token.trim()); else sessionStorage.removeItem('commit-tree:token')
    loadRepo(name)
  }

  return (
    <div className="home">
      <div className="topbar"><SoundToggle /></div>
      <p className="kicker">Hackyard Yard #8 · Wrapped</p>
      <h1 aria-label="Commit Tree">{'Commit Tree'.split(' ').map((w, wi) => <span className="word" key={wi}>{[...w].map((ch, ci) => <span key={ci} style={{ animationDelay: `${0.15 + ('Commit Tree'.split(' ').slice(0, wi).join('').length + ci) * 0.07}s` }}>{ch}</span>)}</span>)}</h1>
      <p className="tagline">Plant any GitHub repo and scroll through its&nbsp;{year}. <br />Watch a year of real commits grow into a tree.</p>
      <form className="paste glass" onSubmit={(e) => { e.preventDefault(); if (parsed) go(parsed); else setHint(true) }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="github.com/owner/repo" aria-label="GitHub repo URL or owner/name" autoFocus spellCheck={false} autoCapitalize="off" autoCorrect="off" />
        <button className={`primary ${parsed ? '' : 'idle'}`}>Plant the seed</button>
      </form>
      {hint && !parsed && <p className="fine hint" role="status">Paste a GitHub repo, like <b>github.com/Robertg761/hermit</b> or <b>Robertg761/hermit</b></p>}
      {error && (
        <p className="err" role="alert">
          <b>That one didn't take root.</b> {error.message}
          {error.kind === 'ratelimit' && <> {error.resetAt ? `It resets at ${new Date(error.resetAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'It resets within the hour.'} Or add a GitHub token below, or try an example.</>}
        </p>
      )}
      <div className="examples">
        <small>or grow one of these</small>
        {EXAMPLES.map((e) => <button className="pill dark" key={e} onClick={() => go(e)}>{e.split('/')[1]}</button>)}
        <button className="pill dark star" onClick={() => { sfx.unlock(); sfx.tick(660); loadRobert() }}>✦ Robert’s whole {year}</button>
      </div>
      <p className="fine legend">
        <span><img alt="" src={iconURL('leaf', null)} />leaves are commits</span>
        <span><img alt="" src={iconURL('blossom', null)} />blossoms are releases</span>
        <span><img alt="" src={iconURL('bird:', null)} />birds are people</span>
        <span><img alt="" src={iconURL('fruit', null)} />the golden fruit is the busiest day</span>
      </p>
      <p className="fine">
        Reads the default branch from the GitHub API, right in your browser. No sign-in.{' '}
        <button type="button" className="link" onClick={() => setShowToken((v) => !v)}>{showToken ? 'Hide token' : 'Got a token?'}</button>
      </p>
      {showToken && (
        <p className="fine tokenbox glass">
          <input className="token" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="GitHub token (optional)" aria-label="GitHub token" />
          Without one, GitHub allows about 5 repos an hour. A fine-grained token with no permissions raises that. It stays in this tab only.
        </p>
      )}
    </div>
  )
}
