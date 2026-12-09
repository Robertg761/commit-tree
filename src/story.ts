// The script. Every number in the narration is read from the data file, so the story stays true
// when the data is regenerated. Choices are the player's: they change the jokes and the ending
// title, never a fact.
import type { YearData } from './data'
import { MONTHS, fmtDate, fmtHour, fmtNum } from './data'
import { addDays, dayOfYear, runsAndGaps } from './sim'

export type Trait = 'chaos' | 'craft' | 'bot' | 'zen'
export interface Choice { label: string; reply: string; trait: Trait }
export interface Scene {
  id: string
  date: string            // where the calendar has filled up to
  kicker: string
  title: string
  text: string
  quote?: string          // a real commit message
  facts: string[]         // the receipts: straight from the git log
  ask: string
  choices: Choice[]
  pose: string            // where the camera looks
  hour: number            // time of day in the room
  screen: string          // what the monitor says
  crunch?: boolean
}

export const PERSONAS: Record<Trait, { name: string; line: string }> = {
  chaos: { name: 'The Ship-It Gremlin', line: 'You shipped first and asked questions never. The git log has seen things.' },
  craft: { name: 'The Polisher', line: 'You did it properly, then did it properly again. v3.2.2 would be proud.' },
  bot: { name: 'The Robot Whisperer', line: 'You and the second chair are basically a band now.' },
  zen: { name: 'The Unbothered', line: 'Deadlines came and went. You stayed hydrated.' },
}
export function personaFor(traits: Record<Trait, number>): Trait {
  return (['chaos', 'craft', 'bot', 'zen'] as Trait[]).reduce((a, b) => (traits[b] > traits[a] ? b : a))
}

const plural = (n: number, w: string) => `${fmtNum(n)} ${w}${n === 1 ? '' : 's'}`

