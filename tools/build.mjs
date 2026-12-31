// Writes README.md and the profile picture from today's count of changes merged into other people's projects, the
// newest of those changes and Crisp Tech's newest releases.
// Run: node tools/build.mjs   (set GITHUB_TOKEN to avoid the anonymous rate limit)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { window95 } from './window.mjs';

const root = new URL('../', import.meta.url);

// Whose projects are shown first, in the picture and in the sentence. The rest follow, largest first.
export const FIRST = ['erkamyaman'];
// How many of the other projects the sentence names before it says "and N more".
const NAMED_REST = 3;
// Phones, and the widths where GitHub puts the page in a column of about 400 px beside the profile.
const NARROW = '(max-width: 600px), (min-width: 768px) and (max-width: 1011px)';

/** Merged pull requests that are not in the account's own repos or Crisp Tech's. */
export const query = (user) => `is:pr is:merged author:${user} -user:${user} -user:crisptech`;

const plus = (q) => encodeURIComponent(q).replace(/%20/g, '+');
const search = (user) => `https://github.com/search?q=${plus(query(user))}&type=pullrequests`;
const merged = (repo, user) => `https://github.com/${repo}/pulls?q=${plus(`is:pr is:merged author:${user}`)}`;
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** counts: { "owner/repo": merged pull requests } -> rows in display order. */
export function order(counts) {
  const first = (r) => FIRST.includes(r.owner);
  return Object.entries(counts)
    .map(([repo, n]) => ({ repo, owner: repo.split('/')[0], name: repo.split('/')[1], n }))
    .sort((a, b) => (first(b) - first(a)) || b.n - a.n || a.name.localeCompare(b.name));
}

// Crisp Tech's apps, for the line with the newest releases.
export const APPS = {
  Latheport: 'Latheport', framekeep: 'FrameKeep', childlock: 'ChildLock', 'bible-widget': 'Bible Widget',
  'project-faraday': 'Faraday', duetport: 'Duetport', 'crisp-browser': 'Crisp browser', tailleaf: 'Tailleaf',
};
const NEWEST = 3;

// Projects that name the account as a core contributor, and the card each one made for it. Every build reads the
// project's own list again, so the page stops saying it the day the list does.
export const CORE = [
  {
    repo: 'erkamyaman/rust-anything',
    dark: 'https://raw.githubusercontent.com/erkamyaman/rust-anything/contributors/luciertanner/card-dark.png',
    light: 'https://raw.githubusercontent.com/erkamyaman/rust-anything/contributors/luciertanner/card-light.png',
  },
  {
    repo: 'erkamyaman/unslop-anything',
    dark: 'https://raw.githubusercontent.com/erkamyaman/unslop-anything/HEAD/.github/contributor-cards/luciertanner.png',
  },
];

