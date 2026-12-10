// Reads one public GitHub repo's year straight from the browser: about 10 calls to the REST API,
// no server. Works without a token (60 calls an hour per visitor) and with one (5,000 an hour).
// The answer is the raw material only; transform.ts turns it into the game's data.

export interface SlimCommit { sha: string; msg: string; date: string; name: string; login: string | null; merge: boolean }
export interface RawWeek { week: number; days: number[]; total: number }
export interface RawContributor { login: string; type: string; weeks: { w: number; c: number }[] }
export interface RawRelease { tag: string; name: string; date: string; prerelease: boolean }
export interface RawRepo {
  fetchedAt: string
  year: number
  repo: { fullName: string; owner: string; name: string; description: string | null; stars: number; forks: number; createdAt: string; defaultBranch: string; language: string | null; fork: boolean; htmlUrl: string }
  activity: RawWeek[]                  // /stats/commit_activity: last 52 weeks, default branch, merges excluded
  punch: [number, number, number][]    // /stats/punch_card: [weekday, hour, commits], all time, each commit's own clock
  contributors: RawContributor[]       // /stats/contributors: top 100, weekly
  languages: Record<string, number>
  releases: RawRelease[]               // published this year
  listed: number                       // commits listed this year on the default branch, merges included
  partial?: boolean                    // GitHub was still counting the people or hour stats: the tree grew without them
  recent: SlimCommit[]                 // the newest commits of the year (up to 300)
  earliest: SlimCommit[]               // the oldest page of the year
  bigDay: SlimCommit[]                 // every listed commit on the busiest day (up to 100)
}

export type RepoErrorKind = 'notfound' | 'ratelimit' | 'empty' | 'stats' | 'network' | 'input' | 'cancel'
export class RepoError extends Error {
  kind: RepoErrorKind
  resetAt?: number
  constructor(message: string, kind: RepoErrorKind, resetAt?: number) { super(message); this.kind = kind; this.resetAt = resetAt }
}

/** "https://github.com/a/b", "github.com/a/b/tree/main", "a/b" or "a/b.git" -> "a/b". */
const NOT_OWNERS = new Set(['orgs', 'sponsors', 'settings', 'marketplace', 'topics', 'collections', 'features', 'explore', 'notifications', 'login', 'about', 'pricing', 'enterprise', 'search', 'users', 'apps', 'codespaces', 'issues', 'pulls', 'new', 'organizations', 'trending', 'readme', 'events'])
export function parseRepo(input: string): string | null {
  const s = input.trim().replace(/[.,;:!?)\]]+$/, '').replace(/\s*\/\s*/g, '/').replace(/^git@github\.com:/i, '').replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '').replace(/\.git$/i, '')
  const m = s.match(/^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$/)
  return m && !NOT_OWNERS.has(m[1].toLowerCase()) ? `${m[1]}/${m[2]}` : null
}

type Fetch = typeof fetch
interface Opts { token?: string; year?: number; fetchImpl?: Fetch; onStep?: (step: string) => void; now?: Date; signal?: AbortSignal }

const cancelled = () => new RepoError('Stopped.', 'cancel')
/** Stats GitHub has already finished counting, kept for a while: "Try again" after a long count asks only for what's missing. */
const counted = new Map<string, { at: number; body: unknown }>()
/** A pause that ends early (with a 'cancel' error) when the visitor walks away from the load. */
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((ok, no) => {
  if (signal?.aborted) return no(cancelled())
  const id = setTimeout(() => { signal?.removeEventListener('abort', stop); ok() }, ms)
  const stop = () => { clearTimeout(id); no(cancelled()) }
  signal?.addEventListener('abort', stop, { once: true })
})

