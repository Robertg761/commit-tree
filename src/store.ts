import { create } from 'zustand'
import type { YearData } from './data'

export type Phase = 'loading' | 'intro' | 'play' | 'reveal'
/** How one playthrough went: only the player's choices. None of it is a stat about the real year. */
export interface RunResult { persona: string; line: string; picks: number }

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
  error: string | null
  phase: Phase
  lightsOn: boolean
  run: RunResult | null
  attempt: number
  setData: (d: YearData) => void
  setError: (e: string) => void
  setPhase: (p: Phase) => void
  turnOnLights: () => void
  startRun: () => void
  finishRun: (r: RunResult) => void
}

export const useGame = create<State>((set) => ({
  data: null, error: null, phase: 'loading', lightsOn: false, run: null, attempt: 0,
  setData: (data) => set({ data, phase: 'intro' }),
  setError: (error) => set({ error }),
  setPhase: (phase) => set({ phase }),
  turnOnLights: () => set({ lightsOn: true }),
  startRun: () => { resetLive(); set((s) => ({ phase: 'play', run: null, attempt: s.attempt + 1, lightsOn: true })) },
  finishRun: (run) => set({ run, phase: 'reveal' }),
}))
