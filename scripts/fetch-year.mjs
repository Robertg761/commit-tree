// Builds public/data/2026.json from Robert's PUBLIC, non-fork GitHub repos.
// Uses bare, blob-less git clones (no API token needed). Private repos are never touched.
// Usage: node scripts/fetch-year.mjs [cacheDir]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OWNER = 'Robertg761';
const YEAR = 2026;
const TZ = 'America/St_Johns';
// Author names that count as Robert's work. "Your Name" = Claude Code sessions with an
// unset git author name (committer is Claude <noreply@anthropic.com>), so AI-assisted.
const HUMAN = new Set(['Robertg761']);
const AI = new Set(['Claude', 'Your Name', 'Codex']);

// Public, non-fork repos (checked against GitHub visibility on Dec 7 2026).
const REPOS = [
  'LinkDish', 'Kleer', 'HA-Desktop-Widget', 'Kindling', 'Sonder', 'hermit', 'spatial-home',
  'LunarLog', 'blockspell', 'Omarchy-Dualsense', 'Nebula', 'haunted-tabs', 'chore-pet',
  'gitropolis-claim-pilot', 'Repo-City', 'HA-Desktop-Widget-Companion', 'Slide', 'Pop',
  'Robertg761', 'BobBot', 'Rosewater', 'RG-Project-Dump', 'HopIt', 'LinkDish-site', 'TuxFlow',
  'Wayfinder', 'Androdex-Desktop', 'home-agent-addon', 'SkylinkNet-HA-Integration',
  'androdex-android',
];

const SHIFTS = [
  { id: 'linkdish', name: 'LinkDish', repo: 'LinkDish' },
  { id: 'repocity', name: 'Repo City', repo: 'Repo-City', blurb: 'Hackyard Yard #3 build.', yard: 3 },
  { id: 'hawidget', name: 'HA Desktop Widget', repo: 'HA-Desktop-Widget' },
  { id: 'chorepet', name: 'Chore Pet', repo: 'chore-pet', blurb: 'Hackyard Yard #4 build.', yard: 4 },
  { id: 'hauntedtabs', name: 'Haunted Tabs', repo: 'haunted-tabs', blurb: 'Hackyard Yard #5 build.', yard: 5 },
  { id: 'kleer', name: 'Kleer', repo: 'Kleer' },
  { id: 'blockspell', name: 'Blockspell', repo: 'blockspell', blurb: 'Hackyard Yard #6: 2nd place.', yard: 6 },
  { id: 'hermit', name: 'Hermit', repo: 'hermit', blurb: 'Hackyard Yard #7: missed the lock by 5 minutes.', yard: 7, cursed: true },
];
const SIDE_SHELF = ['Pop', 'Slide', 'LunarLog'];

const cache = process.argv[2] || join(process.cwd(), '.cache');
mkdirSync(cache, { recursive: true });
const git = (args, opts = {}) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });

function ensure(repo) {
  const dir = join(cache, `${repo}.git`);
  if (existsSync(dir)) git(['-C', dir, 'fetch', '-q', '--all', '--tags', '--prune']);
  else git(['clone', '-q', '--bare', '--filter=blob:none', `https://github.com/${OWNER}/${repo}`, dir]);
  return dir;
}

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});
function local(epoch) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(epoch * 1000)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, year: +p.year, month: +p.month, hour: +p.hour };
}

const SEP = '\x1f';
const commits = []; // {repo, date, hour, month, ai, subject, epoch}
const tagsByRepo = {};
for (const repo of REPOS) {
  const dir = ensure(repo);
  const seen = new Set();
  const out = git(['-C', dir, 'log', '--all', `--since=${YEAR - 1}-12-31`, `--format=%H${SEP}%an${SEP}%at${SEP}%s`]);
  for (const line of out.split('\n')) {
    if (!line) continue;
    const [hash, an, at, subject] = line.split(SEP);
    if (seen.has(hash)) continue;
    seen.add(hash);
    const isHuman = HUMAN.has(an), isAI = AI.has(an);
    if (!isHuman && !isAI) continue;
    const t = local(+at);
    if (t.year !== YEAR) continue;
    commits.push({ repo, ...t, ai: isAI, subject: subject.trim(), epoch: +at });
  }
  const tags = git(['-C', dir, 'for-each-ref', 'refs/tags', '--format=%(refname:short)' + SEP + '%(creatordate:unix)']);
  tagsByRepo[repo] = tags.split('\n').filter(Boolean).map((l) => { const [name, at] = l.split(SEP); return { name, epoch: +at }; })
    .filter((t) => local(t.epoch).year === YEAR);
}