export async function fetchRepo(fullName: string, opts: Opts = {}): Promise<RawRepo> {
  const f = opts.fetchImpl ?? fetch.bind(globalThis)
  const now = opts.now ?? new Date()
  const year = opts.year ?? now.getUTCFullYear()
  const step = opts.onStep ?? (() => {})
  // one switch for every call of this load: the visitor's cancel, or the first error (no calls go on spending the limit after it)
  const inner = new AbortController()
  if (opts.signal?.aborted) inner.abort()
  opts.signal?.addEventListener('abort', () => inner.abort(), { once: true })
  const signal = inner.signal
  const base = `https://api.github.com/repos/${fullName}`
  // only simple headers without a token, so the browser sends no CORS preflight
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' }
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`

  async function call(path: string): Promise<{ status: number; body: any; link: string | null }> {
    if (signal?.aborted) throw cancelled()
    let res: Response
    try { res = await f(base + path, { headers, signal }) } catch { throw signal?.aborted ? cancelled() : new RepoError('Couldn\'t reach GitHub. Check your connection and try again.', 'network') }
    const remaining = res.headers.get('x-ratelimit-remaining')
    if (res.status === 403 || res.status === 429) {
      // the hourly limit says so in its headers; the "secondary" limit (too many calls at once) only in its message
      const msg = await res.clone().json().then((b) => String(b?.message ?? ''), () => '')
      if (remaining === '0' || res.headers.has('retry-after') || /rate limit/i.test(msg) || res.status === 429) {
        const wait = Number(res.headers.get('retry-after'))
        // (the short "too many at once" limit clears in about a minute; the hourly one at its reset time)
        if (remaining !== '0') throw new RepoError('GitHub asked for a short pause: too many calls at once.', 'ratelimit', Date.now() + (wait || 60) * 1000)
        const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000 || (wait ? Date.now() + wait * 1000 : 0) || undefined
        throw new RepoError('GitHub\'s free limit (a few repos an hour) is used up for now.', 'ratelimit', reset)
      }
      if (/blocked|disabled|access/i.test(msg)) throw new RepoError(`GitHub won't share ${fullName} right now (${msg.replace(/\.$/, '')}).`, 'notfound')
    }
    if (res.status === 451) throw new RepoError(`${fullName} isn't available on GitHub any more (it was taken down).`, 'notfound')
    if (res.status === 404) throw new RepoError(`Couldn't find ${fullName}. It may be private, renamed, or spelled differently.`, 'notfound')
    if (res.status === 409) throw new RepoError(`${fullName} is empty: there are no commits to grow from yet.`, 'empty')
    if (res.status === 401) throw new RepoError('GitHub didn\'t accept that token. Clear it or paste a new one.', 'input')
    if (res.status === 202) return { status: 202, body: null, link: null }
    if (res.status === 204) return { status: 204, body: null, link: null }   // (stats of an empty repo)
    if (res.status >= 500) throw new RepoError('GitHub is having a moment. Try again in a minute.', 'network')
    if (!res.ok) throw new RepoError(`GitHub answered ${res.status} for ${path || 'the repo'}.`, 'network')
    return { status: res.status, body: await res.json(), link: res.headers.get('link') }
  }

  /** The stats endpoints answer 202 while GitHub counts; ask again until it's ready. The hour-of-day and
   *  people stats are extras: after about ten seconds the tree grows without them rather than keep anyone waiting. */
  let counting = false, partial = false
  async function stats<T>(path: string, optional = false): Promise<T> {
    const memo = counted.get(fullName.toLowerCase() + path)
    if (memo && Date.now() - memo.at < 15 * 60_000) return memo.body as T
    const tries = optional ? 4 : 11
    for (let i = 0; i < tries; i++) {
      const r = await call(path)
      if (r.status !== 202) { counted.set(fullName.toLowerCase() + path, { at: Date.now(), body: r.body ?? [] }); return (r.body ?? []) as T }
      // (the first visit to a repo makes GitHub count it from scratch: say so, so the wait makes sense)
      if (!counting) { counting = true; step('First visit here: GitHub is counting its commits (up to a minute)') }
      if (i < tries - 1) await sleep(Math.min(6000, 1500 * 1.6 ** i), signal)
    }
    if (optional) { partial = true; return [] as T }
    throw new RepoError('GitHub is still counting this repo\'s commits. Give it a minute and plant it again.', 'stats')
  }

  try { return await gather() } catch (e) { inner.abort(); throw e }

  async function gather(): Promise<RawRepo> {
  step('Finding the repo')
  const r = (await call('')).body
  const repo = {
    fullName: r.full_name, owner: r.owner.login, name: r.name, description: r.description, stars: r.stargazers_count,
    forks: r.forks_count, createdAt: r.created_at, defaultBranch: r.default_branch, language: r.language, fork: r.fork, htmlUrl: r.html_url,
  }

  const since = `${year}-01-01T00:00:00Z`, until = `${year + 1}-01-01T00:00:00Z`
  const yearStart = Date.parse(since) / 1000, yearEnd = Date.parse(until) / 1000
  const list = (q: string) => `/commits?per_page=100&since=${since}&until=${until}${q}`
  step('Reading a year of commits')
  const [activity, punch, contributors, languages, releases, first] = await Promise.all([
    stats<RawWeek[]>('/stats/commit_activity'),
    stats<[number, number, number][]>('/stats/punch_card', true),
    stats<any[]>('/stats/contributors', true),
    call('/languages').then((x) => x.body ?? {}),
    call('/releases?per_page=100').then((x) => x.body ?? []),
    call(list('')),
  ])
  step('Gathering commit messages')
  const pages = Number(first.link?.match(/[?&]page=(\d+)>; rel="last"/)?.[1] ?? 1)
  const more = await Promise.all([2, 3].filter((p) => p <= pages).map((p) => call(list(`&page=${p}`)).then((x) => x.body)))
  const recent = [first.body, ...more].flat()
  const last = pages > 3 ? (await call(list(`&page=${pages}`))).body : recent.slice(-100)
  const listed = pages > 3 ? (pages - 1) * 100 + last.length : recent.length

  // the busiest day, for real quotes (activity days are each commit's local date; widen by a day either side)
  let bigDay: SlimCommit[] = []
  let best = { n: 0, t: 0 }
  for (const w of activity) w.days.forEach((n, d) => { const t = w.week + d * 86400; if (n > best.n && new Date(t * 1000).getUTCFullYear() === year) best = { n, t } })
  if (best.n) {
    step('Finding the golden day')
    const day = new Date(best.t * 1000).toISOString().slice(0, 10)
    const from = `${day}T00:00:00Z`, to = `${day}T23:59:59Z`
    const inSample = recent.filter((c: any) => sameLocalDay(c.commit.author.date, day))
    bigDay = (inSample.length >= Math.min(best.n, 100) ? inSample : (await call(`/commits?per_page=100&since=${from}&until=${to}`)).body).map(slim)
    bigDay = bigDay.filter((c) => sameLocalDay(c.date, day))
  }

  return {
    fetchedAt: now.toISOString(), year, repo,
    activity: activity ?? [], punch: punch ?? [],
    contributors: (contributors ?? []).filter((c) => c.author).map((c) => ({ login: c.author.login, type: c.author.type, weeks: slimWeeks(c.weeks, yearStart, yearEnd) })),
    languages,
    releases: (releases as any[]).filter((x) => !x.draft && (x.published_at ?? x.created_at)?.startsWith(String(year)))
      .map((x) => ({ tag: x.tag_name, name: x.name || x.tag_name, date: x.published_at ?? x.created_at, prerelease: x.prerelease })),
    listed, recent: recent.map(slim), earliest: last.map(slim), bigDay, ...(partial ? { partial: true } : {}),
  }
  }
}

/** A person's weeks, cut to this year so a big repo's history fits the cache, plus their very first week
 *  if it came before: that is what says whether they are new here this year. */
function slimWeeks(weeks: { w: number; c: number }[], from: number, to: number) {
  const first = weeks.find((w) => w.c > 0)
  const year = weeks.filter((w) => w.w >= from - 7 * 86400 && w.w < to).map((w) => ({ w: w.w, c: w.c }))
  return first && first.w < from - 7 * 86400 ? [{ w: first.w, c: first.c }, ...year] : year
}

function slim(c: any): SlimCommit {
  return {
    sha: c.sha.slice(0, 7), msg: String(c.commit.message).slice(0, 600), date: c.commit.author?.date ?? c.commit.committer?.date,
    name: c.commit.author?.name ?? '', login: c.author?.login ?? null, merge: (c.parents?.length ?? 1) > 1,
  }
}

/** Quotes for the busiest day: matched on the UTC date. The stats count by each committer's own
 *  date, which the list API drops, so a commit made near midnight can land on the next day here. */
function sameLocalDay(iso: string, day: string) { return iso.slice(0, 10) === day }
