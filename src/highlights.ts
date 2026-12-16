// The year's highlights: one fact at a time, each tied to the thing on the tree that stands for it and
// timed to the day that thing arrives. Every number is read from the data, so the words stay true when
// the data is regenerated. A pasted repo may not be the visitor's own, so nothing here says "you".
import type { YearData } from './data'
import { MONTHS, fmtDate, fmtHour, fmtNum } from './data'
import { addDays, dayOfYear, runsAndGaps } from './sim'
import type { TreeModel } from './tree/model'
import type { CritterKind } from './tree/critters'
import { kindOf } from './tree/weather'
import type { IconKind } from './icons'

/** What on the tree a highlight is about: the light falls on it and the camera leans toward it. */
export type Subject =
  | { on: 'flowers'; date: string }
  | { on: 'bird'; name: string }
  | { on: 'fruit' }
  | { on: 'critter'; kind: CritterKind; t: number }

export interface Highlight {
  id: string
  /** The day of the year it is shown on: just after its thing has arrived. */
  t: number
  icon?: IconKind
  /** A bird's own colour, for its icon. */
  tint?: string
  kicker: string
  /** The big number, and the small letters set beside it (PM, %). */
  hero?: string; small?: string
  /** The number to count up to as the highlight scrolls in, when the hero is a plain number. */
  count?: number
  /** A name as the headline, in place of a number. */
  word?: string
  unit?: string
  /** One sentence. `**words**` are set bold. */
  line?: string
  /** Left out on a phone, where the list or chart already says it. */
  extra?: boolean
  list?: { name: string; pct: number }[]
  chart?: { v: number[]; top: number; marks: [number, string][]; topLabel: string }
  /** A real commit message, set as the headline. */
  say?: string
  /** The year's peak: the one gold number, with a burst of light. */
  peak?: boolean
  subject?: Subject
}

export interface Opening { kicker: string; name: string; line: string; birds: string }
export interface Fact { icon: IconKind; value: string; label: string; short: string }
export interface Finale { kicker: string; title: string; why: [string, string][]; facts: Fact[] }

/** Fewer than this and there is no year to tell. */
export const tooQuiet = (d: YearData) => d.totals.commits < 5 || d.totals.activeDays < 2