// ---- year rhythm ----
const days = {};
const hours = Array(24).fill(0);
const months = Array(12).fill(0);
for (const c of commits) { days[c.date] = (days[c.date] || 0) + 1; hours[c.hour]++; months[c.month - 1]++; }
const dayKeys = Object.keys(days).sort();
let best = 0, run = 0, bestEnd = null, prev = null;
for (const d of dayKeys) {
  run = prev && (Date.parse(d) - Date.parse(prev) === 86400000) ? run + 1 : 1;
  if (run > best) { best = run; bestEnd = d; }
  prev = d;
}
const biggestDay = dayKeys.reduce((a, b) => (days[b] > days[a] ? b : a), dayKeys[0]);
const peakHour = hours.indexOf(Math.max(...hours));
const peakMonth = months.indexOf(Math.max(...months));
const aiCount = commits.filter((c) => c.ai).length;
const repoCounts = {};
for (const c of commits) repoCounts[c.repo] = (repoCounts[c.repo] || 0) + 1;

// ---- shift decks: real commit subjects, labelled by their own wording ----
function classify(s) {
  const l = s.toLowerCase();
  if (/^merge\b|^revert\b|^initial commit$|^wip\b|^\W*$/.test(l)) return null;
  // Conventional-commit prefixes win when present.
  const cc = l.match(/^(\w+)(\(.+?\))?!?:/);
  if (cc) {
    if (cc[1] === 'feat') return 'feature';
    if (cc[1] === 'fix') return 'fix';
    if (/^(chore|docs?|ci|build|refactor|style|test|perf|release|deps)$/.test(cc[1])) return 'chore';
  }
  if (/^fix|^hotfix|\bfix(e[sd])?\b|\bcrash|\bbroken\b|\bregression|\bbug\b|\bflaky\b/.test(l)) return 'fix';
  if (/^(refactor|bump|release|rename|remove|delete|tidy|cleanup|clean up|update deps|docs?)\b|\breadme\b|\bversion\b|\b(plan|spec|docs|write-?up|instructions|changelog|dependency|dependencies|lint|typo)\b/.test(l)) return 'chore';
  if (/^(add|adds|added|implement|introduce|new|support|create|scaffold|play)\b/.test(l)) return 'feature';
  return null;
}
const pick = (arr, n) => { // evenly spaced sample so a deck spans the whole year
  if (arr.length <= n) return arr;
  const step = arr.length / n; return Array.from({ length: n }, (_, i) => arr[Math.floor(i * step)]);
};
const shifts = SHIFTS.map((s) => {
  const mine = commits.filter((c) => c.repo === s.repo).sort((a, b) => a.epoch - b.epoch);
  const labelled = mine.map((c) => ({ ...c, kind: classify(c.subject) })).filter((c) => c.kind && c.subject.length <= 90);
  const byKind = { fix: 0, feature: 0, chore: 0 };
  for (const c of mine) { const k = classify(c.subject); if (k) byKind[k]++; }
  const deck = pick(labelled, 60).map((c) => ({ msg: c.subject.replace(/^(\w+)(\(.+?\))?!?:\s*/, ''), raw: c.subject, kind: c.kind, date: c.date, ai: c.ai }));
  const activeDays = new Set(mine.map((c) => c.date)).size;
  return {
    ...s, commits: mine.length, aiCommits: mine.filter((c) => c.ai).length, activeDays,
    first: mine[0]?.date ?? null, last: mine.at(-1)?.date ?? null,
    tags: (tagsByRepo[s.repo] || []).sort((a, b) => a.epoch - b.epoch).map((t) => ({ name: t.name, date: local(t.epoch).date })),
    kinds: byKind, deck,
  };
});

const data = {
  generatedAt: new Date().toISOString(), owner: OWNER, year: YEAR, timezone: TZ,
  source: `git history of ${REPOS.length} public, non-fork repos (private repos excluded)`,
  totals: {
    commits: commits.length, aiCommits: aiCount, humanCommits: commits.length - aiCount,
    activeDays: dayKeys.length, longestStreak: best, longestStreakEnd: bestEnd,
    peakHour, peakMonth, biggestDay, biggestDayCount: days[biggestDay],
    reposTouched: Object.keys(repoCounts).length,
    releases: Object.values(tagsByRepo).reduce((a, t) => a + t.length, 0),
  },
  days, hours, months,
  topRepos: Object.entries(repoCounts).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([repo, n]) => ({ repo, commits: n })),
  shifts,
  shelf: SIDE_SHELF.map((r) => ({ repo: r, commits: repoCounts[r] || 0 })),
};
mkdirSync('public/data', { recursive: true });
writeFileSync(`public/data/${YEAR}.json`, JSON.stringify(data));
console.log(JSON.stringify({ totals: data.totals, shifts: shifts.map((s) => [s.name, s.commits, s.deck.length, s.kinds, s.tags.length]) }, null, 1));
