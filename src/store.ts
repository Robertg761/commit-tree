import { create } from 'zustand'
import type { YearData } from './data'
import { loadYear } from './data'
import { loadRepoYear } from './repo/load'
import { RepoError } from './repo/github'
import { tooQuiet } from './repo/story'

export type Phase = 'home' | 'loading' | 'intro' | 'play' | 'reveal'
export interface LoadError { message: string; kind: string; resetAt?: number; repo?: string }

/** Keep the address bar shareable: ?repo=owner/name plays that repo, ?play=robert plays Robert's year. */
function setUrl(q: string, push = false) {
  const u = new URL(location.href)
  // keep the testing switches (?fps shows a frame-rate meter, ?q=0..4 pins the quality, ?at=N opens at a highlight)
  const keep = ['fps', 'q', 'at'].filter((k) => u.searchParams.has(k)).map((k) => `${k}=${u.searchParams.get(k)}`.replace(/=$/, ''))
  u.search = [q.replace(/^\?/, ''), ...keep].filter(Boolean).join('&')
  // (a story started from the home page is a page of its own: Back comes home)
  if (push) history.pushState({ story: 1 }, '', u)
  else history.replaceState(history.state, '', u)
}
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
  loadRepo: (name: string, replace?: boolean) => Promise<void>
  loadRobert: (replace?: boolean) => Promise<void>
  /** Walk away from a load that is taking too long: back to the start screen, its answer ignored. */
  cancelLoad: () => void
  /** Back from the share card to the finished tree. */
  backToTree: () => void
  /** Open the story at its finale (back from the share card), not at the seed. */
  resume: boolean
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

export const useGame = create<State>((set) => ({
  data: null, error: null, phase: 'home', lightsOn: false, run: null, attempt: 0, step: '', target: '', resume: false, veilT: 24,
  goHome: () => { inFlight?.abort(); inFlight = null; resetLive(); setUrl(''); set({ phase: 'home', data: null, error: null, run: null, lightsOn: false }) },
  loadRepo: async (name, replace = false) => {
    resetLive()
    const signal = begin()
    set({ phase: 'loading', error: null, data: null, run: null, step: 'Finding the repo', veilT: 24, target: name })
    try {
      const data = await loadRepoYear(name, (step) => { if (!signal.aborted) set({ step }) }, signal)
      if (signal.aborted) return
      if (tooQuiet(data)) throw new RepoError(data.totals.commits
        ? `${data.repo!.fullName} has only ${data.totals.commits} commit${data.totals.commits === 1 ? '' : 's'} on ${data.repo!.branch} this year, too few to grow a tree.`
        : `${data.repo!.fullName} has no commits on ${data.repo!.branch} this year, so there's nothing to grow yet.`, 'empty')
      setUrl(`?repo=${data.repo!.fullName}`, !replace)
      set((s) => ({ data, phase: 'play', lightsOn: true, attempt: s.attempt + 1 }))
    } catch (e) {
      if (signal.aborted) return
      const err = e instanceof RepoError ? { message: e.message, kind: e.kind, resetAt: e.resetAt } : { message: String((e as Error)?.message ?? e), kind: 'network' }
      // (a shared link that failed: the address goes back to the home page, the repo stays in the box to fix)
      if (replace) setUrl('')
      set({ phase: 'home', error: { ...err, repo: name } })
    }
  },
  loadRobert: async (replace = false) => {
    resetLive()
    const signal = begin()
    set({ phase: 'loading', error: null, data: null, run: null, step: 'Gathering a whole year', veilT: 24, target: '' })
    try {
      const data = await loadYear()
      if (signal.aborted) return
      setUrl('?play=robert', !replace); set((s) => ({ data, phase: 'play', lightsOn: true, attempt: s.attempt + 1 }))
    } catch {
      if (!signal.aborted) set({ phase: 'home', error: { message: 'Couldn\'t load Robert\'s year. Check your connection and try again.', kind: 'network', repo: '' } })
    }
  },
  cancelLoad: () => { inFlight?.abort(); inFlight = null; set({ phase: 'home', error: null, step: '' }) },
  setData: (data) => set({ data, phase: 'intro' }),
  setError: (error) => set({ error }),
  setPhase: (phase) => set({ phase }),
  turnOnLights: () => set({ lightsOn: true }),
  startRun: () => { resetLive(); set((s) => ({ phase: 'play', run: null, attempt: s.attempt + 1, lightsOn: true, veilT: s.phase === 'reveal' ? 358 : 24 })) },
  // (the card is a page of its own too: Back returns to the tree)
  finishRun: (run) => { history.pushState({ card: 1 }, '', location.href); set({ run, phase: 'reveal' }) },
  backToTree: () => set((s) => ({ phase: 'play', resume: true, attempt: s.attempt + 1, veilT: 358 })),
}))