/** True when CONTRIBUTORS.md lists the account under "Core Contributors", and not only somewhere else in the file. */
export const isCore = (text, user) => (text.split(/^## /m).find((s) => /^core contributors/i.test(s)) ?? '')
  .toLowerCase().includes(`](https://github.com/${user.toLowerCase()})`);

/** The projects from CORE that still list the account, with their stars, and their card when it is still there. */
export async function core(user, projects = CORE, fetcher = fetch) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'profile-build' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const found = await Promise.all(projects.map(async (p) => {
    const [listed, repo, ...cards] = await Promise.all([
      fetcher(`https://api.github.com/repos/${p.repo}/contents/CONTRIBUTORS.md`, { headers: { ...headers, accept: 'application/vnd.github.raw' } }),
      fetcher(`https://api.github.com/repos/${p.repo}`, { headers }),
      ...[p.dark, p.light].filter(Boolean).map((url) => fetcher(url, { method: 'HEAD' })),
    ]);
    if (listed.status === 404) return null;
    for (const r of [listed, repo]) if (!r.ok) throw new Error(`${p.repo}: GitHub answered ${r.status}`);
    if (!isCore(await listed.text(), user)) return null;
    return { ...p, stars: (await repo.json()).stargazers_count, card: cards.every((c) => c.ok) };
  }));
  return found.filter(Boolean);
}

/** "Core contributor to ...", then the cards side by side. Stars are rounded down to a full hundred. */
export function coreLines(projects, user) {
  if (!projects.length) return '';
  const page = (p) => `https://github.com/${p.repo}/blob/HEAD/CONTRIBUTORS.md`, name = (p) => p.repo.split('/')[1];
  const stars = (p) => (p.stars >= 100 ? ` (${(Math.floor(p.stars / 100) * 100).toLocaleString('en-US')}+ stars)` : '');
  const cards = projects.filter((p) => p.card).map((p) => {
    const img = `<img src="${p.dark}" width="49%" alt="The card ${name(p)} made for ${user}, marked Core Contributor">`;
    return `<a href="${page(p)}">${p.light ? `<picture><source media="(prefers-color-scheme: light)" srcset="${p.light}">${img}</picture>` : img}</a>`;
  });
  return `**Core contributor to ${list(projects.map((p) => `[${name(p)}](${page(p)})${stars(p)}`))}.**\n\n${cards.length ? `${cards.join(' ')}\n\n` : ''}`;
}

const plain = (s) => s.replace(/[\\`*_[\]<>&|~#@]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The newest merged changes and app releases, one list each. Left out when there is nothing to show. */
export function recent(items, releases) {
  const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const newest = (list, key) => [...list].filter((x) => x[key]).sort((a, b) => b[key].localeCompare(a[key])).slice(0, NEWEST);
  const block = (title, lines) => (lines.length ? `**${title}**\n\n${lines.map((l) => `- ${l}`).join('\n')}\n\n` : '');
  return block('Newest releases', newest(releases, 'date').map((r) => `[${r.name} ${r.version}](${r.url}), ${day(r.date)}`))
    + block('Newest merged changes', newest(items, 'merged').map((m) => `[${plain(m.title)}](${m.url}) in ${m.repo.split('/')[1]}, ${day(m.merged)}`));
}

export function render(user, counts, extra = '', top = '') {
  const rows = order(counts), total = rows.reduce((t, r) => t + r.n, 0);
  if (!total) throw new Error('no merged pull requests found, leaving the page as it is');
  const link = (r) => `[${r.name}](${merged(r.repo, user)})`;
  const lead = rows.filter((r) => FIRST.includes(r.owner)), rest = rows.filter((r) => !FIRST.includes(r.owner));
  const some = rest.slice(0, NAMED_REST).map(link), more = rest.length - some.length;
  const others = more > 0 ? `${some.join(', ')} and ${more} more` : list(some);
  // Whose projects they are is only said this way while most of the changes went there.
  const theirs = lead.reduce((t, r) => t + r.n, 0), most = theirs > total / 2;
  let where = '';
  if (lead.length && most) where = `, ${theirs} of them in ${lead.length === 1 ? 'one' : lead.length} by ${list(FIRST)}: ${list(lead.map(link))}${rest.length ? `; the rest are in ${others}` : ''}`;
  else if (rows.length) where = `, among them ${list(rows.slice(0, 5).map(link))}`;
  return `<picture><source media="${NARROW}" srcset="assets/merging-narrow.svg"><img src="assets/merging.svg" width="100%" alt="A plain Windows 95 window. The sentence I fix other people's software is shown with a spelling mistake, a cursor fixes it, and a progress bar fills as the fix is merged: ${total} changes merged into ${rows.length} projects."></picture>

${top}I build [Crisp Tech](https://github.com/crisptech), independent software for Windows.

[${total} changes merged into ${rows.length} projects](${search(user)})${where}.

${extra}[crisptech.dev](https://crisptech.dev) · [X](https://x.com/crisptechdev) · [Discord](https://discord.gg/dRMRGCG9Fk) · [Sponsor](https://github.com/sponsors/${user})
`;
}

/** Counts merged pull requests per project, one page of 100 at a time. */
export async function count(user, fetcher = fetch, items = []) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'profile-build' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const counts = {};
  let seen = 0;
  for (let page = 1; page <= 10; page++) {
    const url = `https://api.github.com/search/issues?q=${encodeURIComponent(query(user))}&per_page=100&page=${page}`;
    const res = await fetcher(url, { headers });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const body = await res.json();
    if (body.incomplete_results) throw new Error('GitHub returned a partial count');
    for (const item of body.items) {
      const repo = item.repository_url.split('/repos/')[1];
      counts[repo] = (counts[repo] ?? 0) + 1;
      items.push({ repo, title: item.title, url: item.html_url, merged: item.pull_request?.merged_at });
    }
    seen += body.items.length;
    if (seen >= body.total_count || !body.items.length) {
      if (seen !== body.total_count) throw new Error(`counted ${seen} of ${body.total_count}`);
      return counts;
    }
  }
  throw new Error('more than 1,000 results: the search needs splitting by date');
}

/** The latest release of each app. */
export async function releases(apps = APPS, fetcher = fetch) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'profile-build' };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return Promise.all(Object.entries(apps).map(async ([repo, name]) => {
    const res = await fetcher(`https://api.github.com/repos/crisptech/${repo}/releases/latest`, { headers });
    if (!res.ok) throw new Error(`${repo}: GitHub answered ${res.status}`);
    const r = await res.json();
    if (!/^v?\d+(\.\d+)*$/.test(r.tag_name)) throw new Error(`${repo}: unexpected release tag "${r.tag_name}"`);
    return { name, version: r.tag_name.replace(/^v/, ''), url: r.html_url, date: r.published_at };
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // The account name comes from GitHub Actions, or from the clone's own address, so it is not typed here.
  const user = process.env.GITHUB_REPOSITORY_OWNER
    ?? execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8' }).match(/github\.com[:/]([^/]+)\//)[1];
  const items = [], [counts, out, roles] = await Promise.all([count(user, fetch, items), releases(), core(user)]), rows = order(counts), total = rows.reduce((t, r) => t + r.n, 0);
  // Everything is built before anything is written, so a failure leaves the page as it was.
  const files = {
    'README.md': render(user, counts, recent(items, out), coreLines(roles, user)),
    'assets/merging.svg': window95(rows, total),
    'assets/merging-narrow.svg': window95(rows, total, { narrow: true }),
  };
  for (const [name, text] of Object.entries(files)) {
    const file = new URL(name, root);
    const same = existsSync(file) && readFileSync(file, 'utf8').replace(/\r\n/g, '\n') === text;
    if (!same) { mkdirSync(new URL('.', file), { recursive: true }); writeFileSync(file, text); }
    console.log(`${name} ${same ? 'already current' : 'updated'}`);
  }
}
