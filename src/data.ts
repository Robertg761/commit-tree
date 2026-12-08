export type Kind = 'fix' | 'feature' | 'chore'
export interface Card { msg: string; raw: string; kind: Kind; why: string; date: string; ai: boolean }
export interface Shift {
  id: string; name: string; repo: string; blurb?: string; yard?: number; cursed?: boolean
  commits: number; aiCommits: number; activeDays: number; first: string | null; last: string | null
  tags: { name: string; date: string }[]; kinds: Record<Kind, number>; deck: Card[]
}
export interface YearData {
  generatedAt: string; owner: string; year: number; timezone: string; source: string
  totals: {
    commits: number; aiCommits: number; humanCommits: number; activeDays: number
    longestStreak: number; longestStreakEnd: string; peakHour: number; peakMonth: number
    biggestDay: string; biggestDayCount: number; reposTouched: number; releases: number
  }
  days: Record<string, number>; hours: number[]; months: number[]
  topRepos: { repo: string; commits: number }[]
  shifts: Shift[]
  sim: SimData
  shelf: { repo: string; commits: number }[]
}

export type ItemKind = 'fix' | 'feature' | 'chore' | 'plain'
/** A pile of real commits: `n` in total, `ai` of them signed by an agent, the rest split by `kinds`. */
export interface Bucket { n: number; ai: number; kinds: Record<ItemKind, number>; hours: number[]; msgs: Record<ItemKind, string[]> }
export interface SimMonth extends Bucket { total: number; activeDays: number; top: { repo: string; commits: number } | null; releases: number; releaseRepos: string[] }
export interface Crunch extends Bucket { id: string; name: string; yard: number; cursed: boolean; month: number; start: string; end: string }
export interface SimData {
  lastDay: string; firstAi: string | null
  bigDay: { date: string; n: number; human: number }
  months: SimMonth[]; crunches: Crunch[]; weekdays: number[]
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export async function loadYear(): Promise<YearData> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/2026.json`)
  if (!res.ok) throw new Error(`Could not load year data (${res.status})`)
  return res.json()
}

export const fmtHour = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`
export const fmtNum = (n: number) => n.toLocaleString('en-US')
export const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** One persona line from the real rhythm of the year. */
export function persona(t: YearData['totals']) {
  const h = t.peakHour
  if (h >= 21 || h < 4) return 'The Night Shift'
  if (h >= 17) return 'The After-Hours Builder'
  if (h < 11) return 'The Early Opener'
  return 'The Day Shift'
}
