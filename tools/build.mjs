// Writes README.md and the profile picture from today's count of changes merged into other people's projects.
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

export function render(user, counts) {
  const rows = order(counts), total = rows.reduce((t, r) => t + r.n, 0);
  if (!total) throw new Error('no merged pull requests found, leaving the page as it is');
  const link = (r) => `[${r.name}](${merged(r.repo, user)})`;
  const lead = rows.filter((r) => FIRST.includes(r.owner)), rest = rows.filter((r) => !FIRST.includes(r.owner));
  const some = rest.slice(0, NAMED_REST).map(link), more = rest.length - some.length;
  const others = more > 0 ? `${some.join(', ')} and ${more} more` : list(some);
  // "Most" is only said while it is true.
  const most = lead.reduce((t, r) => t + r.n, 0) > total / 2;
  let where = '';
  if (lead.length && most) where = `, most of them in ${list(lead.map(link))}${rest.length ? `; the rest are in ${others}` : ''}`;
  else if (rows.length) where = `, among them ${list(rows.slice(0, 5).map(link))}`;
  return `<picture><source media="${NARROW}" srcset="assets/merging-narrow.svg"><img src="assets/merging.svg" width="100%" alt="A plain Windows 95 window. The sentence I fix other people's software is shown with a spelling mistake, a cursor fixes it, and a progress bar fills as the fix is merged: ${total} changes merged into ${rows.length} projects."></picture>

I build [Crisp Tech](https://github.com/crisptech), independent software for Windows.

[${total} changes merged into ${rows.length} projects](${search(user)})${where}.

[crisptech.dev](https://crisptech.dev) · [X](https://x.com/crisptechdev) · [Discord](https://discord.gg/dRMRGCG9Fk) · [Sponsor](https://github.com/sponsors/${user})
`;
}

/** Counts merged pull requests per project, one page of 100 at a time. */
export async function count(user, fetcher = fetch) {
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
    }
    seen += body.items.length;
    if (seen >= body.total_count || !body.items.length) {
      if (seen !== body.total_count) throw new Error(`counted ${seen} of ${body.total_count}`);
      return counts;
    }
  }
  throw new Error('more than 1,000 results: the search needs splitting by date');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // The account name comes from GitHub Actions, or from the clone's own address, so it is not typed here.
  const user = process.env.GITHUB_REPOSITORY_OWNER
    ?? execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8' }).match(/github\.com[:/]([^/]+)\//)[1];
  const counts = await count(user), rows = order(counts), total = rows.reduce((t, r) => t + r.n, 0);
  // Everything is built before anything is written, so a failure leaves the page as it was.
  const files = {
    'README.md': render(user, counts),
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
