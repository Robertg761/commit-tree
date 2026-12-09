// The story for any pasted repo. Each scene is a template with a guard: it only plays when the
// repo really has that moment, and every number in it is read from the repo's data. Choices change
// the jokes and the ending title, never a fact.
import type { YearData } from '../data'
import { MONTHS, fmtDate, fmtHour, fmtNum } from '../data'
import { addDays, dayOfYear, runsAndGaps } from '../sim'
import type { Scene, Trait } from '../story'

export const REPO_PERSONAS: Record<Trait, { name: string; line: string }> = {
  chaos: { name: 'The Ship-It Gremlin', line: 'You shipped first and asked questions never. The git log has seen things.' },
  craft: { name: 'The Polisher', line: 'You did it properly, then did it properly again.' },
  bot: { name: 'The Robot Whisperer', line: 'You and the robots are basically a band now.' },
  zen: { name: 'The Unbothered', line: 'Deadlines came and went. You stayed hydrated.' },
}

const plural = (n: number, w: string, ws = w + 's') => `${fmtNum(n)} ${n === 1 ? w : ws}`
const pct = (a: number, b: number) => Math.round((a / Math.max(1, b)) * 100)
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '')

/** Fewer than this and there is no story to tell. */
export const tooQuiet = (d: YearData) => d.totals.commits < 5 || d.totals.activeDays < 2

