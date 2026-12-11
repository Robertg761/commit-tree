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
// 'Robert G' and 'robertg761' are the same account under other git configs (same email).
const HUMAN = new Set(['Robertg761', 'Robert G', 'robertg761']);
const AI = new Set(['Claude', 'Your Name', 'Codex']);
// AI-assisted also means an AI credited in the message (same rule as pasted repos, src/repo/transform.ts).
const AI_TRAIL = /^(co-authored-by|generated-by|assisted-by):[^\n]*\b(claude|copilot|codex|cursor|devin|gemini|aider|openhands|jules|chatgpt|gpt-\d)/im;
const AI_FOOT = /generated with \[?claude code|🤖 generated with|claude-session: https/i;
const RS = '\x1e';

// Public, non-fork repos (checked against GitHub visibility on Dec 7 2026).
const REPOS = [
  'LinkDish', 'Kleer', 'HA-Desktop-Widget', 'Kindling', 'Sonder', 'hermit', 'spatial-home',
  'LunarLog', 'blockspell', 'Omarchy-Dualsense', 'Nebula', 'haunted-tabs', 'chore-pet',
  'gitropolis-claim-pilot', 'Repo-City', 'HA-Desktop-Widget-Companion', 'Slide', 'Pop',
  'Robertg761', 'BobBot', 'Rosewater', 'RG-Project-Dump', 'HopIt', 'LinkDish-site', 'TuxFlow',
  'Wayfinder', 'Androdex-Desktop', 'home-agent-addon', 'SkylinkNet-HA-Integration',
  'androdex-android', 'commit-tree',
];

const SHIFTS = [
  { id: 'linkdish', name: 'LinkDish', repo: 'LinkDish' },
  { id: 'repocity', name: 'Repo City', repo: 'Repo-City', blurb: 'Hackyard Yard #3 build.', yard: 3 },
  { id: 'hawidget', name: 'HA Desktop Widget', repo: 'HA-Desktop-Widget' },
  { id: 'chorepet', name: 'Chore Pet', repo: 'chore-pet', blurb: 'Hackyard Yard #4 build.', yard: 4 },
  { id: 'hauntedtabs', name: 'Haunted Tabs', repo: 'haunted-tabs', blurb: 'Hackyard Yard #5 build.', yard: 5 },
  { id: 'kleer', name: 'Kleer', repo: 'Kleer' },
  { id: 'blockspell', name: 'Blockspell', repo: 'blockspell', blurb: 'Hackyard Yard #6: 2nd place.', yard: 6 },
  { id: 'hermit', name: 'Hermit', repo: 'hermit', blurb: 'Hackyard Yard #7: missed the ship lock by 5 minutes.', yard: 7, cursed: true },
];
const SIDE_SHELF = ['Pop', 'Slide', 'LunarLog'];

const cache = process.argv[2] || join(process.cwd(), '.cache');
mkdirSync(cache, { recursive: true });
const git = (args, opts = {}) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });

