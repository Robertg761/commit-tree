import { create } from 'zustand'
import type { YearData } from './data'
import { loadYear } from './data'
import { loadRepoYear } from './repo/load'
import { RepoError, parseRepo } from './repo/github'
import { tooQuiet } from './repo/story'

export type Phase = 'home' | 'loading' | 'intro' | 'play' | 'reveal'
export interface LoadError { message: string; kind: string; resetAt?: number; repo?: string }

/** The app's pages as the browser's history holds them: the home page, a story (?repo=owner/name or
 *  ?play=robert), and the share card on top of its story. `h` counts the steps back to a home page
 *  (-1: none below, the visit began on a shared link), so "home" can go back rather than pile up pages. */
export interface NavState { story?: 1; card?: 1; h: number; at?: number | 'end'; day?: number }
export function navState(): NavState {
  const s = history.state, q = new URLSearchParams(location.search)
  if (s && typeof s.h === 'number') return s
  // (no state yet: the page the visit began on. A story or card there has no home page below it)
  return { ...(s?.story ? { story: 1 } : {}), ...(s?.card ? { card: 1 } : {}), h: q.has('repo') || q.has('play') ? -1 : 0 }
}
function urlFor(q: string) {
  const u = new URL(location.href)
  // keep the testing switches (?fps shows a frame-rate meter, ?q=0..4 pins the quality, ?at=N opens at a highlight)
  const keep = ['fps', 'q', 'at'].filter((k) => u.searchParams.has(k)).map((k) => `${k}=${u.searchParams.get(k)}`.replace(/=$/, ''))
  u.search = [q.replace(/^\?/, ''), ...keep].filter(Boolean).join('&')
  return u
}
/** A visit that begins on a story's address (a shared link, or a reload): the app starts out planting it, so the
 *  start screen never shows its first-visit entrance for a moment before the load begins. A reload of a moment or
 *  of the card opens on that moment's sky (the year is one long day: January is morning, December night). */
const boot = (() => {
  if (typeof location === 'undefined') return null
  const q = new URLSearchParams(location.search), repo = q.get('repo') && parseRepo(q.get('repo')!)
  if (!repo && q.get('play') !== 'robert') return null
  const n = history.state as Partial<NavState> | null
  const again = !!n && (n.at !== undefined || !!n.card)
  return { phase: 'loading' as Phase, target: repo || '', again, veilT: n?.card ? 358 : again && typeof n?.day === 'number' ? n.day : 24 }
})()
/** Keep the address bar shareable. push: a new page in the history (Back returns to the one before). */
function setUrl(q: string, push = false, state?: NavState) {
  const u = urlFor(q)
  if (push) history.pushState(state ?? { story: 1, h: Math.max(0, navState().h) + 1 }, '', u)
  else history.replaceState(state ?? history.state, '', u)
}
/** The year last played, kept after going home so Forward (or Back to it) opens it again at once. */
let kept: { data: YearData; run: RunResult | null } | null = null
const sameYear = (d: YearData | null | undefined, repo: string | null) => !!d && (repo ? d.repo?.fullName.toLowerCase() === repo.toLowerCase() : !d.repo)
/** "Grow it again" from the card: step the history back to the story's page, then start it over there. */
let restartOnPop = false
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** How one playthrough went: only the player's choices. None of it is a stat about the real year. */
/** The finished tree's name, from the data. */
export interface RunResult { persona: string; line: string }

/** Things the 3D room reads every frame without React re-renders. Written by the game loop. */
export const live = {
  mug: 1,          // coffee left, 0..1
  hour: 9,         // wall-clock hour of the current round, 0..24
  day: -1,         // day of year reached so far (calendar fills up to here)
  robot: false,    // has the robot joined
  shipped: 0,      // releases shipped so far
  crunch: false,   // a ship-lock countdown is running
  screen: '',      // text on the monitor
  medal: false,    // Blockspell's 2nd place
  pose: 'desk',    // where the camera looks during the story
}
export function resetLive() { Object.assign(live, { mug: 1, hour: 9, day: -1, robot: false, shipped: 0, crunch: false, screen: '', medal: false, pose: 'desk' }) }

interface State {
  data: YearData | null
  error: LoadError | null
  step: string
  /** The repo being planted right now ('' for Robert's year). */
  target: string
  goHome: () => void
  /** The house button and "Plant another": back through the history to the home page when there is one. */
  toHome: () => void
  /** The browser moved through the history (Back or Forward): show the page its address and state name. */
  route: () => void
  /** The start screen is fading out: the year is loaded and the story comes next. */
  leaving: boolean
  /** The story is fading its words out on the way to the start screen (the start screen follows a moment later). */
  exiting: boolean
  /** The load is reopening a page left earlier (a reload, or Forward to a year no longer in memory): it opens on
   *  that moment's sky, with the start screen's words kept out of the way unless it takes a while. */
  again: boolean
  loadRepo: (name: string, replace?: boolean) => Promise<void>
  loadRobert: (replace?: boolean) => Promise<void>
  /** Walk away from a load that is taking too long: back to the start screen, its answer ignored. */
  cancelLoad: () => void
  /** Back from the share card to the finished tree. */
  backToTree: () => void
  /** Open the story at its finale (back from the share card), not at the seed. */
  resume: boolean | number | 'end'
  /** The hour of the screen the story opens from (home's morning, the card's night): it dissolves from that sky. */
  veilT: number
  phase: Phase
  lightsOn: boolean
  run: RunResult | null
  attempt: number
  setData: (d: YearData) => void
  setError: (e: LoadError | null) => void
  setPhase: (p: Phase) => void
  turnOnLights: () => void
  startRun: () => void
  finishRun: (r: RunResult) => void
}