const nb = (s: string) => s.replace(/ /g, ' ')
const day = (iso: string) => nb(fmtDate(iso))
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const word = (n: number) => (n >= 0 && n <= 12 ? NUM[n] : fmtNum(n))
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '')
const pct = (a: number, b: number) => Math.round((a / Math.max(1, b)) * 100)
const ORD = ['', 'largest', 'second-largest', 'third-largest', 'fourth-largest', 'fifth-largest']
/** Curly quotes, and no pull request number on the end. */
const tidy = (msg: string) => msg.replace(/\s*\(#\d+\)\s*$/, '').replace(/(\w)'(\w)/g, '$1’$2').replace(/"([^"]*)"/g, '“$1”')
/** A commit message with some feeling in it. */
const FEELING = /\b(oops|whoops|ugh|argh|damn|finally|again|actually|please work|ffs|for real|this time|once more|at last|(second|third|fourth|fifth) (try|attempt|round|review round|time))\b/i

/** The three facts under the finished tree's name, the same on the finale and on the share card:
 *  never one the name has already told. */
export function yearFacts(data: YearData, noun: string): Fact[] {
  const t = data.totals, r = data.repo
  const people = r ? r.people : data.shifts.length
  const facts: Fact[] = [
    { icon: 'leaf', value: fmtNum(t.commits), label: t.commits === 1 ? 'commit' : 'commits', short: t.commits === 1 ? 'commit' : 'commits' },
    { icon: 'fruit', value: fmtNum(t.biggestDayCount), label: 'commits in one day', short: 'in one day' },
  ]
  if (t.longestStreak >= 7) facts.push({ icon: 'squirrel', value: String(t.longestStreak), label: 'day streak', short: 'day streak' })
  else if (t.releases && noun !== 'Cherry') facts.push({ icon: 'blossom', value: fmtNum(t.releases), label: t.releases === 1 ? 'release' : 'releases', short: t.releases === 1 ? 'release' : 'releases' })
  else if (!r && t.aiCommits / Math.max(1, t.commits) >= 0.01) facts.push({ icon: 'hive', value: `${pct(t.aiCommits, t.commits)}%`, label: 'made with AI', short: 'made with AI' })
  else if (people > 1) facts.push({ icon: 'bird', value: fmtNum(people), label: r ? 'people' : 'projects', short: r ? 'people' : 'projects' })
  else facts.push({ icon: 'sprout', value: String(t.activeDays), label: t.activeDays === 1 ? 'active day' : 'active days', short: t.activeDays === 1 ? 'active day' : 'active days' })
  return facts
}

export function buildOpening(data: YearData): Opening {
  const r = data.repo, y = data.year
  if (!r) return { kicker: `Commit Tree · ${y}`, name: `@${data.owner}`, line: `${fmtNum(data.totals.reposTouched)} public repos, grown as one tree.`, birds: 'projects' }
  const made = r.createdAt.slice(0, 10)
  const months = (y - +made.slice(0, 4)) * 12 - (+made.slice(5, 7) - 1)
  const line = made.startsWith(String(y)) ? `A seed, planted on ${day(made)}.`
    : months < 12 ? `${cap(word(months))} ${months === 1 ? 'month' : 'months'} old when ${y} begins.`
    : `${cap(word(Math.floor(months / 12)))} ${months < 24 ? 'year' : 'years'} old when ${y} begins.`
  return { kicker: `Commit Tree · ${y} · ${r.owner}`, name: r.name, line, birds: 'people' }
}

export function buildFinale(data: YearData, model: TreeModel): Finale {
  const r = data.repo
  const [a, n] = model.name.why.map((w) => { const i = w.indexOf(': '); return [w.slice(0, i), w.slice(i + 2)] as [string, string] })
  return {
    kicker: r ? `${r.fullName} in ${data.year} grew into` : `@${data.owner}’s ${data.year} grew into`,
    title: model.name.title,
    why: [[a[0], `because the ${a[1].replace(/^busiest hour (.*)$/, (_, h: string) => `busiest hour is ${nb(h)}`)}.`], [n[0], `for ${n[1]}.`]],
    facts: yearFacts(data, model.name.noun),
  }
}

type Cand = Highlight & { pri: number; slack?: number; range?: [number, number] }

export function buildHighlights(data: YearData, model: TreeModel): Highlight[] {
  const t = data.totals, r = data.repo, y = data.year, sim = data.sim
  const span = Math.max(1, model.end - model.start)
  const who = r ? r.name : `@${data.owner}`
  const its = r ? 'its' : 'the year’s'
  const critter = (kind: CritterKind, near?: (ct: number) => boolean) => model.critters.find((c) => c.kind === kind && (!near || near(c.t)))
  const out: Cand[] = []
  if (tooQuiet(data)) return out

  // ---- the first blossoms: the first release of the year, or several on one day ----
  if (model.flowers.length) {
    const first = model.flowers.reduce((a, f) => (f.date < a ? f.date : a), model.flowers[0].date)
    const same = model.flowers.filter((f) => f.date === first).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
    const split = (label: string) => { const i = label.lastIndexOf(' '); return i < 0 ? ['', label] : [label.slice(0, i), label.slice(i + 1)] }
    const tags = same.map((f) => split(f.label)[1])
    const proj = split(same[0].label)[0], shared = proj && same.every((f) => split(f.label)[0] === proj)
    const opens = same.map((f) => f.t).sort((a, b) => a - b)
    const names = tags.length > 4 ? `**${tags[0]}**, ${tags.slice(1, 3).join(', ')} and ${word(tags.length - 3)} more` : tags.length > 1 ? `**${tags[0]}**, ${list(tags.slice(1))}` : `**${tags[0]}**`
    out.push({
      id: 'release', pri: 3, slack: 3, t: opens[Math.min(1, opens.length - 1)] + 1.5, icon: 'blossom', subject: { on: 'flowers', date: first },
      kicker: `${same.length > 1 ? 'First blossoms' : 'First blossom'} · ${fmtDate(first)}`,
      ...(same.length > 1
        ? { hero: String(same.length), count: same.length, unit: 'releases in one day', line: `${names}${shared ? ` of ${nb(proj)}` : ''}, all tagged on ${day(first)}. Every release opens a blossom.` }
        : { word: tags[0], unit: `the first release of ${y}`, line: `${shared ? `${nb(proj)} ships` : 'It ships'} on ${day(first)}. Every release opens a blossom.` }),
    })
  }

  // ---- the busiest day: the golden fruit, and the year's peak ----
  const bn = t.biggestDayCount
  if (model.fruit && bn >= 3) {
    const share = bn / Math.max(1, t.commits)
    let k = 0, acc = 0
    const bm = +t.biggestDay.slice(5, 7) - 1
    while (k < bm && acc + data.months[k] < bn) acc += data.months[k++]
    const more = k >= 2 && acc > 0 ? `More than ${list(MONTHS.slice(0, k))} combined.` : ''
    const pace = bn >= 24 ? `One every **${nb(`${(1440 / bn).toFixed(bn >= 100 ? 1 : 0)} minutes`)}**, if nobody slept, ate or blinked.` : ''
    out.push({
      id: 'bigday', pri: 1, t: model.fruit.t + 1.7, icon: 'fruit', peak: true, subject: { on: 'fruit' },
      kicker: `The golden fruit · ${fmtDate(t.biggestDay)}`,
      ...(share >= 0.2
        ? { hero: String(pct(bn, t.commits)), small: '%', count: pct(bn, t.commits), unit: `of ${its} commits in one day`, line: `**${fmtNum(bn)}** of ${who}’s ${fmtNum(t.commits)} commits land on ${day(t.biggestDay)}.` }
        : { hero: fmtNum(bn), count: bn, unit: 'commits in one day', line: [more, pace].filter(Boolean).join(' ') || `The busiest day of ${who}’s ${y}.` }),
    })
  }

  // ---- a quiet stretch: the weather it brings, and what it leaves on the tree ----
  {
    const lastT = dayOfYear(sim.lastDay)
    const inner = model.gaps.filter((g) => g.len >= 7 && g.t1 <= lastT)
    const tail = model.gaps.find((g) => g.len >= 7 && g.t1 > lastT)
    const longest = inner.reduce((a, g) => Math.max(a, g.len), 0)
    // the one furthest from the other dated highlights, so the year's quiet and busy moments take turns
    const dated = out.map((h) => h.t)
    const far = (g: { t0: number; t1: number }) => Math.min(...dated.map((d) => Math.abs(d - (g.t0 + g.t1) / 2)), span)
    const g = [...inner].sort((a, b) => far(b) - far(a) || b.len - a.len)[0]
    if (g) {
      const kind = kindOf((g.t0 + g.t1) / 2)
      const keep = critter(kind === 'snow' ? 'icicle' : kind === 'dry' ? 'web' : 'mushroom', (ct) => ct >= g.t0 - 0.5 && ct <= g.t1 + 0.5)
      const from = addDays(`${y}-01-01`, g.t0), to = addDays(`${y}-01-01`, g.t1 - 1)
      const what = kind === 'snow' ? 'and the tree is snowed in' : kind === 'rain' ? 'and a rainy spell sets in' : kind === 'fog' ? 'and the fog rolls in' : keep ? 'and the air goes still, long enough for a spider to spin a web' : 'and a dry spell sets in'
      out.push({
        id: 'quiet', pri: 4, slack: 2, t: g.t1 - 0.4, icon: keep ? (keep.kind as IconKind) : undefined, subject: keep ? { on: 'critter', kind: keep.kind, t: keep.t } : undefined,
        kicker: `${g.len >= longest ? 'Longest quiet stretch' : 'A quiet spell'} · ${fmtDate(from)} to ${fmtDate(to)}`,
        hero: String(g.len), count: g.len, unit: 'days without a commit',
        line: `Nothing lands from **${day(from)}** to **${day(to)}**, ${what}. A quiet week always turns the weather.`,
      })
    }
    if (tail) {
      const from = addDays(`${y}-01-01`, tail.t0), n = lastT - tail.t0 + 1
      const kind = kindOf(Math.min(lastT, tail.t0 + 4))
      out.push({
        id: 'rest', pri: 2, t: Math.min(model.end - Math.max(2.5, span * 0.06), tail.t0 + Math.min(n * 0.5, 9)),
        kicker: `${kind === 'snow' ? 'Snowed in' : kind === 'rain' ? 'Rainy spell' : kind === 'fog' ? 'Fogged in' : 'Dry spell'} · since ${fmtDate(from)}`,
        hero: String(n), count: n, unit: 'quiet days and counting',
        line: `The last commit lands on **${day(addDays(from, -1))}**. When a week passes without one, the season’s weather moves in.`,
      })
    }
  }

  // ---- the longest streak: the squirrel moves in the day it ends ----
  {
    const sq = critter('squirrel')
    const run = runsAndGaps(data.days, sim.lastDay).runs.find((x) => x.end === t.longestStreakEnd && x.len === t.longestStreak)
    if (sq && run && run.len >= 5) {
      const bigIn = t.biggestDay >= run.start && t.biggestDay <= run.end && bn >= 3
      const weeks = Math.round((run.len / 7) * 2) / 2
      const rest = run.len >= 14 ? ` ${cap(word(Math.floor(weeks)))}${weeks % 1 ? ' and a half' : ''} weeks without a day off.` : ''
      out.push({
        id: 'streak', pri: 5, slack: 5, t: sq.t + 1.6, icon: 'squirrel', subject: { on: 'critter', kind: 'squirrel', t: sq.t },
        kicker: 'The squirrel · longest streak', hero: String(run.len), count: run.len, unit: 'days in a row',
        line: `A commit every day from **${day(run.start)}** to **${day(run.end)}**${bigIn ? ', the busiest day among them' : ''}.${rest}`,
      })
    }
  }

  // ---- the busiest hour: the owl keeps it ----
  {
    const hrs = data.hours, all = hrs.reduce((a, b) => a + b, 0), h = t.peakHour
    if (all >= 20 && hrs[h] > 0) {
      const owl = critter('owl')
      const quiet = hrs.indexOf(Math.min(...hrs))
      const one = Math.round(all / hrs[h])
      const next = fmtHour((h + 1) % 24), same = fmtHour(h).slice(-2) === next.slice(-2)
      const between = nb(`${same ? fmtHour(h).replace(/ [AP]M$/, '') : fmtHour(h)} and ${next}`)
      const shareLine = one >= 3 && one <= 12 ? `One commit in ${word(one)} lands between ${between}.` : `**${pct(hrs[h], all)}%** of commits land between ${between}.`
      const quietLine = hrs[quiet] === 0 ? `Not one lands at ${nb(fmtHour(quiet))}.` : `${nb(fmtHour(quiet))}, the quietest hour, gets **${fmtNum(hrs[quiet])}**${r ? '' : ' all year'}.`
      const [n, ap] = fmtHour(h).split(' ')
      const marks = ([[0, '12 AM'], [6, '6 AM'], [12, 'Noon'], [18, '6 PM']] as [number, string][]).filter(([i]) => Math.abs(i + 1.5 - h) > 3.4 && Math.abs(i + 1.5 - h - 24) > 3.4)
      out.push({
        id: 'hour', pri: 6, slack: 8, t: owl ? owl.t + 1.6 : NaN, range: owl ? undefined : [model.start + span * 0.3, model.end - span * 0.2],
        icon: owl ? 'owl' : undefined, subject: owl ? { on: 'critter', kind: 'owl', t: owl.t } : undefined,
        kicker: owl ? 'The owl · busiest hour' : 'Around the clock · busiest hour', hero: n, small: ap, unit: 'is the busiest hour',
        line: `${shareLine} ${quietLine}${r ? ' Counted on each committer’s own clock, over the repo’s whole life.' : ''}`, extra: true,
        chart: { v: hrs, top: h, marks, topLabel: fmtHour(h) },
      })
    }
  }

  // ---- commits made with AI: the hive ----
  {
    const hive = critter('hive')
    if (hive && t.aiCommits > 0) {
      if (!r) {
        out.push({
          id: 'ai', pri: 7, slack: 8, t: hive.t + 1.6, icon: 'hive', subject: { on: 'critter', kind: 'hive', t: hive.t },
          kicker: `The hive${sim.firstAi ? ` · ${fmtDate(sim.firstAi)}` : ''}`, hero: String(pct(t.aiCommits, t.commits)), small: '%', count: pct(t.aiCommits, t.commits),
          unit: 'of the year’s commits have an AI author or co-author',
          line: sim.firstAi ? `The first one lands on ${day(sim.firstAi)}, and the hive has hung here since.` : 'The hive hangs where the first of them landed.',
        })
      } else if (r.ai > 0 && r.sampleSize > 0) {
        const allRead = r.sampleSize >= t.commits
        out.push({
          id: 'ai', pri: 7, slack: 8, t: hive.t + 1.6, icon: 'hive', subject: { on: 'critter', kind: 'hive', t: hive.t },
          kicker: 'The hive · made with AI', hero: String(pct(r.ai, r.sampleSize)), small: '%', count: pct(r.ai, r.sampleSize),
          unit: `of ${allRead ? 'its commits' : 'the commits read'} have an AI author or co-author`,
          line: allRead ? `**${fmtNum(r.ai)}** of ${fmtNum(r.sampleSize)}${r.aiNames.length ? `, signed by ${list(r.aiNames.slice(0, 3))}` : ''}.` : `**${fmtNum(r.ai)}** of the ${fmtNum(r.sampleSize)} commits whose messages could be read. GitHub hands over a sample of a long year.`,
        })
      }
    }
  }

  if (!r) {
    // ---- a whole year of repos: the projects, as birds ----
    const nameOf = (repo: string) => data.shifts.find((s) => s.repo === repo)?.name ?? repo.replace(/[-_]/g, ' ')
    const top = data.topRepos.slice(0, 3)
    const lead = top[0] && model.birds.find((b) => b.name === nameOf(top[0].repo))
    if (top.length >= 2) {
      const nextBird = lead ? model.birds.filter((b) => b.t > lead.t).reduce((a, b) => Math.min(a, b.t), model.end) : model.end
      out.push({
        id: 'projects', pri: 8, t: NaN, range: lead ? [lead.t + 5, nextBird - 3] : [model.start + span * 0.2, model.end - span * 0.2],
        icon: 'bird', tint: lead?.color, subject: lead ? { on: 'bird', name: lead.name } : undefined,
        kicker: 'The birds · projects', unit: 'Top projects by commits',
        list: top.map((p) => ({ name: nameOf(p.repo), pct: pct(p.commits, t.commits) })),
        line: lead ? `Each bird is a project landing on the tree. This one is **${nb(lead.name)}**, here since ${MONTHS[+lead.date.slice(5, 7) - 1]}.` : 'Each bird is a project landing on the tree.', extra: true,
      })
    }
    // the biggest project to arrive later in the year
    const late = data.topRepos.map((p, i) => ({ p, rank: i + 1, bird: model.birds.find((b) => b.name === nameOf(p.repo)) })).find((x) => x.rank > 1 && x.rank <= 5 && x.bird && x.bird.t > model.start + span * 0.25)
    if (late?.bird) {
      const c = sim.crunches.find((x) => x.name === late.bird!.name)
      const days = c ? dayOfYear(c.end) - dayOfYear(c.start) + 1 : 0
      out.push({
        id: 'arrival', pri: 6.5, slack: 2, t: late.bird.t + 3.3, icon: 'bird', tint: late.bird.color, subject: { on: 'bird', name: late.bird.name },
        kicker: `A new bird · ${fmtDate(late.bird.date)}`, word: late.bird.name, unit: 'lands on the tree',
        line: c ? `**${nb(`${fmtNum(c.n)} commits`)}** in ${word(days)} days${c.yard ? ` for Hackyard Yard #${c.yard}` : ''}. By December it is the year’s ${ORD[late.rank]} project.` : `**${nb(`${fmtNum(late.p.commits)} commits`)}** by December: the year’s ${ORD[late.rank]} project.`,
      })
    }
    // a commit message with some feeling in it, from a month that needs a breather
    const picks = sim.months.flatMap((m, i) => Object.values(m.msgs).flat().filter((s) => FEELING.test(s) && s.length <= 72).map((msg) => ({ msg, i })))
    if (picks.length) {
      const pk = picks[0]
      const m0 = dayOfYear(`${y}-${String(pk.i + 1).padStart(2, '0')}-01`), m1 = pk.i === 11 ? 365 : dayOfYear(`${y}-${String(pk.i + 2).padStart(2, '0')}-01`)
      out.push({
        id: 'say', pri: 9, t: NaN, range: [m0 + 2, Math.min(m1 - 2, model.end - 6)], icon: 'ladybug',
        kicker: `A commit message · ${MONTHS[pk.i]}`, say: tidy(pk.msg), line: `One of **${fmtNum(data.months[pk.i])}** commits in ${MONTHS[pk.i]}.`,
      })
    }
  } else {
    // ---- one repo: the people, as birds ----
    if (r.people >= 2) {
      const birds = model.birds.filter((b) => r.top.some((p) => p.login === b.name))
      const last = birds.reduce<typeof birds[number] | null>((a, b) => (!a || b.t > a.t ? b : a), null)
      if (last && last.t > model.start + span * 0.1) {
        out.push({
          id: 'people', pri: 5.5, slack: 2, t: last.t + 3.3, icon: 'bird', tint: last.color, subject: { on: 'bird', name: last.name },
          kicker: `The birds · people`, hero: String(r.people), count: r.people, unit: `people commit to ${nb(r.name)} in ${y}`,
          line: `Each bird is a person arriving. **${nb(last.name)}** lands on ${day(last.date)}${r.newcomers >= 2 ? `, one of ${word(r.newcomers)} here for the first time` : ''}.`,
        })
      }
    }
    // a commit message with some feeling in it
    const fun = r.funniest.find((f) => tidy(f.msg).length <= 72)
    if (fun && fun.date.startsWith(String(y))) {
      out.push({
        id: 'say', pri: 9, slack: 3, t: Math.min(model.end - 5, dayOfYear(fun.date) + 0.6), icon: 'ladybug',
        kicker: `A commit message · ${fmtDate(fun.date)}`, say: tidy(fun.msg),
        line: r.words.oops >= 2 ? `One of **${word(r.words.oops)}** commit messages this year that sound a little exasperated.` : 'The one commit message this year that sounds a little exasperated.',
      })
    }
  }

  // ---- place them: the important ones first, none too close to another, fewer on a short year ----
  const most = span < 45 ? 3 : span < 130 ? 5 : 9
  const sep = Math.max(2, span * 0.02)
  const lo = model.start + Math.max(1.2, span * 0.015), hi = model.end - Math.max(2.5, span * 0.012)
  const placed: Cand[] = []
  const free = (x: number) => x >= lo && x <= hi && placed.every((p) => Math.abs(p.t - x) >= sep)
  const byPri = [...out].sort((a, b) => a.pri - b.pri)
  for (const c of byPri.filter((c) => !c.range)) {
    if (placed.length >= most) break
    for (let d = 0; d <= (c.slack ?? 0); d += 0.5) if (free(c.t + d)) { placed.push({ ...c, t: c.t + d }); break }
  }
  for (const c of byPri.filter((c) => c.range)) {
    if (placed.length >= most) break
    // the middle of the widest free stretch inside its range
    const [a, b] = [Math.max(lo, c.range![0]), Math.min(hi, c.range![1])]
    const marks = [a - sep, ...placed.map((p) => p.t).filter((x) => x > a - sep && x < b + sep).sort((x, z) => x - z), b + sep]
    let best = -1, at = 0
    for (let i = 1; i < marks.length; i++) { const w = marks[i] - marks[i - 1]; if (w > best) { best = w; at = (marks[i] + marks[i - 1]) / 2 } }
    if (best >= sep * 2 && free(at)) placed.push({ ...c, t: at })
  }
  return placed.sort((a, b) => a.t - b.t).map(({ pri: _p, slack: _s, range: _r, ...h }) => h)
}
