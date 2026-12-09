// Turns the raw GitHub answers into the same YearData the story engine and the room read,
// plus a `repo` block with what only a single repo has (people, releases, words, quotes).
import type { YearData, SimMonth, Shift, RepoExtras, ItemKind } from '../data'
import type { RawRepo, SlimCommit } from './github'
import { runsAndGaps } from '../sim'

const AI_NAME = /^(claude|codex|copilot|github copilot|cursor ?agent|devin(-ai-integration)?(\[bot\])?|copilot-swe-agent(\[bot\])?|google-labs-jules(\[bot\])?|jules|openhands(-agent)?|aider|gemini|chatgpt|openai codex)$/i
const AI_TRAIL = /^(co-authored-by|generated-by|assisted-by):[^\n]*\b(claude|copilot|codex|cursor|devin|gemini|aider|openhands|jules|chatgpt|gpt-\d)/im
const AI_FOOT = /generated with \[?claude code|🤖 generated with|claude-session: https/i

export const isAi = (c: SlimCommit) => AI_NAME.test(c.name) || AI_NAME.test(c.login ?? '') || AI_TRAIL.test(c.msg) || AI_FOOT.test(c.msg)
export const isBot = (c: SlimCommit) => !isAi(c) && (/\[bot\]$/i.test(c.login ?? '') || /\[bot\]$/i.test(c.name) || /^(dependabot|renovate|github-actions)/i.test(c.name))
export const subject = (msg: string) => msg.split('\n')[0].trim()

/** A quotable first line: not a merge, not a bot, not empty, not too long. */
function quotable(c: SlimCommit) {
  const s = subject(c.msg)
  return !c.merge && !isBot(c) && s.length >= 6 && s.length <= 90 && !/^(merge|revert ")/i.test(s) && !/^v?\d+\.\d+/.test(s)
}

const WORDS: [keyof RepoExtras['words'], RegExp][] = [
  ['fix', /\b(fix(es|ed)?|bug|hotfix|patch(ed)?|broken|crash)\b/i],
  ['feat', /\b(feat|add(s|ed)?|new|implement(s|ed)?|introduce[sd]?|support)\b/i],
  ['revert', /^revert\b/i],
  ['wip', /\bwip\b|work in progress/i],
  ['typo', /\btypos?\b/i],
  ['oops', /\b(oops|whoops|ugh|argh|damn|finally|again|actually|please work|ffs)\b/i],
  ['docs', /\b(docs?|readme|changelog)\b/i],
  ['deps', /\b(bump|deps?|dependenc(y|ies)|upgrade)\b/i],
]

function kindOf(s: string): ItemKind {
  if (WORDS[0][1].test(s)) return 'fix'
  if (WORDS[1][1].test(s)) return 'feature'
  if (/\b(chore|refactor|clean|tidy|rename|bump|deps?)\b/i.test(s)) return 'chore'
  return 'plain'
}

export function buildRepoYear(raw: RawRepo): YearData {
  const y = raw.year
  const today = raw.fetchedAt.slice(0, 10)
  const lastDay = today < `${y}-12-31` ? today : `${y}-12-31`

  // days: each commit's own date, default branch, merges excluded (GitHub's commit_activity)
  const days: Record<string, number> = {}
  let windowStart = lastDay
  for (const w of raw.activity) w.days.forEach((n, d) => {
    const iso = new Date((w.week + d * 86400) * 1000).toISOString().slice(0, 10)
    if (iso < windowStart) windowStart = iso
    if (n && iso.startsWith(String(y)) && iso <= lastDay) days[iso] = n
  })
  const months = Array(12).fill(0)
  for (const [d, n] of Object.entries(days)) months[+d.slice(5, 7) - 1] += n
  const commits = months.reduce((a, b) => a + b, 0)
  const { runs } = runsAndGaps(days, lastDay)
  const streak = runs.reduce((a, b) => (b.len > a.len ? b : a), { len: 0, start: lastDay, end: lastDay })
  const big = Object.entries(days).reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0] as [string, number])
  const peakMonth = months.indexOf(Math.max(...months))

  // the clock: all-time punch card, each commit's own time zone
  const hours = Array(24).fill(0), weekdays = Array(7).fill(0)
  for (const [d, h, n] of raw.punch) { hours[h] += n; weekdays[d] += n }
  const peakHour = hours.some(Boolean) ? hours.indexOf(Math.max(...hours)) : 12

  // the sample we can read: newest commits of the year plus the oldest page, deduped
  const seen = new Set<string>()
  const sample = [...raw.recent, ...raw.earliest, ...raw.bigDay].filter((c) => !seen.has(c.sha) && (seen.add(c.sha), true))
  const readable = sample.filter((c) => !c.merge)
  const words = Object.fromEntries(WORDS.map(([k, re]) => [k, readable.filter((c) => re.test(subject(c.msg))).length])) as RepoExtras['words']
  const aiCommits = readable.filter(isAi)
  const bots = readable.filter(isBot)
  const firstAi = aiCommits.map((c) => c.date.slice(0, 10)).sort()[0] ?? null
  const ordered = [...readable].sort((a, b) => a.date.localeCompare(b.date))
  const firstOfYear = ordered.find(quotable) ?? ordered[0] ?? null
  const aiNames = [...new Set(aiCommits.map((c) => aiLabel(c)))].filter(Boolean)

  // people: GitHub's contributor stats, weeks in this year
  const yStart = Date.UTC(y, 0, 1) / 1000, yEnd = Date.UTC(y + 1, 0, 1) / 1000
  const people = raw.contributors.map((c) => {
    const inYear = c.weeks.filter((w) => w.w >= yStart - 6 * 86400 && w.w < yEnd && w.c > 0)
    const firstEver = c.weeks.find((w) => w.c > 0)
    return {
      login: c.login, commits: inYear.reduce((a, w) => a + w.c, 0),
      first: inYear[0] ? new Date(Math.max(inYear[0].w, yStart) * 1000).toISOString().slice(0, 10) : null,
      newcomer: !!firstEver && firstEver.w >= yStart - 6 * 86400 && !!inYear[0],
      bot: c.type === 'Bot' || /\[bot\]$/.test(c.login) || AI_NAME.test(c.login) || /^(claude|cursoragent|codex|copilot)$/i.test(c.login),
    }
  }).filter((p) => p.commits > 0).sort((a, b) => b.commits - a.commits)
  const humans = people.filter((p) => !p.bot)

  const releases = [...raw.releases].sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({ tag: r.tag, name: r.name, date: r.date.slice(0, 10), prerelease: r.prerelease }))
  const relByMonth = Array(12).fill(0)
  for (const r of releases) relByMonth[+r.date.slice(5, 7) - 1]++

  const langTotal = Object.values(raw.languages).reduce((a, b) => a + b, 0) || 1
  const languages = Object.entries(raw.languages).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l, b]) => [l, Math.round((b / langTotal) * 100)] as [string, number])

  const empty = (): Record<ItemKind, number> => ({ fix: 0, feature: 0, chore: 0, plain: 0 })
  const simMonths: SimMonth[] = months.map((total, m) => ({
    n: total, ai: 0, kinds: empty(), hours: [], msgs: { fix: [], feature: [], chore: [], plain: [] },
    total, activeDays: Object.keys(days).filter((d) => +d.slice(5, 7) === m + 1).length, top: null, releases: relByMonth[m], releaseRepos: [],
  }))

  // sticky notes on the wall: the year's top committers, up when they first commit
  const shifts: Shift[] = humans.slice(0, 8).map((p) => ({
    id: p.login, name: p.login, repo: raw.repo.name, note: p.newcomer ? 'new this year' : 'committer', commits: p.commits, aiCommits: 0, activeDays: 0,
    first: p.first, last: null, tags: [], kinds: { fix: 0, feature: 0, chore: 0 }, deck: [],
  }))

  const bigQuotes = raw.bigDay.filter(quotable).map((c) => subject(c.msg))
  const repo: RepoExtras = {
    fullName: raw.repo.fullName, owner: raw.repo.owner, name: raw.repo.name, description: raw.repo.description, url: raw.repo.htmlUrl,
    stars: raw.repo.stars, forks: raw.repo.forks, createdAt: raw.repo.createdAt.slice(0, 10), language: raw.repo.language, languages,
    fetchedAt: raw.fetchedAt, windowStart, listed: raw.listed, branch: raw.repo.defaultBranch,
    people: humans.length, newcomers: humans.filter((p) => p.newcomer).length, bots: people.filter((p) => p.bot).map((p) => p.login),
    top: humans.slice(0, 5).map(({ login, commits, first, newcomer }) => ({ login, commits, first, newcomer })),
    releases, punch: raw.punch,
    sampleSize: readable.length, sampleFrom: ordered[0]?.date.slice(0, 10) ?? null, sampleTo: ordered.at(-1)?.date.slice(0, 10) ?? null,
    words, ai: aiCommits.length, aiNames, botCommits: bots.length,
    firstCommit: firstOfYear ? { msg: subject(firstOfYear.msg), date: firstOfYear.date.slice(0, 10), who: firstOfYear.login ?? firstOfYear.name } : null,
    bigDayQuotes: bigQuotes,
    funniest: readable.filter((c) => quotable(c) && WORDS[5][1].test(subject(c.msg))).map((c) => ({ msg: subject(c.msg), date: c.date.slice(0, 10) })).slice(0, 6),
    msgs: readable.filter(quotable).map((c) => ({ date: c.date.slice(0, 10), msg: subject(c.msg), ai: isAi(c) })),
    kinds: readable.reduce((k, c) => (k[kindOf(subject(c.msg))]++, k), empty()),
  }

  return {
    generatedAt: raw.fetchedAt, owner: raw.repo.fullName, year: y, timezone: 'each commit\'s own clock',
    source: `GitHub API: ${raw.repo.fullName}, default branch`,
    totals: {
      commits, aiCommits: aiCommits.length, humanCommits: commits, activeDays: Object.keys(days).length,
      longestStreak: streak.len, longestStreakEnd: streak.end, peakHour, peakMonth,
      biggestDay: big[0] || lastDay, biggestDayCount: big[1], reposTouched: 1, releases: releases.length,
    },
    days, hours, months, topRepos: [], shifts,
    sim: { lastDay, firstAi, bigDay: { date: big[0] || lastDay, n: big[1], human: big[1] }, months: simMonths, crunches: [], weekdays },
    shelf: [], repo,
  }
}

function aiLabel(c: SlimCommit) {
  const m = c.msg.match(AI_TRAIL)
  const n = (m?.[2] ?? (AI_NAME.test(c.name) ? c.name : AI_FOOT.test(c.msg) ? 'claude' : '')).toLowerCase()
  if (n.startsWith('claude')) return 'Claude'
  if (n.includes('copilot')) return 'Copilot'
  if (n.includes('codex') || n.includes('gpt') || n.includes('chatgpt')) return 'Codex'
  if (n.includes('devin')) return 'Devin'
  if (n.includes('cursor')) return 'Cursor'
  if (n.includes('gemini') || n.includes('jules')) return 'Gemini'
  return n ? n[0].toUpperCase() + n.slice(1) : ''
}
