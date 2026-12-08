// Date helpers shared by the story and the room.
/** Day of year (0-based) for a date string. */
export const dayOfYear = (iso: string) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(iso.slice(0, 4) + '-01-01T00:00:00Z')) / 86400000)
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

/** Every unbroken run of active days, and every gap between them, from the per-day commit counts. */
export function runsAndGaps(days: Record<string, number>, lastDay: string) {
  const runs: { len: number; start: string; end: string }[] = []
  const gaps: { len: number; start: string; end: string }[] = []
  let d = lastDay.slice(0, 4) + '-01-01', cur: { len: number; start: string; end: string } | null = null, active = false
  while (d <= lastDay) {
    const on = (days[d] || 0) > 0
    if (!cur || on !== active) { if (cur) (active ? runs : gaps).push(cur); cur = { len: 0, start: d, end: d }; active = on }
    cur.len++; cur.end = d
    d = addDays(d, 1)
  }
  if (cur) (active ? runs : gaps).push(cur)
  return { runs, gaps }
}