export function buildStory(data: YearData): Scene[] {
  const t = data.totals, sim = data.sim, y = data.year
  const mo = (i: number) => sim.months[i]
  const iso = (m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const shift = (id: string) => data.shifts.find((s) => s.id === id)
  const crunch = (id: string) => sim.crunches.find((c) => c.id === id)
  const { runs, gaps } = runsAndGaps(data.days, sim.lastDay)
  const lastMonth = +sim.lastDay.slice(5, 7) - 1
  const scenes: Scene[] = []

  // 1. January
  const gap = gaps.filter((g) => g.start > iso(1, 1)).reduce((a, b) => (b.len > a.len ? b : a), { len: 0, start: iso(1, 1), end: iso(1, 1) })
  scenes.push({
    id: 'january', date: iso(1, 31), kicker: `January ${y}`, title: 'Clean desk, full mug',
    text: `New year. You sit down, crack your knuckles, and produce ${plural(mo(0).total, 'commit')} in the whole of January.${gap.len > 2 ? ` Then the git log goes silent for ${gap.len} days straight. It is the longest quiet spell you will get all year.` : ''}`,
    facts: [`${plural(mo(0).total, 'commit')} in January`, ...(gap.len > 2 ? [`${gap.len} days off from ${fmtDate(gap.start)}`] : [])],
    ask: `So what's the plan for ${y}?`,
    choices: [
      { label: 'Ship something every single week.', reply: `Bold. The log shows ${gap.len} days of nothing starting ${fmtDate(gap.start)}. The year forgives you, because it knows what October looks like.`, trait: 'chaos' },
      { label: 'Build one thing, and build it properly.', reply: `Noble. You will go on to commit to ${t.reposTouched} different repos.`, trait: 'craft' },
      { label: 'Touch grass. Code occasionally.', reply: `For ${gap.len} days, you absolutely nail this. It does not last.`, trait: 'zen' },
    ],
    pose: 'desk', hour: 9, screen: `${y}`,
  })

  // 2. First HA Desktop Widget tags
  const ha = shift('hawidget')
  if (ha && ha.tags.length) {
    const first = ha.tags[0].date
    const same = ha.tags.filter((x) => x.date === first)
    const names = same.map((x) => x.name)
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
    const m = +first.slice(5, 7) - 1
    scenes.push({
      id: 'tags', date: first, kicker: fmtDate(first), title: names.length > 1 ? `${names.length} versions, one day` : 'Ship it',
      text: names.length > 1
        ? `You release HA Desktop Widget ${names[0]}. A little later, ${names[1]}.${names.length > 2 ? ` Then ${names.slice(2).join(', ')}.` : ''} All on the same day.`
        : `You release HA Desktop Widget ${names[0]}. It is the first of many.`,
      facts: [`${list}: all tagged ${fmtDate(first)}`, `${plural(mo(m).releases, 'release')} in ${MONTHS[m]}`],
      ask: 'How do you explain that?',
      choices: [
        { label: "It's called iterating.", reply: `It certainly is. You will tag ${fmtNum(t.releases)} releases this year, so you get very good at it.`, trait: 'chaos' },
        { label: `${names[0]} was a rehearsal.`, reply: `And ${names[1] ?? 'the next one'} was the dress rehearsal. The last one is the show.`, trait: 'craft' },
        { label: 'Nobody saw the first one.', reply: 'Git saw. Git sees everything. Git is the reason this game exists.', trait: 'zen' },
      ],
      pose: 'monitor', hour: 15, screen: names.slice(0, 3).join('\n'),
    })
  }

  // 3. The spring streak
  const spring = runs.filter((r) => r.end < iso(7, 1)).reduce((a, b) => (b.len > a.len ? b : a), runs[0])
  if (ha && spring && spring.len >= 7) {
    const pct = Math.round((ha.commits / t.commits) * 100)
    const next = addDays(spring.end, 1)
    scenes.push({
      id: 'streak', date: spring.end, kicker: 'Spring', title: `${spring.len} days in a row`,
      text: `HA Desktop Widget eats your evenings. It will finish the year with ${fmtNum(ha.commits)} commits, ${pct}% of everything you do. By ${fmtDate(spring.end)} you have committed ${spring.len} days running.`,
      facts: [`${spring.len}-day streak, ${fmtDate(spring.start)} to ${fmtDate(spring.end)}`, `HA Desktop Widget: ${fmtNum(ha.commits)} commits`],
      ask: `It's ${fmtDate(next)}. Do you keep the streak alive?`,
      choices: [
        { label: 'One tiny commit. For the streak.', reply: `You mean to. The log shows nothing on ${fmtDate(next)}. The streak ends at ${spring.len}. It had a good life.`, trait: 'craft' },
        { label: 'Streaks are a trap. Close the laptop.', reply: `Correct. The streak ends at ${spring.len} and you are free. Until autumn, when you do ${t.longestStreak}.`, trait: 'zen' },
        { label: 'Get a robot to do it.', reply: 'There is no robot yet. Hold that thought until summer.', trait: 'bot' },
      ],
      pose: 'calendar', hour: 20, screen: `day ${spring.len}`,
    })
  }

  // 4. LinkDish
  const ld = shift('linkdish')
  if (ld?.first) {
    scenes.push({
      id: 'linkdish', date: ld.first, kicker: fmtDate(ld.first), title: 'A second project',
      text: 'You already have a project that owns your evenings. Naturally, you start another one. LinkDish gets its first commits today.',
      quote: ld.deck.find((c) => c.date <= addDays(ld.first!, 2))?.msg,
      facts: [`LinkDish: first commit ${fmtDate(ld.first)}`, `${fmtNum(ld.commits)} commits on ${ld.activeDays} days`],
      ask: 'Why a second project?',
      choices: [
        { label: 'This one will be quick.', reply: `It gets ${fmtNum(ld.commits)} commits and you are still working on it on ${fmtDate(ld.last!)}. Quick.`, trait: 'chaos' },
        { label: 'The first one was getting lonely.', reply: `Kind of you. By December the two of them have ${t.reposTouched - 2} siblings.`, trait: 'zen' },
        { label: 'I finish what I start.', reply: `And you start a lot. ${t.reposTouched} repos see commits this year.`, trait: 'craft' },
      ],
      pose: 'notes', hour: 17, screen: 'LinkDish',
    })
  }

  // 5. The robot
  if (sim.firstAi) {
    const m = +sim.firstAi.slice(5, 7) - 1
    const aiPct = Math.round((t.aiCommits / t.commits) * 100)
    scenes.push({
      id: 'robot', date: sim.firstAi, kicker: fmtDate(sim.firstAi), title: 'The second chair',
      text: `A commit lands in your repo with an AI agent's name on it. The second chair is taken. By the end of the year AI agents will have signed or co-signed ${fmtNum(t.aiCommits)} commits, ${aiPct}% of the total.`,
      facts: [`First AI-signed commit: ${fmtDate(sim.firstAi)}`, `${fmtNum(t.aiCommits)} of ${fmtNum(t.commits)} commits signed or co-signed by an AI`],
      ask: 'What do you say to it?',
      choices: [
        { label: 'Welcome. The bugs are over there.', reply: 'It fixes them. Then it finds more. You two are going to get along.', trait: 'bot' },
        { label: "I'm reviewing everything you write.", reply: `You do. Mostly. ${MONTHS[m]} ends on ${fmtNum(mo(m).total)} commits, your busiest month so far.`, trait: 'craft' },
        { label: "Don't touch my coffee.", reply: "It doesn't drink. It doesn't sleep either, which you will notice in October.", trait: 'zen' },
      ],
      pose: 'chair', hour: 19, screen: 'hello',
    })
  }

  // 6. The night shift
  const quiet = data.hours.indexOf(Math.min(...data.hours))
  scenes.push({
    id: 'night', date: iso(8, 31), kicker: 'August', title: 'The night shift',
    text: `August is calm: ${plural(mo(7).total, 'commit')}. Calm enough to notice a pattern the log can't hide. Your busiest hour, all year, is ${fmtHour(t.peakHour)}. ${fmtNum(data.hours[t.peakHour])} commits land in that one hour. At ${fmtHour(quiet)}, across the entire year: ${data.hours[quiet]}.`,
    facts: [`Busiest hour: ${fmtHour(t.peakHour)} (${fmtNum(data.hours[t.peakHour])} commits)`, `Quietest: ${fmtHour(quiet)} (${data.hours[quiet]})`],
    ask: 'Why so late?',
    choices: [
      { label: 'The house is finally quiet.', reply: `Peace at last. Just you, the lamp, and ${fmtNum(data.hours[t.peakHour])} commits.`, trait: 'zen' },
      { label: 'Bugs come out at night.', reply: 'So do you. It is a fair fight.', trait: 'chaos' },
      { label: 'Morning me can sort it out.', reply: `Morning you made ${data.hours[quiet]} commits at ${fmtHour(quiet)} all year. Morning you is not sorting it out.`, trait: 'craft' },
    ],
    pose: 'clock', hour: t.peakHour, screen: fmtHour(t.peakHour),
  })

  // 7. Repo City
  const rc = crunch('repocity'), rcs = shift('repocity')
  if (rc && rcs) {
    const perDay = Math.round(rc.n / Math.max(1, rcs.activeDays))
    scenes.push({
      id: 'repocity', date: rc.end, kicker: `${fmtDate(rc.start)} · Hackyard Yard #${rc.yard}`, title: 'Repo City',
      text: `Hackyard: one week to build something from nothing. You build Repo City, and you commit ${fmtNum(rc.n)} times across ${rcs.activeDays} days.`,
      quote: rc.msgs.feature[1] ?? rc.msgs.feature[0],
      facts: [`Repo City: ${fmtNum(rc.n)} commits, ${fmtDate(rc.start)} to ${fmtDate(rc.end)}`, `About ${perDay} commits a day`],
      ask: `That is about ${perDay} a day. How?`,
      choices: [
        { label: 'Commit early. Commit often. Commit again.', reply: `It works. ${MONTHS[rc.month]} closes on ${fmtNum(mo(rc.month).total)} commits, more than any month before it.`, trait: 'chaos' },
        { label: 'Small, careful bricks.', reply: `${fmtNum(rc.n)} of them. It is a city, after all.`, trait: 'craft' },
        { label: 'I blinked and there was a city.', reply: 'The log has timestamps for every blink.', trait: 'zen' },
      ],
      pose: 'monitor', hour: 23, screen: `Repo City\nYard #${rc.yard}`, crunch: true,
    })
  }

  // 8. The biggest day
  const big = sim.bigDay
  let k = 0, acc = 0
  while (k < 12 && acc + data.months[k] < big.n) acc += data.months[k++]
  const mins = (24 * 60 / big.n).toFixed(1)
  scenes.push({
    id: 'bigday', date: big.date, kicker: fmtDate(big.date), title: `${big.n} commits. One day.`,
    text: `Nothing prepares the desk for ${fmtDate(big.date)}. ${fmtNum(big.n)} commits in a single day. That is one every ${mins} minutes, if you never slept, ate or blinked.${k >= 2 ? ` It is more than ${MONTHS.slice(0, k).join(', ').replace(/, ([^,]*)$/, ' and $1')} put together.` : ''}`,
    facts: [`${fmtDate(big.date)}: ${fmtNum(big.n)} commits`, ...(k >= 2 ? [`${MONTHS[0]} to ${MONTHS[k - 1]}: ${fmtNum(acc)} commits`] : [])],
    ask: 'What happened?',
    choices: [
      { label: 'I was in the zone.', reply: `The zone lasted all month. ${MONTHS[t.peakMonth]} ends on ${fmtNum(data.months[t.peakMonth])} commits, ${Math.round((data.months[t.peakMonth] / t.commits) * 100)}% of your whole year.`, trait: 'craft' },
      { label: 'I was in a zone. A worse one.', reply: `Whichever zone it was, it had excellent uptime. ${fmtNum(big.n)} commits.`, trait: 'chaos' },
      { label: 'The robot and I had a good day.', reply: big.n > big.human ? `${fmtNum(big.n - big.human)} of them were signed by the robot. The other ${fmtNum(big.human)} are on you.` : `The robot signed none of them. All ${fmtNum(big.n)} are on you.`, trait: 'bot' },
    ],
    pose: 'calendar', hour: 22, screen: `${big.n}`,
  })

  // 9. Chore Pet + Haunted Tabs
  const cp = crunch('chorepet'), ht = crunch('hauntedtabs')
  if (cp && ht) {
    const htPct = Math.round((ht.ai / ht.n) * 100)
    scenes.push({
      id: 'october', date: ht.end, kicker: `${MONTHS[cp.month]} · Yards #${cp.yard} and #${ht.yard}`, title: 'Two more, back to back',
      text: `Two more Hackyards in three weeks. Chore Pet: ${fmtNum(cp.n)} commits, ${fmtNum(cp.ai)} of them signed by the robot. Haunted Tabs: ${fmtNum(ht.n)} commits, ${fmtNum(ht.ai)} by the robot.`,
      quote: cp.msgs.feature[1] ?? cp.msgs.feature[0],
      facts: [`Chore Pet: ${fmtNum(cp.ai)} of ${fmtNum(cp.n)} AI-signed`, `Haunted Tabs: ${fmtNum(ht.ai)} of ${fmtNum(ht.n)} AI-signed`],
      ask: 'Who is building these, exactly?',
      choices: [
        { label: "We are. It's a duet.", reply: `A duet where one of you never needs a break. Meanwhile you rack up ${t.longestStreak} days in a row, your longest streak of the year, ending ${fmtDate(t.longestStreakEnd)}.`, trait: 'bot' },
        { label: "I'm the architect. It lays bricks.", reply: `Every brick gets signed. ${htPct}% of Haunted Tabs has the robot's name on it.`, trait: 'craft' },
        { label: 'I supply vibes and snacks.', reply: `Crucial work. The log credits the robot with ${htPct}% of Haunted Tabs. Snacks are not tracked.`, trait: 'chaos' },
      ],
      pose: 'chair', hour: 23, screen: `Chore Pet\nHaunted Tabs`, crunch: true,
    })
  }

  // 10. Blockspell
  const bs = crunch('blockspell'), bss = shift('blockspell'), hm0 = crunch('hermit')
  if (bs && bss) {
    scenes.push({
      id: 'blockspell', date: bs.end, kicker: `${fmtDate(bs.start)} · Hackyard Yard #${bs.yard}`, title: 'Second place',
      text: `You build Blockspell in ${bss.activeDays} days and ${fmtNum(bs.n)} commits. Then the other builders vote. You take second place.`,
      quote: bs.msgs.fix[1] ?? bs.msgs.feature[0],
      facts: [`Blockspell: ${fmtNum(bs.n)} commits, ${fmtDate(bs.start)} to ${fmtDate(bs.end)}`, `2nd place, Hackyard Yard #${bs.yard}`],
      ask: 'How do you take it?',
      choices: [
        { label: 'Silver is gold with a better story.', reply: 'It goes on the shelf. It looks good up there.', trait: 'zen' },
        { label: 'Who came first? I just want to talk.', reply: 'You channel it into the next Yard instead. About that.', trait: 'chaos' },
        { label: 'Next time: first.', reply: hm0 ? `Next time is ${Math.round((Date.parse(hm0.start) - Date.parse(bs.end)) / 86400000)} days away. Hold on to that confidence.` : 'Hold on to that confidence.', trait: 'craft' },
      ],
      pose: 'shelf', hour: 21, screen: `Blockspell\n2nd`,
    })
  }

  // 11. Hermit
  const hm = crunch('hermit')
  if (hm) {
    scenes.push({
      id: 'hermit', date: hm.end, kicker: `${fmtDate(hm.end)} · Hackyard Yard #${hm.yard}`, title: 'Five minutes',
      text: `Hermit is done. Nearly. ${fmtNum(hm.n)} commits in, the ship lock closes. You submit five minutes later.`,
      facts: [`Hermit: ${fmtNum(hm.n)} commits, ${fmtDate(hm.start)} to ${fmtDate(hm.end)}`, 'Missed the ship lock by 5 minutes'],
      ask: 'Whose fault is it?',
      choices: [
        { label: "The clock's.", reply: 'The clock was right. It is always right. No exception is given.', trait: 'chaos' },
        { label: 'One last polish.', reply: 'It was a very nice polish. The lock did not wait for it. No exception is given.', trait: 'craft' },
        { label: 'Mine. Lesson learned.', reply: 'No exception is given. But there is another Yard coming, and you have a plan now.', trait: 'zen' },
      ],
      pose: 'clock', hour: 14.6, screen: 'LOCKED', crunch: true,
    })
  }

  // 12. This game
  const dec = mo(lastMonth)
  const decAi = dec.ai + sim.crunches.filter((c) => c.month === lastMonth).reduce((a, c) => a + c.ai, 0)
  scenes.push({
    id: 'wrapped', date: sim.lastDay, kicker: `${MONTHS[lastMonth]} · Hackyard Yard #8`, title: 'Wrapped',
    text: `The theme is Wrapped: turn a year of something into a story. You pick your own git log. The first tries are a quiz, an arcade game and a story with choices, and none of them feels right. So you plant a tree.`,
    facts: [`${plural(dec.total, 'commit')} so far in ${MONTHS[lastMonth]}`, `${fmtNum(decAi)} of them signed by the robot`],
    ask: 'The lock is Friday at 2:30. What is the plan?',
    choices: [
      { label: 'Ship at 2:25. Tradition.', reply: 'Hermit would like a word.', trait: 'chaos' },
      { label: 'Ship a day early, for once.', reply: 'The mug does not believe you. The mug has seen October.', trait: 'craft' },
      { label: 'Ask the robot what time it is.', reply: `It says ${fmtHour(t.peakHour)}. It always says ${fmtHour(t.peakHour)}.`, trait: 'bot' },
    ],
    pose: 'desk', hour: t.peakHour, screen: `Yard #8`,
  })

  return scenes.filter((s) => dayOfYear(s.date) <= dayOfYear(sim.lastDay))
}