export function buildRepoStory(data: YearData): Scene[] {
  const r = data.repo!, t = data.totals, y = data.year, last = data.sim.lastDay
  const iso = (m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const active = Object.keys(data.days).sort()
  const firstDay = active[0] ?? iso(1, 1), lastActive = active.at(-1) ?? last
  const clamp = (d: string) => (d > last ? last : d < firstDay ? firstDay : d)
  /** A date part of the way through the repo's active year, for scenes that aren't about one day. */
  const along = (f: number) => addDays(firstDay, Math.round(f * (dayOfYear(last) - dayOfYear(firstDay))))
  const { runs, gaps } = runsAndGaps(data.days, last)
  const inner = gaps.filter((g) => g.start > firstDay && g.end < lastActive)
  const gap = inner.reduce((a, b) => (b.len > a.len ? b : a), { len: 0, start: firstDay, end: firstDay })
  const streak = runs.reduce((a, b) => (b.len > a.len ? b : a), { len: 0, start: firstDay, end: firstDay })
  const sumDays = (from: string, to: string) => active.filter((d) => d >= from && d <= to).reduce((a, d) => a + data.days[d], 0)
  const elapsed = dayOfYear(last) - dayOfYear(firstDay) + 1
  const name = r.name
  const read = r.sampleSize
  const scenes: Scene[] = []
  if (tooQuiet(data)) return scenes

  // 1. Opening: the first commit of the year
  const born = r.createdAt.startsWith(String(y))
  const age = y - +r.createdAt.slice(0, 4)
  const fc = r.firstCommit
  scenes.push({
    id: 'open', date: firstDay, kicker: born ? fmtDate(r.createdAt) : `January ${y}`, title: born ? 'Day one' : 'Back at the desk',
    text: (born ? `${r.fullName} is born on ${fmtDate(r.createdAt)}. ` : `${r.fullName} is ${plural(age, 'year')} old and back for another one. `)
      + (fc ? `The first commit of ${y} lands on ${fmtDate(fc.date)}, from ${fc.who}.` : `The first commit of ${y} lands on ${fmtDate(firstDay)}.`),
    quote: fc?.msg,
    facts: [`First commit of ${y}: ${fmtDate(fc?.date ?? firstDay)}`, born ? `Repo created ${fmtDate(r.createdAt)}` : `Created ${r.createdAt.slice(0, 4)}`],
    ask: `So what's the plan for ${y}?`,
    choices: [
      { label: 'Ship something every single day.', reply: `Ambitious. The log shows commits on ${t.activeDays} of the ${elapsed} days since ${fmtDate(firstDay)}. It's the thought that counts.`, trait: 'chaos' },
      { label: 'Build one thing, and build it properly.', reply: `${fmtNum(t.commits)} commits later, it is still being built properly. Probably.`, trait: 'craft' },
      { label: 'Touch grass. Code occasionally.', reply: gap.len >= 3 ? `You pull it off once: ${gap.len} days with no commits, starting ${fmtDate(gap.start)}.` : `The log shows no gap longer than ${Math.max(1, gap.len)} ${gap.len > 1 ? 'days' : 'day'}. The grass remains untouched.`, trait: 'zen' },
    ],
    pose: 'desk', hour: 9, screen: `${name}\n${y}`,
  })

  // 2. The longest quiet spell
  if (gap.len >= 7) {
    const back = addDays(gap.end, 1)
    const after = sumDays(back, addDays(back, 29))
    scenes.push({
      id: 'gap', date: gap.end, kicker: `${fmtDate(gap.start)} to ${fmtDate(gap.end)}`, title: `${gap.len} days of silence`,
      text: `After ${fmtDate(addDays(gap.start, -1))}, the git log goes quiet. Not one commit on ${r.branch} until ${fmtDate(back)}. That's ${gap.len} days.`,
      facts: [`${gap.len} days with no commits`, `Back on ${fmtDate(back)}`],
      ask: 'Where did everyone go?',
      choices: [
        { label: 'Vacation. Obviously.', reply: 'Good. The repo did not miss you. It is a repo.', trait: 'zen' },
        { label: "Working on a branch you can't see.", reply: `Possible. This story only sees ${r.branch}, so the log has no comment.`, trait: 'chaos' },
        { label: 'Planning the next big thing.', reply: `The 30 days after the silence bring ${plural(after, 'commit')}. ${after > 30 ? 'The plan was big.' : 'The plan was cozy.'}`, trait: 'craft' },
      ],
      pose: 'calendar', hour: 16, screen: `${gap.len} days\nof nothing`,
    })
  }

  // 3. The longest streak
  if (streak.len >= 4) {
    const n = sumDays(streak.start, streak.end), next = addDays(streak.end, 1), going = streak.end >= last
    scenes.push({
      id: 'streak', date: streak.end, kicker: `${fmtDate(streak.start)} to ${fmtDate(streak.end)}`, title: `${streak.len} days in a row`,
      text: `From ${fmtDate(streak.start)} to ${fmtDate(streak.end)}, somebody commits to ${name} every single day. ${plural(n, 'commit')} over the streak.`,
      facts: [`${streak.len}-day streak`, `${plural(n, 'commit')} along the way`],
      ask: going ? 'It is still going. Keep it alive?' : `It's ${fmtDate(next)}. Do you keep the streak alive?`,
      choices: [
        { label: 'One tiny commit. For the streak.', reply: going ? `So far, so good: ${streak.len} days and counting.` : `You mean to. The log shows nothing on ${fmtDate(next)}. The streak ends at ${streak.len}. It had a good life.`, trait: 'craft' },
        { label: 'Streaks are a trap. Close the laptop.', reply: going ? 'The laptop stays open. The streak lives.' : `Correct. The streak ends at ${streak.len} and you are free.`, trait: 'zen' },
        { label: 'Get a robot to do it.', reply: r.ai ? `The robots are already here: ${r.ai} of the ${read} commits we read have an AI co-author.` : `None of the ${read} commits we read has an AI co-author. You're on your own.`, trait: 'bot' },
      ],
      pose: 'calendar', hour: 20, screen: `day ${streak.len}`,
    })
  }

  // 4. Releases: a same-day spree, or the first one
  if (r.releases.length) {
    const byDay: Record<string, typeof r.releases> = {}
    for (const x of r.releases) (byDay[x.date] ??= []).push(x)
    const spree = Object.values(byDay).reduce((a, b) => (b.length > a.length ? b : a))
    const names = spree.map((x) => x.tag)
    const pre = r.releases.filter((x) => x.prerelease).length
    const multi = spree.length > 1
    const first = r.releases[0]
    scenes.push({
      id: 'release', date: multi ? spree[0].date : first.date, kicker: fmtDate(multi ? spree[0].date : first.date),
      title: multi ? `${spree.length} releases, one day` : 'Ship it',
      text: multi ? `${name} releases ${list(names.slice(0, 4))}${names.length > 4 ? ` and ${names.length - 4} more` : ''}. All on the same day.`
        : `${first.tag} goes out the door. It is the ${r.releases.length > 1 ? `first of ${r.releases.length} releases this year` : 'only release of the year'}.`,
      facts: [`${plural(r.releases.length, 'release')} in ${y}`, ...(pre ? [`${pre} marked pre-release`] : [])],
      ask: multi ? 'How do you explain that?' : 'How does it feel?',
      choices: [
        { label: "It's called iterating.", reply: `It certainly is. ${plural(r.releases.length, 'release')} this year.`, trait: 'chaos' },
        { label: multi ? `${names[0]} was a rehearsal.` : 'Terrifying. Check it again.', reply: multi ? `And ${names[1]} was the dress rehearsal.` : `Checked. ${pre ? `${pre} of this year's releases are marked pre-release, just in case.` : 'It ships anyway.'}`, trait: 'craft' },
        { label: 'Nobody reads release notes.', reply: `${fmtNum(r.stars)} people starred this repo. At least one of them read it.`, trait: 'zen' },
      ],
      pose: 'shelf', hour: 15, screen: names.slice(0, 3).join('\n'),
    })
  }

  // 5. The busiest month (skipped when the busiest day is most of it)
  const pm = t.peakMonth, pmN = data.months[pm]
  const quietM = data.months.slice(0, +last.slice(5, 7)).reduce((a, n, i) => (n < data.months[a] ? i : a), 0)
  const activeMonths = data.months.filter(Boolean).length
  if (pmN >= 20 && activeMonths >= 2 && pct(pmN, t.commits) < 90 && t.biggestDayCount < pmN * 0.6) {
    const ad = data.sim.months[pm].activeDays
    scenes.push({
      id: 'month', date: clamp(addDays(iso(pm + 2 > 12 ? 12 : pm + 2, 1), pm === 11 ? 30 : -1)), kicker: MONTHS[pm], title: `${MONTHS[pm]}, the big one`,
      text: `${MONTHS[pm]} brings ${plural(pmN, 'commit')} on ${plural(ad, 'day')}. That's ${pct(pmN, t.commits)}% of the year in one month.`,
      facts: [`${MONTHS[pm]}: ${plural(pmN, 'commit')}`, `Quietest: ${MONTHS[quietM]} (${fmtNum(data.months[quietM])})`],
      ask: 'What got into everyone?',
      choices: [
        { label: 'A deadline. Always a deadline.', reply: `Whatever it was, it worked: ${plural(pmN, 'commit')}.`, trait: 'chaos' },
        { label: 'Good planning.', reply: `${MONTHS[quietM]} had ${plural(data.months[quietM], 'commit')}. So did the planning happen in ${MONTHS[quietM]}?`, trait: 'craft' },
        { label: 'It was just a vibe.', reply: `A ${ad}-day vibe. Those are the best kind.`, trait: 'zen' },
      ],
      pose: 'monitor', hour: 18, screen: `${MONTHS[pm]}\n${fmtNum(pmN)}`,
    })
  }

  // 6. The busiest day
  const big = t.biggestDay, bn = t.biggestDayCount
  if (bn >= 3) {
    let k = 0, acc = 0
    while (k < 12 && acc + data.months[k] < bn && k < +big.slice(5, 7) - 1) acc += data.months[k++]
    const q = r.bigDayQuotes
    const fire = q.filter((m) => m !== q[Math.floor(q.length / 2)]).find((m) => /fix|bug|broke|crash|revert|oops|again|hotfix/i.test(m)) 
    scenes.push({
      id: 'bigday', date: big, kicker: fmtDate(big), title: `${bn} commits. One day.`,
      text: `Nothing prepares the desk for ${fmtDate(big)}. ${plural(bn, 'commit')} in a single day.${bn >= 24 ? ` That is one every ${(1440 / bn).toFixed(0)} minutes, if nobody slept.` : ''}${k >= 2 && acc > 0 ? ` More than ${list(MONTHS.slice(0, k))} put together.` : ''}`,
      quote: q[Math.floor(q.length / 2)],
      facts: [`${fmtDate(big)}: ${plural(bn, 'commit')}`, `${pct(bn, t.commits)}% of the year`],
      ask: 'What happened?',
      choices: [
        { label: 'We were in the zone.', reply: `The zone had excellent uptime. ${plural(bn, 'commit')}.`, trait: 'craft' },
        { label: 'Something was on fire.', reply: fire ? `One of the commits that day says: "${fire}". Draw your own conclusions.` : 'The log does not say what was on fire. The log never does.', trait: 'chaos' },
        { label: 'The robots had a good day.', reply: r.ai ? `Could be. ${r.ai} of the ${read} commits we read this year have an AI co-author.` : `None of the ${read} commits we read has an AI co-author. That day was all human.`, trait: 'bot' },
      ],
      pose: 'calendar', hour: 22, screen: `${bn}`, crunch: bn >= 30,
    })
  }

  // 7. The people
  if (r.people >= 1 && r.top.length) {
    const lead = r.top[0], newbie = r.top.find((p) => p.newcomer && p.first && p !== lead)
    const solo = r.people === 1
    scenes.push({
      id: 'people', date: clamp(newbie?.first ?? along(0.4)), kicker: solo ? 'A desk for one' : 'The crew',
      title: solo ? 'Just you' : `${r.people} people`,
      text: solo ? `One person commits to ${name} this year: ${lead.login}.${r.bots.length ? ` Unless you count ${list(r.bots.slice(0, 3))}.` : ''}`
        : `${plural(r.people, 'person', 'people')} commit to ${name} this year. ${lead.login} leads the way${r.newcomers ? `, and ${plural(r.newcomers, 'is', 'are')} brand new here` : ''}.${newbie ? ` Welcome, ${newbie.login}.` : ''}`,
      facts: [`${plural(r.people, 'committer')} in ${y}`, ...(r.newcomers && !solo ? [plural(r.newcomers, 'first-timer')] : []), ...(r.bots.length ? [`${plural(r.bots.length, 'bot')}: ${r.bots.slice(0, 2).join(', ')}`] : [])],
      ask: solo ? 'Lonely?' : 'How do you run the place?',
      choices: solo ? [
        { label: 'Never. I talk to the rubber duck.', reply: 'The duck has no commits. The duck has no notes.', trait: 'zen' },
        { label: 'I review my own PRs. Thoroughly.', reply: 'Approved by you, merged by you. Flawless process.', trait: 'craft' },
        { label: 'I have the robots.', reply: r.ai ? `You do: ${r.ai} of the ${read} commits we read have an AI co-author.` : `Not in the log you don't. Zero AI co-authors in ${read} commits.`, trait: 'bot' },
      ] : [
        { label: 'The more the merrier.', reply: `${plural(r.people, 'person', 'people')} agree.`, trait: 'zen' },
        { label: 'I review every PR personally.', reply: `${lead.login} has questions about that.`, trait: 'craft' },
        { label: 'Who are these people?', reply: `Committers, ${r.people} of them. They know where the repo lives.`, trait: 'chaos' },
      ],
      pose: 'notes', hour: 13, screen: solo ? lead.login : `${r.people} people`,
    })
  }

  // 8. The clock (all-time punch card, each commit's own clock)
  const hrs = data.hours, all = hrs.reduce((a, b) => a + b, 0)
  if (all >= 20) {
    const h = t.peakHour
    const quiet = hrs.indexOf(Math.min(...hrs))
    const wkEnd = pct(data.sim.weekdays[0] + data.sim.weekdays[6], all)
    const night = h >= 21 || h < 5, early = h >= 5 && h < 10
    scenes.push({
      id: 'clock', date: along(0.6), kicker: 'Around the clock', title: night ? 'The night shift' : early ? 'The early shift' : 'Office hours',
      text: `Look at when the commits land, by each committer's own clock. The busiest hour in ${name} is ${fmtHour(h)}: ${plural(hrs[h], 'commit')}. The quietest is ${fmtHour(quiet)}, with ${fmtNum(hrs[quiet])}. And ${wkEnd}% land on a weekend.`,
      facts: [`Busiest hour: ${fmtHour(h)}`, `${wkEnd}% on weekends`, 'All-time, not just this year'],
      ask: night ? 'Why so late?' : early ? 'Why so early?' : 'Why so sensible?',
      choices: [
        { label: night ? 'The house is finally quiet.' : 'Coffee first, then code.', reply: night ? `Peace at last. Just you, the lamp, and ${fmtNum(hrs[h])} commits.` : `Very civilised. ${fmtHour(h)} it is, ${fmtNum(hrs[h])} times over.`, trait: 'zen' },
        { label: 'Bugs come out at night.', reply: night ? 'So do you. It is a fair fight.' : `Not in this repo. ${fmtHour(h)} is when it all happens.`, trait: 'chaos' },
        { label: 'Weekends are for shipping.', reply: wkEnd >= 25 ? `${wkEnd}% of commits agree with you.` : wkEnd ? `Only ${wkEnd}% of commits agree with you.` : 'Not one commit in this repo was made on a weekend.', trait: 'craft' },
      ],
      pose: 'clock', hour: h, screen: fmtHour(h),
    })
  }

  // 9. The robots (AI co-authors), or the bots
  if (r.ai && data.sim.firstAi) {
    scenes.push({
      id: 'robot', date: clamp(data.sim.firstAi), kicker: fmtDate(data.sim.firstAi), title: 'The second chair',
      text: `By ${fmtDate(data.sim.firstAi)}, ${r.aiNames.length ? list(r.aiNames) : 'an AI agent'} ${r.aiNames.length > 1 ? 'are' : 'is'} signing commits here. Of the ${read} commits we read this year, ${r.ai} ${r.ai === 1 ? 'has' : 'have'} an AI co-author or an AI author. That's ${pct(r.ai, read)}%.`,
      facts: [`${r.ai} of ${read} commits read: AI-signed`, `First one we read: ${fmtDate(data.sim.firstAi)}`],
      ask: 'What do you say to it?',
      choices: [
        { label: 'Welcome. The bugs are over there.', reply: 'It fixes them. Then it finds more. You two are going to get along.', trait: 'bot' },
        { label: "I'm reviewing everything you write.", reply: `All ${r.ai} of them? Bold.`, trait: 'craft' },
        { label: "Don't touch my coffee.", reply: "It doesn't drink. It doesn't sleep either.", trait: 'zen' },
      ],
      pose: 'chair', hour: 19, screen: 'hello',
    })
  } else if (r.botCommits >= 3) {
    scenes.push({
      id: 'bots', date: along(0.8), kicker: 'The bots', title: 'Beep boop',
      text: `Not every commit has a human behind it. ${list(r.bots.slice(0, 3)) || 'The bots'} keep showing up: ${r.botCommits} of the ${read} commits we read.`,
      facts: [`${r.botCommits} of ${read} commits read: bots`],
      ask: 'How do you feel about the bots?',
      choices: [
        { label: 'Merge everything they send.', reply: 'Bold. Your dependencies have never been fresher.', trait: 'chaos' },
        { label: 'I read every bump.', reply: 'Every single one. The changelogs thank you.', trait: 'craft' },
        { label: 'They are my coworkers now.', reply: 'They never ask for a raise.', trait: 'bot' },
      ],
      pose: 'chair', hour: 3, screen: 'beep',
    })
  }

  // 10. The words
  if (read >= 20) {
    const w = r.words
    const fun = r.funniest[0]
    const extras = [w.revert && plural(w.revert, 'revert'), w.wip && `${w.wip} WIPs`, w.typo && plural(w.typo, 'typo fix', 'typo fixes')].filter(Boolean) as string[]
    scenes.push({
      id: 'words', date: clamp(addDays(last, -1)), kicker: 'In your own words', title: `${read} commit messages`,
      text: `We read ${read} of this year's commit messages. ${plural(w.fix, 'mentions', 'mention')} a fix or a bug. ${plural(w.feat, 'adds', 'add')} something.${extras.length ? ` The log also has ${list(extras)}.` : ''}${fun ? ' And one says:' : ''}`,
      quote: fun?.msg,
      facts: [`${w.fix} fixes`, `${w.feat} additions`, `${read} messages read`],
      ask: 'Be honest: more fixing or more building?',
      choices: [
        { label: 'Building. Obviously.', reply: w.feat >= w.fix ? `The log agrees: ${w.feat} to ${w.fix}.` : `The log disagrees: ${w.fix} fixes to ${w.feat} additions.`, trait: 'craft' },
        { label: "Fixing is building. Don't @ me.", reply: `Fair. ${w.fix + w.feat} of the ${read} messages are one or the other.`, trait: 'chaos' },
        { label: 'I write "update" and move on.', reply: `${plural(r.kinds.plain, 'message says', 'messages say')} neither. You are not alone.`, trait: 'zen' },
      ],
      pose: 'monitor', hour: 23, screen: fun?.msg.slice(0, 20) ?? 'git log',
    })
  }

  // 11. Wrapped
  const lastM = +last.slice(5, 7) - 1
  const lang = r.languages[0]
  scenes.push({
    id: 'wrapped', date: last, kicker: `${MONTHS[lastM]} · that's a wrap`, title: 'Wrapped',
    text: `${fmtNum(t.commits)} commits on ${t.activeDays} days.${r.releases.length ? ` ${plural(r.releases.length, 'release')}.` : ''}${lang ? ` Mostly ${lang[0]} (${lang[1]}%).` : ''}${r.stars ? ` ${plural(r.stars, 'star')} on GitHub.` : ''}`,
    facts: [`${fmtNum(t.commits)} commits`, `${t.activeDays} active days`, ...(lang ? [`${lang[1]}% ${lang[0]}`] : [])],
    ask: `And in ${y + 1}?`,
    choices: [
      { label: 'Ship more. Ship faster.', reply: `This year's record is ${plural(bn, 'commit')} in one day. Good luck.`, trait: 'chaos' },
      { label: 'Rewrite it in Rust.', reply: lang?.[0] === 'Rust' ? 'It is already Rust. Rewrite it in Rust again.' : lang ? `All that ${lang[0]}? That is a big job. Start in January.` : 'Bold. Start in January.', trait: 'craft' },
      { label: 'Let the robots drive.', reply: r.ai ? `They're already at ${pct(r.ai, read)}% of the commits we read.` : 'They have not signed a single commit we read. Yet.', trait: 'bot' },
    ],
    pose: 'desk', hour: t.peakHour, screen: `${y}\nthat's a wrap`,
  })

  // in date order, opening first and the wrap last
  const [open, ...rest] = scenes
  const end = rest.pop()!
  rest.sort((a, b) => a.date.localeCompare(b.date))
  return [open, ...rest, end]
}

/** The line on the ending screen. */
export function repoEnding(data: YearData) {
  const r = data.repo!, t = data.totals
  return `${fmtNum(t.commits)} commits on ${t.activeDays} days.${r.releases.length ? ` ${plural(r.releases.length, 'release')}.` : ''} ${plural(r.people, 'person', 'people')} at the desk${r.ai ? ', and some robots' : ''}.`
}
