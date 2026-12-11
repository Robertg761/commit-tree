// Where a repo's data comes from: a pre-baked example, this browser's cache, or GitHub live.
import { fetchRepo, RepoError, type RawRepo } from './github'
import { buildRepoYear } from './transform'
import type { YearData } from '../data'

/** Pre-baked with scripts/prebake.ts: instant, and they never touch the visitor's rate limit. */
export const EXAMPLES = ['vitejs/vite', 'torvalds/linux', 'Robertg761/HA-Desktop-Widget', 'Robertg761/Slide']
/** Also pre-baked, so links shared before the start screen changed still open instantly. */
const PREBAKED = [...EXAMPLES, 'Robertg761/Repo-City', 'Robertg761/hermit']
const CACHE_HOURS = 6
// (copies from before v2 are dropped: they can be megabytes, and they miscount who is new)
try { for (const k of Object.keys(localStorage)) if (k.startsWith('commit-tree:') && !k.startsWith('commit-tree:v2:')) localStorage.removeItem(k) } catch { /* private mode: fine */ }
// (v2: people's first weeks are kept, so "new here" is right; older copies counted everyone as new)
const key = (name: string) => `commit-tree:v2:${name.toLowerCase()}`

async function example(name: string): Promise<RawRepo | null> {
  const hit = PREBAKED.find((e) => e.toLowerCase() === name.toLowerCase())
  if (!hit) return null
  const res = await fetch(`${import.meta.env.BASE_URL}examples/${hit.replace('/', '__')}.json`)
  return res.ok ? res.json() : null
}

function cached(name: string, hours = CACHE_HOURS): RawRepo | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(name)) ?? 'null') as RawRepo | null
    // (a year grown without GitHub's people or hour stats is kept only a few minutes: the next try may get them)
    return v && Date.now() - Date.parse(v.fetchedAt) < (v.partial ? Math.min(hours, 0.05) : hours) * 3600_000 ? v : null
  } catch { return null }
}

export async function loadRepoYear(name: string, onStep: (s: string) => void, signal?: AbortSignal): Promise<YearData> {
  const token = sessionStorage.getItem('commit-tree:token') || undefined
  let raw = (await example(name)) || cached(name)
  if (!raw) {
    try {
      raw = await fetchRepo(name, { token, onStep, signal })
      try {
        const json = JSON.stringify(raw)
        localStorage.setItem(key(name), json)
        if (raw.repo.fullName.toLowerCase() !== name.toLowerCase()) localStorage.setItem(key(raw.repo.fullName), json)
      } catch { /* full: fine */ }
    } catch (e) {
      // out of GitHub calls: an example, or this browser's older copy of the repo, still plays
      const fallback = e instanceof RepoError && e.kind === 'ratelimit' ? (await example(name)) || cached(name, 24 * 30) : null
      if (!fallback) throw e
      raw = fallback
    }
  }
  return buildRepoYear(raw)
}
