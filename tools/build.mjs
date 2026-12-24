// Writes README.md with today's count of changes merged into other people's projects.
// Run: node tools/build.mjs   (set GITHUB_TOKEN to avoid the anonymous rate limit)
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);

// Named in the sentence, in this order, when they have at least one merge. Every other project is in the total.
export const NAMED = ['mozilla/sccache', 'tursodatabase/turso', 'ClickHouse/clickhouse-cpp', 'flatpak/xdg-desktop-portal', 'PrismJS/prism'];

/** Merged pull requests that are not in the account's own repos or Crisp Tech's. */
export const query = (user) => `is:pr is:merged author:${user} -user:${user} -user:crisptech`;

const search = (q) => `https://github.com/search?q=${encodeURIComponent(q).replace(/%20/g, '+')}&type=pullrequests`;
const merged = (repo, user) => `https://github.com/${repo}/pulls?q=${encodeURIComponent(`is:pr is:merged author:${user}`).replace(/%20/g, '+')}`;

const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** counts: { "owner/repo": merged pull requests } */
export function render(user, counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const projects = Object.keys(counts).length;
  if (!total || !projects) throw new Error('no merged pull requests found, leaving the page as it is');
  const named = NAMED.filter((r) => counts[r]).map((r) => `[${r.split('/')[1]}](${merged(r, user)})`);
  const among = named.length ? `, among them ${list(named)}` : '';
  return `<img src="assets/upstream.svg" width="100%" alt="A long grey line, and a second line in blue and green that runs beside it and then joins it.">

I build [Crisp Tech](https://github.com/crisptech), independent software for Windows.

The rest of the time I fix other people's software: [${total} changes merged into ${projects} projects](${search(query(user))})${among}.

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
  const out = render(user, await count(user));
  const file = new URL('README.md', root);
  const changed = readFileSync(file, 'utf8') !== out;
  if (changed) writeFileSync(file, out);
  console.log(changed ? 'README.md updated' : 'README.md already current');
}