/** The load in flight: a newer load or a cancel aborts it, and its late answer is dropped. */
let inFlight: AbortController | null = null
function begin() { inFlight?.abort(); inFlight = new AbortController(); return inFlight.signal }

/** A load from the home page pushed its page as it began: if it fails or is cancelled, take that page back off. */
function unpush() {
  if (history.state?.story && navState().h === 1 && !useGame.getState().data) history.back()
  else if (new URLSearchParams(location.search).has('repo') || new URLSearchParams(location.search).has('play')) setUrl('', false, { h: 0 })
}
/** A page opened again (a reload, or Back/Forward to a year no longer in memory) opens where it was left:
 *  the card if it was the card, else the moment it was on. A new story starts at the seed. */
function reopen(again: boolean): { phase: Phase; resume: boolean | number | 'end' } {
  const n = navState()
  if (!again) return { phase: 'play', resume: false }
  return n.card ? { phase: 'reveal', resume: false } : { phase: 'play', resume: n.at ?? false }
}
/** What a load opens on: a page left earlier opens on its own sky, anything else on the start screen's morning. */
function opening(replace: boolean) {
  const n = navState(), again = replace && (n.at !== undefined || !!n.card)
  return { again, veilT: n.card ? 358 : again && typeof n.day === 'number' ? n.day : 24 }
}
/** Leaving the story for the start screen: its words, bars and buttons fade first (at once, so the press is
 *  answered), and the start screen and its meadow come up a moment later, over the tree as it was left. */
let exitTimer = 0
function exitStory(then: () => void) {
  clearTimeout(exitTimer)
  if (useGame.getState().phase !== 'play') { then(); return }
  useGame.setState({ exiting: true })
  exitTimer = window.setTimeout(then, 170)
}
/** The start screen's words fade out (a quarter second) before the story takes the screen. */
async function leave(signal: AbortSignal) {
  if (useGame.getState().phase !== 'loading') return
  useGame.setState({ leaving: true })
  await wait(260)
  // (and the frame with the words gone is on screen before the story's heavy first frame is built)
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  if (signal.aborted) useGame.setState({ leaving: false })
}

