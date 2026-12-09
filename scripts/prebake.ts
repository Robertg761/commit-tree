// Saves a repo's raw GitHub answers to public/examples/<owner>__<repo>.json, so example repos
// on the start screen load instantly and never touch the visitor's rate limit.
// Usage: npx tsx scripts/prebake.ts owner/repo [owner/repo ...]   (GITHUB_TOKEN optional)
import { mkdirSync, writeFileSync } from 'node:fs'
import { fetchRepo } from '../src/repo/github'
import { buildRepoYear } from '../src/repo/transform'

const token = process.env.GITHUB_TOKEN || undefined
mkdirSync('public/examples', { recursive: true })
for (const name of process.argv.slice(2)) {
  const raw = await fetchRepo(name, { token, onStep: (s) => console.log(`  ${name}: ${s}`) })
  const d = buildRepoYear(raw)
  writeFileSync(`public/examples/${name.replace('/', '__')}.json`, JSON.stringify(raw))
  const t = d.totals, r = d.repo!
  console.log(`${name}: ${t.commits} commits on ${t.activeDays} days, streak ${t.longestStreak}, big day ${t.biggestDay} (${t.biggestDayCount}), ${t.releases} releases, ${r.people} people, sample ${r.sampleSize}, ai ${r.ai}, words ${JSON.stringify(r.words)}`)
}
