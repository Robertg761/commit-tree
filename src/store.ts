import { create } from 'zustand'
import type { YearData } from './data'

export type Phase = 'loading' | 'intro' | 'rhythm' | 'desk' | 'shift' | 'reveal'
export interface ShiftResult { score: number; correct: number; seen: number; bestStreak: number; lockMissed?: boolean }

interface State {
  data: YearData | null
  error: string | null
  phase: Phase
  lightsOn: boolean
  rhythmStep: number
  activeShift: string | null
  results: Record<string, ShiftResult>
  mug: number // 0..1 coffee left, the shift timer
  setData: (d: YearData) => void
  setError: (e: string) => void
  setPhase: (p: Phase) => void
  turnOnLights: () => void
  setRhythmStep: (n: number) => void
  startShift: (id: string) => void
  finishShift: (id: string, r: ShiftResult) => void
  setMug: (v: number) => void
}

export const useGame = create<State>((set) => ({
  data: null, error: null, phase: 'loading', lightsOn: false, rhythmStep: 0, activeShift: null, results: {}, mug: 1,
  setData: (data) => set({ data, phase: 'intro' }),
  setError: (error) => set({ error }),
  setPhase: (phase) => set({ phase }),
  turnOnLights: () => set({ lightsOn: true }),
  setRhythmStep: (rhythmStep) => set({ rhythmStep }),
  startShift: (activeShift) => set({ activeShift, phase: 'shift', mug: 1 }),
  finishShift: (id, r) => set((s) => ({
    results: { ...s.results, [id]: s.results[id] && s.results[id].score >= r.score ? s.results[id] : r },
  })),
  setMug: (mug) => set({ mug }),
}))
