import { create } from 'zustand'
import type { YearData } from './data'
import type { Meter, Meters } from './survive'
import { loadYear } from './data'
import { loadRepoYear } from './repo/load'
import { RepoError } from './repo/github'
import { tooQuiet } from './repo/story'

export type Phase = 'home' | 'loading' | 'intro' | 'play' | 'reveal'
export interface LoadError { message: string; kind: string; resetAt?: number; repo?: string }

/** Keep the address bar shareable: ?repo=owner/name plays that repo, ?play=robert plays Robert's year. */
function setUrl(q: string) {
  const u = new URL(location.href)
  u.search = q
  history.replaceState(null, '', u)
}
/** How one playthrough went: only the player's choices. None of it is a stat about the real year. */
export interface RunResult { persona: string; line: string; picks: number; survived: boolean; outMeter?: Meter; outDate?: string; meters: Meters }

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
  goHome: () => void
  loadRepo: (name: string) => Promise<void>
  loadRobert: () => Promise<void>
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

export const useGame = create<State>((set) => ({
  data: null, error: null, phase: 'home', lightsOn: false, run: null, attempt: 0, step: '',
  goHome: () => { resetLive(); setUrl(''); set({ phase: 'home', data: null, error: null, run: null, lightsOn: false }) },
  loadRepo: async (name) => {
    resetLive()
    set({ phase: 'loading', error: null, data: null, run: null, step: 'Knocking on the door' })
    try {
      const data = await loadRepoYear(name, (step) => set({ step }))
      if (tooQuiet(data)) throw new RepoError(`${data.repo!.fullName} only has ${data.totals.commits} commit${data.totals.commits === 1 ? '' : 's'} on ${data.repo!.branch} this year. That's too quiet for a story. Try a busier repo.`, 'empty')
      setUrl(`?repo=${data.repo!.fullName}`)
      set({ data, phase: 'intro', lightsOn: true })
    } catch (e) {
      const err = e instanceof RepoError ? { message: e.message, kind: e.kind, resetAt: e.resetAt } : { message: String((e as Error)?.message ?? e), kind: 'network' }
      set({ phase: 'home', error: { ...err, repo: name } })
    }
  },
  loadRobert: async () => {
    resetLive()
    set({ phase: 'loading', error: null, data: null, run: null, step: 'Unlocking the office' })
    try { const data = await loadYear(); setUrl('?play=robert'); set({ data, phase: 'intro', lightsOn: true }) }
    catch (e) { set({ phase: 'home', error: { message: String((e as Error).message), kind: 'network' } }) }
  },
  setData: (data) => set({ data, phase: 'intro' }),
  setError: (error) => set({ error }),
  setPhase: (phase) => set({ phase }),
  turnOnLights: () => set({ lightsOn: true }),
  startRun: () => { resetLive(); set((s) => ({ phase: 'play', run: null, attempt: s.attempt + 1, lightsOn: true })) },
  finishRun: (run) => set({ run, phase: 'reveal' }),
}))