function ensure(repo) {
  const dir = join(cache, `${repo}.git`);
  // A bare clone has no fetch refspec, so name one or branches never update.
  if (existsSync(dir)) git(['-C', dir, 'fetch', '-q', '--prune', '--tags', 'origin', '+refs/heads/*:refs/heads/*']);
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
  const out = git(['-C', dir, 'log', '--all', `--since=${YEAR - 1}-12-31`, `--format=%H${SEP}%an${SEP}%at${SEP}%s${SEP}%b${RS}`]);
  for (const rec of out.split(RS)) {
    const line = rec.replace(/^\n/, '')
    if (!line.trim()) continue;
    const [hash, an, at, subject, body = ''] = line.split(SEP);
    // --all sees every branch; rebased or cherry-picked copies share author time + subject.
    const key = `${at}|${subject}`;
    if (seen.has(hash) || seen.has(key)) continue;
    seen.add(hash); seen.add(key);
    const isHuman = HUMAN.has(an), aiAuthor = AI.has(an);
    if (!isHuman && !aiAuthor) continue;
    const isAI = aiAuthor || AI_TRAIL.test(body) || AI_FOOT.test(body);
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
// Labels come from the commit's own wording, and only when the wording is unambiguous.
// Returns { kind, why } or null (card left out of the deck).
const FIX_W = /^(fix|fixes|fixed|fixing|hotfix|repair|resolve|resolves|resolved|patch|correct|prevent|stop|handle)$/;
const FEAT_W = /^(add|adds|added|implement|implements|introduce|create|scaffold|support|enable|allow|show|let|play|teach|wire)$/;
const CHORE_W = /^(refactor|rename|remove|delete|bump|update|upgrade|tidy|clean|cleanup|docs?|document|move|format|lint|release|tick|record|reflow|simplify|reorganize|split|drop|polish|tweak|rewrite)$/;
const DOCSY = /\b(readme|docs?|plan|spec|license|changelog|notes?|write-?up|instructions|tests?)\b/;
function classify(s) {
  const l = s.toLowerCase().trim();
  if (/^merge\b|^revert\b|^initial commit$|^wip\b|^\W*$/.test(l)) return null;
  if (/;|, fix\b| and fix\b|\bfix(es)? and\b/.test(l)) return null; // multi-clause: mixed intent
  const cc = l.match(/^(\w+)(\(.+?\))?!?:\s*(.*)$/);
  if (cc) {
    const rest = cc[3].split(/\s+/)[0] || '';
    if (cc[1] === 'feat') return FIX_W.test(rest) ? null : { kind: 'feature', why: 'feat: prefix' };
    if (cc[1] === 'fix') return { kind: 'fix', why: 'fix: prefix' };
    if (/^(chore|docs?|ci|build|refactor|style|test|perf|deps)$/.test(cc[1])) {
      if (FIX_W.test(rest) || FEAT_W.test(rest)) return null; // "test: add …" reads like a feature, skip it
      return { kind: 'chore', why: `${cc[1]}: prefix` };
    }
    return null;
  }
  const w = l.split(/\s+/)[0].replace(/[^a-z-]/g, '');
  const cap = s.split(/\s+/)[0];
  if (FIX_W.test(w)) return { kind: 'fix', why: `starts with “${cap}”` };
  if (FEAT_W.test(w)) {
    const obj = l.split(/\s+/).slice(1, 6).join(' ');
    if (DOCSY.test(obj)) return { kind: 'chore', why: `adds ${obj.match(DOCSY)[0]}, not product` };
    return { kind: 'feature', why: `starts with “${cap}”` };
  }
  if (CHORE_W.test(w)) return { kind: 'chore', why: `starts with “${cap}”` };
  return null;
}
const pick = (arr, n) => { // evenly spaced sample so a deck spans the whole year
  if (arr.length <= n) return arr;
  const step = arr.length / n; return Array.from({ length: n }, (_, i) => arr[Math.floor(i * step)]);
};
const shifts = SHIFTS.map((s) => {
  const mine = commits.filter((c) => c.repo === s.repo).sort((a, b) => a.epoch - b.epoch);
  const seenMsg = new Set();
  const labelled = [];
  for (const c of mine) {
    const k = classify(c.subject);
    const norm = c.subject.toLowerCase();
    if (!k || c.subject.length > 90 || seenMsg.has(norm)) continue;
    seenMsg.add(norm);
    labelled.push({ ...c, ...k });
  }
  const byKind = { fix: 0, feature: 0, chore: 0 };
  for (const c of labelled) byKind[c.kind]++;
  // ~24 cards spread over the project's whole life, so one 20 s shift travels through its year.
  const deck = pick(labelled, 24).map((c) => ({ msg: c.subject.replace(/^(\w+)(\(.+?\))?!?:\s*/, ''), raw: c.subject, kind: c.kind, why: c.why, date: c.date, ai: c.ai }));
  const activeDays = new Set(mine.map((c) => c.date)).size;
  return {
    ...s, commits: mine.length, aiCommits: mine.filter((c) => c.ai).length, activeDays,
    first: mine[0]?.date ?? null, last: mine.at(-1)?.date ?? null,
    tags: (tagsByRepo[s.repo] || []).sort((a, b) => a.epoch - b.epoch).map((t) => ({ name: t.name, date: local(t.epoch).date })),
    kinds: byKind, deck,
  };
});

// ---- sim: what lands on the desk each month (see src/sim.ts) ----
// Every commit gets a label from the first word of its own message, or 'plain' when the word does not say.
const SIM_FIX = /^(fix|fixes|fixed|fixing|hotfix|repair|resolve|resolves|resolved|patch|correct|prevent|stop|handle|restore|harden|retry|address|keep|preserve|hold|dont|refuse|guard|recover|avoid)$/;
const SIM_FEAT = /^(add|adds|added|implement|implements|introduce|create|scaffold|support|enable|allow|show|let|play|teach|wire|give|draw|build|open|offer|bring|start|feat)$/;
const SIM_CHORE = /^(merge|refactor|rename|remove|delete|bump|update|upgrade|tidy|clean|cleanup|docs?|document|move|format|lint|release|tick|record|reflow|simplify|reorganize|split|drop|polish|tweak|rewrite|test|tests|chore|ci|refresh|clarify|note|describe|declare|plan|prepare|pin|check|review|skip|cover|ignore|name|say|translate|mark|align|style|perf|deps|revert)$/;
function simKind(subject) {
  const l = subject.toLowerCase().trim();
  const cc = l.match(/^(\w+)(\(.+?\))?!?:/);
  const w = cc ? cc[1] : l.split(/\s+/)[0].replace(/[^a-z-]/g, '');
  if (SIM_FIX.test(w)) return 'fix';
  if (SIM_FEAT.test(w)) return 'feature';
  if (SIM_CHORE.test(w)) return 'chore';
  return 'plain';
}
const cleanMsg = (s) => s.replace(/^(\w+)(\(.+?\))?!?:\s*/, '').replace(/\s*\(#\d+\)$/, '');
function bucket(list) {
  const kinds = { fix: 0, feature: 0, chore: 0, plain: 0 };
  const pool = { fix: [], feature: [], chore: [], plain: [] };
  const hrs = Array(24).fill(0);
  let ai = 0;
  const seenMsg = new Set();
  for (const c of list) {
    hrs[c.hour]++;
    if (c.ai) { ai++; continue; } // the robot's share; kinds below describe the player's share
    const k = simKind(c.subject);
    kinds[k]++;
    const m = cleanMsg(c.subject);
    if (m.length >= 12 && m.length <= 64 && !/^merge\b/i.test(m) && !seenMsg.has(m.toLowerCase())) { seenMsg.add(m.toLowerCase()); pool[k].push(m); }
  }
  const msgs = Object.fromEntries(Object.entries(pool).map(([k, v]) => [k, pick(v, 10)]));
  return { n: list.length, ai, kinds, hours: hrs, msgs };
}
const crunchRepos = new Map(SHIFTS.filter((s) => s.yard).map((s) => [s.repo, s]));
const crunches = [];
const crunchKeys = new Set(); // `${repo}|${month}` handled as a crunch week, not as ordinary month work
for (const [repo, s] of crunchRepos) {
  const mine = commits.filter((c) => c.repo === repo).sort((a, b) => a.epoch - b.epoch);
  if (!mine.length) continue;
  // the build week = the busiest month of that repo (every Yard build so far sits inside one month)
  const perMonth = {};
  for (const c of mine) perMonth[c.month] = (perMonth[c.month] || 0) + 1;
  const month = +Object.entries(perMonth).sort((a, b) => b[1] - a[1])[0][0];
  const wk = mine.filter((c) => c.month === month);
  crunchKeys.add(`${repo}|${month}`);
  crunches.push({ id: s.id, name: s.name, yard: s.yard, cursed: !!s.cursed, month: month - 1, start: wk[0].date, end: wk.at(-1).date, ...bucket(wk) });
}
crunches.sort((a, b) => a.start.localeCompare(b.start));
const lastDay = dayKeys.at(-1);
const simMonths = months.map((_, i) => {
  const all = commits.filter((c) => c.month === i + 1);
  const rest = all.filter((c) => !crunchKeys.has(`${c.repo}|${i + 1}`));
  const perRepo = {};
  for (const c of all) perRepo[c.repo] = (perRepo[c.repo] || 0) + 1;
  const top = Object.entries(perRepo).sort((a, b) => b[1] - a[1])[0];
  const rel = Object.entries(tagsByRepo).flatMap(([repo, t]) => t.filter((x) => local(x.epoch).month === i + 1).map((x) => ({ repo, name: x.name })));
  const dset = new Set(all.map((c) => c.date));
  return { total: all.length, activeDays: dset.size, top: top ? { repo: top[0], commits: top[1] } : null, releases: rel.length, releaseRepos: [...new Set(rel.map((r) => r.repo))], ...bucket(rest) };
});
const firstAi = commits.filter((c) => c.ai).sort((a, b) => a.epoch - b.epoch)[0]?.date ?? null;
const bigHuman = commits.filter((c) => c.date === biggestDay && !c.ai).length;
const firstByRepo = {};
for (const c of commits) if (!firstByRepo[c.repo] || c.date < firstByRepo[c.repo]) firstByRepo[c.repo] = c.date;
const weekdays = Array(7).fill(0);
for (const [d, n] of Object.entries(days)) weekdays[new Date(d + 'T12:00:00Z').getUTCDay()] += n;
const sim = { lastDay, firstAi, bigDay: { date: biggestDay, n: days[biggestDay], human: bigHuman }, months: simMonths, crunches, weekdays };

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
  shifts, sim,
  shelf: SIDE_SHELF.map((r) => ({ repo: r, commits: repoCounts[r] || 0 })),
};
mkdirSync('public/data', { recursive: true });
writeFileSync(`public/data/${YEAR}.json`, JSON.stringify(data));
console.log(JSON.stringify({ sim: { firstAi, lastDay, months: simMonths.map((m) => [m.total, m.n, m.ai, m.kinds, m.releases, m.top?.repo]), crunches: crunches.map((c) => [c.name, c.month, c.start, c.end, c.n, c.ai, c.kinds]) } }));
console.log(JSON.stringify({ totals: data.totals, shifts: shifts.map((s) => [s.name, s.commits, s.deck.length, s.kinds, s.tags.length]) }, null, 1));
