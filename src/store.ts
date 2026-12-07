import { create } from 'zustand'
import type { YearData } from './data'

export type Phase = 'loading' | 'intro' | 'rhythm' | 'desk' | 'shift' | 'reveal'
export interface ShiftResult { score: number; correct: number; seen: number; bestStreak: number; lockMissed?: boolean }

/** Coffee left in the mug (0..1). Mutable on purpose: the 3D mug reads it every frame without React re-renders. */
export const mug = { level: 1 }

const SAVE_KEY = 'desk-year:results:v1'
const loadResults = (): Record<string, ShiftResult> => {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') } catch { return {} }
}

/** Points that count toward the total. A missed lock scores nothing, so the card's total matches its rows. */
export const countedScore = (r: ShiftResult) => (r.lockMissed ? 0 : r.score)

interface State {
  data: YearData | null
  error: string | null
  phase: Phase
  lightsOn: boolean
  rhythmStep: number
  activeShift: string | null
  results: Record<string, ShiftResult>
  setData: (d: YearData) => void
  setError: (e: string) => void
  setPhase: (p: Phase) => void
  turnOnLights: () => void
  setRhythmStep: (n: number) => void
  startShift: (id: string) => void
  finishShift: (id: string, r: ShiftResult) => void
  resetResults: () => void
}

export const useGame = create<State>((set) => ({
  data: null, error: null, phase: 'loading', lightsOn: false, rhythmStep: 0, activeShift: null, results: loadResults(),
  setData: (data) => set({ data, phase: 'intro' }),
  setError: (error) => set({ error }),
  setPhase: (phase) => set({ phase }),
  turnOnLights: () => set({ lightsOn: true }),
  setRhythmStep: (rhythmStep) => set({ rhythmStep }),
  startShift: (activeShift) => { mug.level = 1; set({ activeShift, phase: 'shift' }) },
  finishShift: (id, r) => set((s) => {
    const prev = s.results[id]
    const keep = prev && countedScore(prev) >= countedScore(r) && !(prev.lockMissed && !r.lockMissed) ? prev : r
    const results = { ...s.results, [id]: keep }
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(results)) } catch { /* private mode */ }
    return { results }
  }),
  resetResults: () => { try { localStorage.removeItem(SAVE_KEY) } catch { /* ignore */ } set({ results: {} }) },
}))
