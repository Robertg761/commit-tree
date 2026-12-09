// Where a repo's data comes from: a pre-baked example, this browser's cache, or GitHub live.
import { fetchRepo, RepoError, type RawRepo } from './github'
import { buildRepoYear } from './transform'
import type { YearData } from '../data'

/** Pre-baked with scripts/prebake.ts: instant, and they never touch the visitor's rate limit. */
export const EXAMPLES = ['Robertg761/HA-Desktop-Widget', 'Robertg761/Repo-City', 'Robertg761/haunted-tabs', 'Robertg761/hermit']
const CACHE_HOURS = 6
const key = (name: string) => `commit-tree:${name.toLowerCase()}`

async function example(name: string): Promise<RawRepo | null> {
  const hit = EXAMPLES.find((e) => e.toLowerCase() === name.toLowerCase())
  if (!hit) return null
  const res = await fetch(`${import.meta.env.BASE_URL}examples/${hit.replace('/', '__')}.json`)
  return res.ok ? res.json() : null
}

function cached(name: string): RawRepo | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(name)) ?? 'null') as RawRepo | null
    return v && Date.now() - Date.parse(v.fetchedAt) < CACHE_HOURS * 3600_000 ? v : null
  } catch { return null }
}

export async function loadRepoYear(name: string, onStep: (s: string) => void): Promise<YearData> {
  const token = sessionStorage.getItem('commit-tree:token') || undefined
  let raw = (!token && await example(name)) || cached(name)
  if (!raw) {
    try {
      raw = await fetchRepo(name, { token, onStep })
      try { localStorage.setItem(key(name), JSON.stringify(raw)) } catch { /* full: fine */ }
    } catch (e) {
      const fallback = e instanceof RepoError && e.kind === 'ratelimit' ? await example(name) : null
      if (!fallback) throw e
      raw = fallback
    }
  }
  return buildRepoYear(raw)
}
