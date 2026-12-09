import { useState } from 'react'
import { useGame } from '../store'
import { parseRepo } from '../repo/github'
import { EXAMPLES } from '../repo/load'
import { sfx } from '../sfx'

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

  const go = (name: string) => {
    sfx.unlock(); sfx.tick()
    if (token.trim()) sessionStorage.setItem('commit-tree:token', token.trim()); else sessionStorage.removeItem('commit-tree:token')
    loadRepo(name)
  }

  return (
    <div className="panel center intro home">
      <p className="kicker">Hackyard Yard #8 · Wrapped</p>
      <h1>Commit Tree</h1>
      <p>Paste any public GitHub repo. Plant it, then scroll through its real {year} and watch it grow into a tree: every leaf a commit, every flower a release.</p>
      <form className="paste" onSubmit={(e) => { e.preventDefault(); if (parsed) go(parsed) }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="github.com/owner/repo" aria-label="GitHub repo URL or owner/name" autoFocus spellCheck={false} autoCapitalize="off" autoCorrect="off" />
        <button className="primary" disabled={!parsed}>Plant the seed 🌱</button>
      </form>
      {error && (
        <p className="err" role="alert">
          {error.message}
          {error.kind === 'ratelimit' && <> {error.resetAt ? `It resets at ${new Date(error.resetAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'It resets within the hour.'} Or add a GitHub token below, or play an example.</>}
        </p>
      )}
      <div className="examples">
        <small>Or try one</small>
        {EXAMPLES.map((e) => <button key={e} onClick={() => go(e)}>{e.split('/')[1]}</button>)}
        <button onClick={() => { sfx.unlock(); loadRobert() }}>Robert's whole {year}</button>
      </div>
      <p className="fine">
        Reads the repo's default branch from the GitHub API, right in your browser. No sign-in, nothing stored on a server.{' '}
        <button type="button" className="link" onClick={() => setShowToken((v) => !v)}>{showToken ? 'Hide token' : 'Got a token?'}</button>
      </p>
      {showToken && (
        <p className="fine">
          <input className="token" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="GitHub token (optional)" aria-label="GitHub token" />
          <br />Without one, GitHub allows about 5 repos an hour. A fine-grained token with no permissions raises that. It stays in this tab only.
        </p>
      )}
    </div>
  )
}
