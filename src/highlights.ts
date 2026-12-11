// The year's highlights: one fact at a time, set in big type on the scene beside the thing on the
// tree it is about (a blossom for a release, the owl for the busiest hour, the golden fruit for the
// busiest day). Each is shown when its thing arrives on the tree. Every number is read from the
// data, and every highlight has a guard, so a repo with no releases never gets a release.
// Mid-year highlights give shares, records and dates; the year's totals wait for the finale.
import type { YearData } from './data'
import { MONTHS, fmtDate, fmtHour, fmtNum } from './data'
import { addDays, dayOfYear } from './sim'
import type { TreeModel } from './tree/model'
import type { Critter } from './tree/critters'

/** The painted icon beside a kicker (icons.ts). `bird:<name>` is that bird, in its own colours. */
export type Icon = 'leaf' | 'blossom' | 'fruit' | 'sun' | 'clock' | 'snow' | 'squirrel' | 'owl' | 'hive' | 'nest' | 'web' | 'icicle' | 'mushroom' | 'ladybug' | 'butterfly' | `bird:${string}`
/** What on the tree a highlight is about: the halo goes round it and the camera keeps it in view. */
export type Anchor = { kind: 'fruit' } | { kind: 'flowers'; idx: number[] } | { kind: 'bird'; idx: number } | { kind: 'critter'; c: Critter }

export interface Highlight {
  id: string
  /** The day (tree time) it is shown: when its thing is on the tree. */
  t: number
  icon: Icon
  kicker: string
  /** The big number (counted up as it appears) or word. */
  hero?: { n?: number; text?: string; small?: string; size?: 'mid' | 'gold'; dec?: number }
  unit?: string
  /** A real commit message, as the headline. */
  say?: string
  /** One sentence; **bold** marks the figures. */
  line?: string
  /** The line is dropped on phones (the chart or list says it). */
  opt?: boolean
  list?: { name: string; share: number }[]
  chart?: { values: number[]; labels: [number, string][]; top: number; topLabel: string; months?: boolean }
  anchor?: Anchor
  /** The year's peak: gold, and a burst of light. */
  peak?: boolean
  cls?: string
  /** How much it matters, when there are too many. */
  weight: number
  /** Not tied to a day: it goes where the year has room, once `after` has passed. */
  free?: boolean
  after?: number
}

/** Days after a bird arrives that it has landed; after the fruit appears that it is full grown. */
const LANDED = 3.4, RIPE = 1.9

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const say = (n: number) => (n <= 12 ? WORDS[n] : fmtNum(n))
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
/** Keep "10 PM" and a project's name on one line. */
const nb = (s: string) => s.replace(/ (AM|PM)\b/g, '\u00a0$1')
const keep = (s: string) => s.replace(/ /g, '\u00a0')
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '')
const pct = (a: number, b: number) => Math.round((a / Math.max(1, b)) * 100)
/** "Six and a half weeks" */
function weeks(days: number) {
  const w = days / 7, whole = Math.floor(w), f = w - whole
  if (f >= 0.25 && f < 0.75) return `${cap(say(whole))} and a half weeks`
  const n = f >= 0.75 ? whole + 1 : whole
  return `${cap(say(n))} ${n === 1 ? 'week' : 'weeks'}`
}