export const useGame = create<State>((set) => ({
  data: null, error: null, phase: boot?.phase ?? 'home', lightsOn: false, run: null, attempt: 0, step: '', target: boot?.target ?? '', leaving: false, exiting: false, again: boot?.again ?? false, resume: false, veilT: boot?.veilT ?? 24,
  goHome: () => set((s) => {
    clearTimeout(exitTimer); inFlight?.abort(); inFlight = null; resetLive()
    if (s.data) kept = { data: s.data, run: s.run }
    if (new URLSearchParams(location.search).has('repo') || new URLSearchParams(location.search).has('play')) setUrl('', false, { h: 0 })
    return { phase: 'home', error: null, run: null, lightsOn: false, leaving: false, exiting: false, again: false }
  }),
  toHome: () => {
    // (a second press while the story is already going adds nothing)
    const g = useGame.getState()
    if (g.exiting || g.phase === 'home' || g.phase === 'loading') return
    // (a new page on top, as any link would: Back returns to the story or the card just left, at its moment)
    history.pushState({ h: 0 }, '', urlFor(''))
    exitStory(() => useGame.getState().goHome())
  },
  route: () => {
    const g = useGame.getState(), u = new URLSearchParams(location.search), n = navState()
    const repo = (u.get('repo') && parseRepo(u.get('repo')!)) || null, robert = u.get('play') === 'robert'
    clearTimeout(exitTimer)
    if (g.leaving && g.phase === 'home') set({ leaving: false })
    if (!repo && !robert) { if (g.phase !== 'home') exitStory(() => useGame.getState().goHome()); return }
    // (Back then Forward again before the story had gone: it stays)
    if (g.exiting) set({ exiting: false })
    const here = sameYear(g.data, repo)
    if (here && g.phase === 'reveal' && !n.card) {
      if (restartOnPop) { restartOnPop = false; g.startRun() } else g.backToTree()
      return
    }
    if (here && g.phase === 'play') {
      // (Forward to the card: the card needs only the year; the tree's name comes along when it is known)
      if (n.card) set({ phase: 'reveal', run: g.run ?? (kept && sameYear(kept.data, repo) ? kept.run : null) })
      return
    }
    if (g.phase === 'loading' && g.target.toLowerCase() === (repo ?? '').toLowerCase()) return
    // (Forward, or Back to a page left earlier: the year is still here, so it opens at once, with no new load)
    if ((g.phase === 'home' || g.phase === 'loading') && kept && sameYear(kept.data, repo)) {
      inFlight?.abort(); inFlight = null; resetLive()
      const card = !!n.card, k = kept
      // (and at the moment it was left on, not back at the seed; the start screen's words fade first, as on Plant)
      const back = () => set((s) => ({ data: k.data, run: k.run, phase: card ? 'reveal' : 'play', resume: n.at ?? false, error: null, lightsOn: true, attempt: s.attempt + 1, veilT: 24, leaving: false, exiting: false, again: false }))
      if (g.phase === 'home') { set({ leaving: true }); exitTimer = window.setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(back)), 250) } else back()
      return
    }
    if (repo) void g.loadRepo(repo, true); else void g.loadRobert(true)
  },
  loadRepo: async (name, replace = false) => {
    resetLive()
    // (a second pick while the first is still planting takes its page over, rather than stacking another)
    const push = !replace && !(useGame.getState().phase === 'loading' && history.state?.story)
    const signal = begin()
    set({ phase: 'loading', error: null, data: null, run: null, step: 'Finding the repo', ...opening(replace), target: name, leaving: false, exiting: false })
    setUrl(`?repo=${name}`, push)
    try {
      const data = await loadRepoYear(name, (step) => { if (!signal.aborted) set({ step }) }, signal)
      if (signal.aborted) return
      if (tooQuiet(data)) throw new RepoError(data.totals.commits
        ? `${data.repo!.fullName} has only ${data.totals.commits} commit${data.totals.commits === 1 ? '' : 's'} on ${data.repo!.branch} this year, too few to grow a tree.`
        : `${data.repo!.fullName} has no commits on ${data.repo!.branch} this year, so there's nothing to grow yet.`, 'empty')
      setUrl(`?repo=${data.repo!.fullName}`)
      await leave(signal)
      if (signal.aborted) return
      set((s) => ({ data, ...reopen(replace), lightsOn: true, attempt: s.attempt + 1, leaving: false, again: false }))
    } catch (e) {
      if (signal.aborted) return
      // (a fetch that never reached anyone says so in words, not as "Failed to fetch")
      const err = e instanceof RepoError ? { message: e.message, kind: e.kind, resetAt: e.resetAt } : { message: !navigator.onLine || (e instanceof TypeError && /fetch|network|load failed/i.test(e.message)) ? 'Couldn\'t reach GitHub. Check your connection and try again.' : 'Something unexpected came back from GitHub. Try again in a moment.', kind: 'network' }
      // (it failed: the address goes back to the home page, the repo stays in the box to fix)
      unpush()
      set({ phase: 'home', leaving: false, again: false, error: { ...err, repo: name } })
    }
  },
  loadRobert: async (replace = false) => {
    resetLive()
    const push = !replace && !(useGame.getState().phase === 'loading' && history.state?.story)
    const signal = begin()
    set({ phase: 'loading', error: null, data: null, run: null, step: 'Gathering a whole year', ...opening(replace), target: '', leaving: false, exiting: false })
    setUrl('?play=robert', push)
    try {
      const data = await loadYear()
      if (signal.aborted) return
      await leave(signal)
      if (signal.aborted) return
      set((s) => ({ data, ...reopen(replace), lightsOn: true, attempt: s.attempt + 1, leaving: false, again: false }))
    } catch {
      if (!signal.aborted) { unpush(); set({ phase: 'home', leaving: false, again: false, error: { message: 'Couldn\'t load Robert\'s year. Check your connection and try again.', kind: 'network', repo: '' } }) }
    }
  },
  cancelLoad: () => { inFlight?.abort(); inFlight = null; unpush(); set({ phase: 'home', error: null, step: '', leaving: false, again: false }) },
  setData: (data) => set({ data, phase: 'intro' }),
  setError: (error) => set({ error }),
  setPhase: (phase) => set({ phase }),
  turnOnLights: () => set({ lightsOn: true }),
  startRun: () => {
    // (from the card: back to the story's own page first, so the history holds one story, not a card under it)
    // (a second press while it is already on its way back adds nothing: it would step back past the story)
    if (useGame.getState().phase === 'reveal' && history.state?.card) { if (!restartOnPop) { restartOnPop = true; history.back() } return }
    if (history.state?.story && history.state.at !== undefined) { const { at: _, ...rest } = history.state; void _; history.replaceState(rest, '', location.href) }
    resetLive(); set((s) => ({ phase: 'play', run: null, attempt: s.attempt + 1, lightsOn: true, veilT: s.phase === 'reveal' ? 358 : 24 }))
  },
  // (the card is a page of its own too: Back returns to the tree)
  // (unless the story was left in the quarter second its words took to fade: Back already took it elsewhere)
  finishRun: (run) => { if (useGame.getState().phase !== 'play' || useGame.getState().exiting) return; const h = navState().h; history.pushState({ card: 1, h: h >= 0 ? h + 1 : -1 }, '', location.href); set({ run, phase: 'reveal' }) },
  backToTree: () => set((s) => ({ phase: 'play', resume: true, attempt: s.attempt + 1, veilT: 358 })),
}))