/** Every highlight the year has, in the order they are shown. */
export function buildHighlights(data: YearData, m: TreeModel): Highlight[] {
  const T = data.totals, r = data.repo, y = data.year, last = data.sim.lastDay
  const firstDay = Object.keys(data.days).filter((d) => data.days[d] > 0).sort()[0] ?? `${y}-01-01`
  const span = Math.max(1, m.end - m.start)
  const inYear = (t: number) => Math.max(m.start + 0.6, Math.min(m.end - 1.2, t))
  const critter = (k: Critter['kind']) => m.critters.find((c) => c.kind === k)
  const out: Highlight[] = []
  /** Who: the subject of a sentence. */
  const who = r ? r.name : `@${data.owner}`
  const its = r ? 'its' : 'the year\u2019s'

  // ---- releases: a same-day spree, or the first one
  const rel = r ? r.releases.map((x) => ({ name: x.tag, date: x.date, of: '' }))
    : data.shifts.flatMap((s) => s.tags.map((x) => ({ name: x.name, date: x.date, of: s.name })))
  if (rel.length) {
    rel.sort((a, b) => a.date.localeCompare(b.date))
    const byDay = new Map<string, typeof rel>()
    for (const x of rel) byDay.set(x.date, [...(byDay.get(x.date) ?? []), x])
    // the first day of releases if it had several, or else the day with the most
    const firstDay = byDay.get(rel[0].date)!
    const spree = firstDay.length > 1 ? firstDay : [...byDay.values()].reduce((a, b) => (b.length > a.length ? b : a))
    const day = spree.length > 1 ? spree[0].date : rel[0].date
    const first = day === rel[0].date
    const fl = m.flowers.map((f, i) => ({ f, i })).filter(({ f }) => f.date === day)
    const t = fl.length ? Math.max(...fl.map(({ f }) => f.t)) + 0.3 : dayOfYear(day) + 0.6
    const names = spree.map((x) => x.name), allRel = r ? rel.length : Math.max(rel.length, T.releases)
    const of = spree[0].of ? ` of ${spree[0].of}` : ''
    // (the year's count leads when it is the bigger news; the day's few are the detail)
    const many = allRel >= spree.length + 3
    const named = `${names.length > 3 ? `**${names[0]}** and ${say(names.length - 1)} more` : list(names.map((x, i) => (i ? x : `**${x}**`)))}${of}`
    out.push(spree.length > 1 && many ? {
      id: 'release', t, icon: 'blossom', kicker: `${first ? 'First blossoms' : 'Blossoms'} · ${fmtDate(day)}`,
      hero: { n: allRel }, unit: `releases in ${y}`,
      line: `${first ? `The first ${say(spree.length)} open on **${fmtDate(day)}**` : `**${cap(say(spree.length))}** on ${fmtDate(day)} alone, the most in one day`}: ${named}. Every release opens a blossom.`,
      anchor: fl.length ? { kind: 'flowers', idx: fl.map(({ i }) => i) } : undefined, weight: 8,
    } : spree.length > 1 ? {
      id: 'release', t, icon: 'blossom', kicker: `${first ? 'First blossoms' : 'Blossoms'} · ${fmtDate(day)}`,
      hero: { n: spree.length }, unit: 'releases in one day',
      line: `${names.length > 3 ? `**${names[0]}** and ${say(names.length - 1)} more` : `**${names[0]}**, ${list(names.slice(1))}`}${of}, all tagged on ${fmtDate(day)}${allRel > spree.length ? `, ${first ? 'the first' : 'the most in one day'} of **${fmtNum(allRel)}** this year` : ''}. Every release opens a blossom.`,
      anchor: fl.length ? { kind: 'flowers', idx: fl.map(({ i }) => i) } : undefined, weight: 8,
    } : {
      id: 'release', t, icon: 'blossom', kicker: `First blossom · ${fmtDate(day)}`,
      hero: { text: rel[0].name, size: 'mid' }, unit: `the first release of ${y}`,
      line: rel.length > 1 ? `${cap(say(rel.length))} releases this year${of}. Every release opens a blossom.` : 'The only release this year. It opens a blossom.',
      anchor: fl.length ? { kind: 'flowers', idx: fl.map(({ i }) => i) } : undefined, weight: 7,
    })
  }

  // ---- the projects (Robert's year) or the people (a repo): who the birds are
  if (!r && data.topRepos.length >= 3) {
    const nameOf = (repo: string) => data.shifts.find((s) => s.repo === repo)?.name ?? repo
    const top = data.topRepos.slice(0, 3).map((x) => ({ name: nameOf(x.repo), share: x.commits / Math.max(1, T.commits) }))
    // shown as a bird lands, so the ring is round one the camera is looking at: one of the top three
    // if one of them arrives once the year is going, else the first that does
    const names = new Set(top.map((x) => x.name))
    // (not a bird with its own highlight, nor one landing beside the golden fruit)
    const own = new Set([[...data.sim.crunches].sort((p, q) => q.n - p.n)[0]?.name, data.shifts.find((x) => /\b(1st|2nd|3rd) place\b/.test(x.note ?? x.blurb ?? ''))?.name])
    const going = m.birds.map((x, i) => ({ x, i })).filter(({ x }) => x.t > m.start + 20 && !own.has(x.name) && !(m.fruit && Math.abs(x.t - m.fruit.t) < 6)).sort((p, q) => p.x.t - q.x.t)
    const bi = (going.find(({ x }) => names.has(x.name)) ?? going[0])?.i ?? m.birds.findIndex((x) => x.name === top[0].name)
    const b = m.birds[bi]
    out.push({
      id: 'top', t: b ? b.t + LANDED : 0, free: !b, after: m.start + 2, icon: b ? `bird:${b.name}` : 'leaf', kicker: 'The birds · projects',
      unit: 'Top projects by commits', list: top,
      line: b ? `Each bird is a project landing on the tree, like **${keep(b.name)}**, here since ${MONTHS[+b.date.slice(5, 7) - 1]}.` : undefined, opt: true,
      anchor: b ? { kind: 'bird', idx: bi } : undefined, weight: 6,
    })
  } else if (r && r.people >= 2) {
    const lead = r.top[0]
    const nb = m.birds.map((b, i) => ({ b, i })).filter(({ b }) => b.name !== lead?.login && b.t > m.start + 2)
    const pick = nb[0]
    out.push({
      id: 'people', t: pick ? pick.b.t + LANDED : 0, free: !pick, after: m.start + 2, icon: pick ? `bird:${pick.b.name}` : 'leaf', kicker: 'The birds · people',
      hero: { n: r.people }, unit: `people committed in ${y}`,
      line: `${lead ? `**${lead.login}** leads the way${r.newcomers ? `, and ${say(r.newcomers)} ${r.newcomers === 1 ? 'is' : 'are'} new here` : ''}. ` : ''}${pick ? `This bird is **${pick.b.name}**, here since ${fmtDate(pick.b.date)}.` : 'Each one lands on the tree as a bird.'}`,
      anchor: pick ? { kind: 'bird', idx: pick.i } : undefined, weight: 5,
    })
  }

  // ---- the longest quiet stretch (not the quiet at the end of the year: that is just "lately")
  const gap = m.gaps.filter((g) => g.t1 < m.end - 1).reduce<TreeModel['gaps'][number] | null>((a, g) => (!a || g.len > a.len ? g : a), null)
  if (gap && gap.len >= 7) {
    const kept = m.critters.find((c) => (c.kind === 'icicle' || c.kind === 'web' || c.kind === 'mushroom') && c.t >= gap.t0 - 0.5 && c.t <= gap.t1 + 2)
    const kind = (kept?.kind ?? 'mushroom') as 'icicle' | 'web' | 'mushroom'
    const from = addDays(`${y}-01-01`, gap.t0), to = addDays(`${y}-01-01`, gap.t1 - 1)
    const season = gap.t0 < 59 || gap.t0 >= 334 ? 'snow' : gap.t0 < 151 ? 'rain' : gap.t0 < 243 ? 'dry' : 'fog'
    const after = season === 'snow' ? 'It snows, and icicles hang from the branch that was growing.'
      : season === 'rain' ? 'It rains, and mushrooms come up after.'
      : season === 'dry' ? 'The air goes still, long enough for a spider to spin a web.'
      : 'Fog rolls in, and mushrooms come up after.'
    // a short one is a good sign: the longest the year ever went without growing
    const short = gap.len <= 14
    out.push({
      id: 'quiet', t: kept ? Math.max(kept.t + 0.6, gap.t0 + 2) : (gap.t0 + gap.t1) / 2, icon: season === 'snow' ? 'snow' : kind,
      kicker: `${kind === 'icicle' ? 'Icicles' : kind === 'web' ? 'The web' : 'Mushrooms'} · ${short ? 'longest break' : 'longest rest'}`,
      hero: { n: gap.len }, unit: short ? 'days off: the longest break all year' : 'days of rest, the longest all year',
      line: `${short ? `**${fmtDate(from)}** to **${fmtDate(to)}**.` : `From **${fmtDate(from)}** to **${fmtDate(to)}**, the tree rests.`} ${after}`,
      anchor: kept ? { kind: 'critter', c: kept } : undefined, weight: 7,
    })
  }

  // ---- the busiest hour: a night owl moves in when it's after dark
  const hrs = data.hours, all = hrs.reduce((a, b) => a + b, 0)
  if (all >= 20) {
    const h = T.peakHour, quiet = hrs.indexOf(Math.min(...hrs)), owl = critter('owl')
    const n = Math.max(2, Math.round(all / Math.max(1, hrs[h])))
    const labels: [number, string][] = [[0, '12 AM'], [6, '6 AM'], [12, 'Noon'], [18, '6 PM']].filter(([i]) => Math.abs((i as number) - h) > 2) as [number, string][]
    const when = `**${fmtHour(h).split(' ')[0]} and ${fmtHour((h + 1) % 24)}**`
    out.push({
      id: 'hour', t: owl ? owl.t + 0.6 : 0, free: !owl, after: m.start + span * 0.3, icon: owl ? 'owl' : 'clock', kicker: owl ? 'The owl · busiest hour' : 'Busiest hour',
      hero: { text: fmtHour(h).split(' ')[0], small: fmtHour(h).split(' ')[1] }, unit: 'is the busiest hour',
      line: nb(r ? `${r.createdAt.startsWith(String(y)) ? 'One' : 'Over its whole life, one'} commit in ${say(n)} lands between ${when}.`
        : `One commit in ${say(n)} lands between ${when}.${hrs[quiet] > 0 && hrs[quiet] < hrs[h] / 4 ? ` ${fmtHour(quiet)}, the quietest hour, gets **${fmtNum(hrs[quiet])}** all year.` : ''}`),
      opt: !r, chart: { values: hrs, labels, top: h, topLabel: fmtHour(h).replace(':00', '') },
      anchor: owl ? { kind: 'critter', c: owl } : undefined, weight: 6,
    })
  }

  // ---- made with AI agents: the hive
  const hive = critter('hive')
  const aiN = r ? r.ai : T.aiCommits, aiOf = r ? r.sampleSize : T.commits
  const readAll = !r || r.sampleSize >= T.commits
  if (aiN > 0 && hive) {
    const first = data.sim.firstAi ?? r?.msgs.filter((c) => c.ai).map((c) => c.date.slice(0, 10)).sort()[0]
    // (at the hive, even for a big repo that is only sampled: the camera is then where the hive is)
    out.push({
      id: 'ai', t: hive.t + 0.6, free: false, after: hive.t + 1, icon: 'hive', kicker: 'The hive · made with AI',
      hero: { n: pct(aiN, aiOf), small: '%' },
      unit: `of ${its} commits have an AI author or co-author`,
      // (the busiest day is read up to a hundred commits: "all of" it only when that is all of it)
      line: !readAll ? `From a sample of ${fmtNum(aiOf)} of ${its} ${fmtNum(T.commits)} commits.`
        : !first ? 'Each one keeps the hive busy.'
        : aiN >= aiOf ? `Every single commit, from the first on **${fmtDate(first)}**.`
        : first <= firstDay ? `From the very first commit, on **${fmtDate(first)}**.`
        : aiN < 4 ? `The first lands on **${fmtDate(first)}**.`
        : `The first lands on **${fmtDate(first)}**, and the hive has been humming ever since.`,
      anchor: { kind: 'critter', c: hive }, weight: 6,
    })
  }

  // ---- a real commit message (a repo's most exasperated one)
  const fun = r?.funniest[0]
  if (r && fun && fun.date.slice(0, 4) === String(y)) {
    const n = r.words.oops
    out.push({
      id: 'say', t: inYear(dayOfYear(fun.date) + 0.8), icon: 'leaf', kicker: `A commit message · ${fmtDate(fun.date)}`, cls: 'quote',
      say: fun.msg.replace(/\s*\(#\d+\)$/, '').replace(/(\w)'(\w)/g, '$1\u2019$2').replace(/\s*-+>\s*/g, ' \u2192 ').replace(/\s*<-+\s*/g, ' \u2190 '), line: n > 1 ? `One of **${fmtNum(n)}** commit messages this year that sound a little exasperated.` : 'The one commit message this year that sounds a little exasperated.', weight: 5,
    })
  }

  // ---- Robert's Hackyard weeks: the biggest build, and the one that placed
  if (!r) {
    const cr = [...data.sim.crunches].sort((a, b) => b.n - a.n)[0]
    const bi = cr ? m.birds.findIndex((b) => b.name === cr.name) : -1
    if (cr && bi >= 0) {
      const days = dayOfYear(cr.end) - dayOfYear(cr.start) + 1
      out.push({
        id: 'crunch', t: m.birds[bi].t + LANDED, icon: `bird:${cr.name}`, kicker: `${cr.name} · Hackyard Yard #${cr.yard}`,
        hero: { n: cr.n }, unit: `commits to ${keep(cr.name)} in ${say(days)} days`,
        line: `Built for Hackyard\u2019s one-week jam${days > 8 ? ', with a few days of polish after' : ''}: something from nothing. The biggest jam build of the year.`,
        anchor: { kind: 'bird', idx: bi }, weight: 5,
      })
    }
    const placed = data.shifts.find((s) => /\b(1st|2nd|3rd) place\b/.test(s.note ?? s.blurb ?? ''))
    const pc = placed && data.sim.crunches.find((c) => c.id === placed.id)
    const pi = placed ? m.birds.findIndex((b) => b.name === placed.name) : -1
    if (placed && pc && pi >= 0) {
      const place = (placed.note ?? placed.blurb)!.match(/\b(1st|2nd|3rd) place\b/)![1]
      const days = dayOfYear(pc.end) - dayOfYear(pc.start) + 1
      out.push({
        id: 'placed', t: m.birds[pi].t + LANDED, icon: `bird:${placed.name}`, kicker: `${placed.name} · Hackyard Yard #${pc.yard}`,
        hero: { text: place.slice(0, -2), small: place.slice(-2) }, unit: 'place, voted by the other builders',
        line: `${cap(say(days))} days and **${fmtNum(pc.n)} commits**, from an empty repo to ${place === '1st' ? 'first place' : place === '2nd' ? 'runner-up' : 'third place'}.`,
        anchor: { kind: 'bird', idx: pi }, weight: 5,
      })
    }
  }

  // ---- the busiest month (for a repo whose year has a shape to it)
  const months = data.months.slice(0, +last.slice(5, 7))
  const pm = T.peakMonth, pmN = data.months[pm]
  const peakIn = +T.biggestDay.slice(5, 7) - 1 === pm
  if (r && !peakIn && months.filter(Boolean).length >= 3 && pct(pmN, T.commits) < 90 && T.biggestDayCount < pmN * 0.6) {
    const endM = addDays(`${y}-${String(pm + 2 > 12 ? 12 : pm + 2).padStart(2, '0')}-01`, pm === 11 ? 30 : -1)
    out.push({
      id: 'month', t: inYear(Math.min(dayOfYear(endM), dayOfYear(last)) + 0.5), icon: 'leaf', kicker: `Busiest month · ${MONTHS[pm]}`,
      hero: { n: pct(pmN, T.commits), small: '%' }, unit: `of the year\u2019s commits land in ${MONTHS[pm]}`,
      chart: { values: months, labels: [], top: pm, topLabel: MONTHS[pm].slice(0, 3), months: true }, weight: 4,
    })
  }

  // ---- the busiest day: the golden fruit, the year's peak
  if (m.fruit && T.biggestDayCount >= 3) {
    const n = T.biggestDayCount, share = n / Math.max(1, T.commits), day = T.biggestDay
    // (count from the first month with any commits: a repo born in August never had a January to beat)
    let f = 0
    while (f < 11 && !data.months[f]) f++
    let k = f, acc = 0
    while (k < +day.slice(5, 7) - 1 && acc + data.months[k] < n) acc += data.months[k++]
    const span = k - f
    const combined = span >= 4 ? (f === 0 ? `More than the first ${say(k)} months of the year combined. ` : `More than its first ${say(span)} months combined. `)
      : span >= 2 ? `More than ${list(MONTHS.slice(f, k))} combined. ` : ''
    const every = 1440 / n
    const big = share >= 0.3
    out.push({
      id: 'peak', t: m.fruit.t + RIPE, icon: 'fruit', kicker: `The golden fruit · ${fmtDate(day)}`, cls: 'peak', peak: true,
      hero: { n, size: 'gold' },
      unit: 'commits in one day',
      line: big ? `That one day holds **${Math.round(share * 100)}%** of ${who}${who.endsWith('s') ? '\u2019' : '\u2019s'} ${fmtNum(T.commits)} commits this year.`
        : `${combined}${every < 30 ? `One every **${every.toFixed(every < 10 ? 1 : 0)} minutes**, if nobody slept, ate or blinked.` : `The busiest day of ${y}.`}`.trim(),
      anchor: { kind: 'fruit' }, weight: 10,
    })
  }

  // ---- the longest streak: a squirrel moves in
  const sq = critter('squirrel')
  if (sq && T.longestStreak >= 7) {
    const endS = T.longestStreakEnd, startS = addDays(endS, 1 - T.longestStreak)
    const going = endS >= last
    const big = T.biggestDay >= startS && T.biggestDay <= endS
    out.push({
      id: 'streak', t: sq.t + 0.6, icon: 'squirrel', kicker: 'The squirrel · longest streak',
      hero: { n: T.longestStreak }, unit: 'days in a row',
      line: `A commit every day from **${fmtDate(startS)}** to **${fmtDate(endS)}**${going ? ', and still going' : ''}${big ? `, right through the ${fmtNum(T.biggestDayCount)}-commit day on ${fmtDate(T.biggestDay)}` : ''}.${T.longestStreak >= 14 ? ` ${weeks(T.longestStreak)} without a day off.` : ''}`,
      anchor: { kind: 'critter', c: sq }, weight: 7,
    })
  }

  // ---- the year's total, as the last leaves land: every commit is a leaf
  if (T.commits >= 20) {
    out.push({
      id: 'leaves', t: m.end - 1.4, icon: 'leaf', kicker: `The leaves · ${y}`,
      hero: { n: T.commits }, unit: `commits in ${y}`,
      line: `${r ? `On **${fmtNum(T.activeDays)}** ${T.activeDays === 1 ? 'day' : 'days'}` : `Across **${fmtNum(T.reposTouched)}** public repos, on **${fmtNum(T.activeDays)}** days`}. Every one is a leaf on this tree.`,
      weight: 6,
    })
  }

  // keep the most telling, at most ten
  const best = [...out].sort((a, b) => b.weight - a.weight).slice(0, 10)
  // (a commit message isn't on the tree: if its day is another highlight's, it goes where the year has room)
  const sy = best.find((h) => h.id === 'say')
  if (sy && best.some((h) => h !== sy && !h.free && Math.abs(h.t - sy.t) < 3)) {
    sy.free = true; sy.kicker = 'A commit message'
    sy.after = Math.min(m.end - 3, ...best.filter((h) => !h.free && h !== sy).map((h) => h.t + 1)) // (never the first thing a year shows)
  }
  const dated = best.filter((h) => !h.free).map((h) => ({ ...h, t: inYear(h.t) })).sort((a, b) => a.t - b.t)
  // each undated one goes in the middle of the longest stretch of the year without a highlight,
  // on a day that grows (not in the fog of a quiet stretch) if the year has one with room
  let lastGrow = m.end
  while (lastGrow > m.start && m.commitsBy(lastGrow) <= m.commitsBy(lastGrow - 1)) lastGrow--
  const quietOn = (d: number) => d > lastGrow + 1 || m.gaps.some((g) => d >= g.t0 - 1 && d < g.t1 + 1)
  for (const h of best.filter((x) => x.free)) {
    const lo = Math.max(m.start + 2, h.after ?? m.start), hi = m.end - 2
    let at = -1, room = 0, atQ = -1, roomQ = 0
    for (let d = Math.ceil(lo); d <= hi; d += 0.5) {
      const r = Math.min(d - lo + 3, hi - d + 3, ...dated.map((x) => Math.abs(x.t - d)))
      if (!quietOn(d) && r > room) { room = r; at = d }
      if (r > roomQ) { roomQ = r; atQ = d }
    }
    if (room < 2.5) { at = atQ; room = roomQ }
    if (at < 0 || room < 2.5) continue
    dated.push({ ...h, t: inYear(at) })
    dated.sort((a, b) => a.t - b.t)
  }
  return dated
}

/** What the opening says: whose year, and in one line, what it is. */
export function openingOf(data: YearData) {
  const r = data.repo, y = data.year
  if (!r) return { kick: `Commit Tree · ${y}`, name: `@${data.owner}`, sub: `${fmtNum(data.totals.reposTouched)} public repos, grown as one tree.`, birds: 'projects' }
  const firstDay = Object.keys(data.days).filter((d) => data.days[d] > 0).sort()[0]
  const created = firstDay && firstDay < r.createdAt.slice(0, 10) ? firstDay : r.createdAt.slice(0, 10)
  let sub: string
  if (created.slice(0, 4) === String(y)) sub = `A seed, planted on ${fmtDate(created)}.`
  else {
    // (when it came to GitHub, which is all GitHub knows: a project older than its repo there, Linux say, is not
    // made out to be younger than it is)
    sub = `On GitHub since ${MONTHS[+created.slice(5, 7) - 1]} ${created.slice(0, 4)}.`
  }
  return { kick: `Commit Tree · ${y} · ${r.owner}`, name: r.name, sub, birds: 'people' }
}

/** The sky of the hour the tree is named for (the year is one long day: scene.ts), for the finale and the card. */
const SKY: Record<string, number> = { Midnight: 364, Sleepless: 365, Dawn: 8, Morning: 64, Noonday: 196, Sunlit: 262, Sunset: 314, Dusk: 330, Starlit: 360, Moonlit: 364 }
export const skyOf = (word: string) => SKY[word] ?? 312
/** The season the finished tree is shown in, in the finale and on the card: the crown turned, before it falls. */
export const CROWN_T = 290

/** What the finale says: the tree's name, why, and the three numbers the share card carries. */
export function finaleOf(data: YearData, m: TreeModel) {
  const r = data.repo, n = m.name
  return {
    // (the repo's name is kept on one line: the owner was on the opening)
    kick: r ? `In ${data.year}, ${r.name} grew into` : `@${data.owner}\u2019s ${data.year} grew into`,
    kickName: r ? r.name : `@${data.owner}`,
    title: n.title,
    why: [{ b: n.word, rest: ` ${nb(n.hourWhy)} ` }, { b: n.noun, rest: ` ${n.nounWhy}` }],
    facts: factsOf(data),
  }
}

/** The three numbers of the finale and the share card: the total, the peak, and the streak (or the days). */
export function factsOf(data: YearData): { n: string; label: string; short?: string; icon: Icon }[] {
  const T = data.totals
  return [
    { n: fmtNum(T.commits), label: 'commits', icon: 'leaf' },
    { n: fmtNum(T.biggestDayCount), label: 'commits in one day', short: 'in one day', icon: 'fruit' },
    T.longestStreak >= 7 ? { n: fmtNum(T.longestStreak), label: 'day streak', icon: 'squirrel' } : { n: fmtNum(T.activeDays), label: T.activeDays === 1 ? 'active day' : 'active days', icon: 'sun' },
  ]
}
