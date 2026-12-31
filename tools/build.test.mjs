import test from 'node:test';
import assert from 'node:assert/strict';
import { render, count, query, order, recent, releases, core, coreLines, isCore, FIRST } from './build.mjs';
import { window95, seconds, SENTENCE } from './window.mjs';

const item = (repo) => ({ repository_url: `https://api.github.com/repos/${repo}` });
const pages = (...bodies) => {
  let i = 0;
  return async () => ({ ok: true, status: 200, json: async () => bodies[i++] });
};
const mine = `${FIRST[0]}/big`;
const sample = { 'mozilla/sccache': 3, [mine]: 40, [`${FIRST[0]}/small`]: 4, 'a/one': 1, 'b/two': 2, 'c/three': 1, 'd/four': 1 };

test('the projects named first come first, then the rest, largest first', () => {
  assert.deepEqual(order(sample).map((r) => r.name), ['big', 'small', 'sccache', 'two', 'four', 'one', 'three']);
});

test('the sentence carries the total, the project count and the first projects before the rest', () => {
  const md = render('someone', sample);
  assert.match(md, /\[52 changes merged into 7 projects\]\(https:\/\/github\.com\/search\?q=/);
  assert.match(md, /, 44 of them in 2 by erkamyaman: \[big\]\([^)]+\) and \[small\]\([^)]+\); the rest are in \[sccache\]\([^)]+\), \[two\]\([^)]+\), \[four\]\([^)]+\) and 2 more\./);
});

test('one owner is only singled out while most of the changes went there', () => {
  const md = render('someone', { [mine]: 2, 'a/b': 5, 'c/d': 4 });
  assert.doesNotMatch(md, /of them in/);
  assert.match(md, /among them \[big\]/);
});

test('a short list of other projects is written out with no "and 0 more"', () => {
  const md = render('someone', { [mine]: 9, 'a/b': 2, 'c/d': 1 });
  assert.match(md, /the rest are in \[b\]\([^)]+\) and \[d\]\([^)]+\)\./);
  assert.doesNotMatch(md, /more\./);
  assert.doesNotMatch(md, / and [^.]* and \d+ more/);
});

test('the links are the account\'s own and leave out its own repos', () => {
  const md = render('someone', { 'a/b': 2 });
  assert.match(md, /author%3Asomeone\+-user%3Asomeone\+-user%3Acrisptech/);
  assert.match(md, /github\.com\/sponsors\/someone\)/);
  assert.equal(query('x'), 'is:pr is:merged author:x -user:x -user:crisptech');
});

test('an empty count never writes a page', () => {
  assert.throws(() => render('someone', {}), /leaving the page/);
});

test('no em-dashes in what visitors read', () => {
  const rows = order(sample);
  assert.doesNotMatch(render('someone', sample) + window95(rows, 52), /\u2014/);
});

test('count adds up every page', async () => {
  const first = { total_count: 3, incomplete_results: false, items: [item('a/b'), item('a/b')] };
  const second = { total_count: 3, incomplete_results: false, items: [item('c/d')] };
  assert.deepEqual(await count('someone', pages(first, second)), { 'a/b': 2, 'c/d': 1 });
});

test('the newest changes and releases come newest first, three of each', () => {
  const m = (d) => ({ repo: 'a/b', title: `Fix ${d}`, url: `https://x/${d}`, merged: `2026-12-0${d}T10:00:00Z` });
  const r = (d) => ({ name: 'App', version: `1.${d}`, url: `https://y/${d}`, date: `2026-12-0${d}T10:00:00Z` });
  const md = recent([m(1), m(4), m(2), m(3)], [r(2), r(1), r(3), r(4)]);
  assert.deepEqual([...md.matchAll(/^- \[([^\]]+)\]/gm)].map((x) => x[1]), ['App 1.4', 'App 1.3', 'App 1.2', 'Fix 4', 'Fix 3', 'Fix 2']);
  assert.match(md, /\[Fix 4\]\(https:\/\/x\/4\) in b, 4 Dec/);
  assert.equal(recent([], []), '');
});

test('a title from someone else\'s project cannot break the page or ping anyone', () => {
  const md = recent([{ repo: 'a/b', title: 'fix `x` [y](z) <b> @someone', url: 'https://x', merged: '2026-12-01T00:00:00Z' }], []);
  assert.doesNotMatch(md, /`|<b>|\[y\]|@someone/);
});

test('releases reads each app and refuses a failed or odd answer', async () => {
  const ok = async () => ({ ok: true, json: async () => ({ tag_name: 'v1.2.0', html_url: 'https://r', published_at: '2026-12-01T00:00:00Z' }) });
  assert.deepEqual(await releases({ a: 'A' }, ok), [{ name: 'A', version: '1.2.0', url: 'https://r', date: '2026-12-01T00:00:00Z' }]);
  await assert.rejects(releases({ a: 'A' }, async () => ({ ok: false, status: 403 })), /403/);
  await assert.rejects(releases({ a: 'A' }, async () => ({ ok: true, json: async () => ({ tag_name: 'nightly' }) })), /unexpected/);
});

test('core contributor is only said while the project lists the account under that heading', async () => {
  const text = (section) => `# People\n\n## Founder\n\n[x](https://github.com/x)\n\n## ${section}\n\n- [Me](https://github.com/Me): thanks\n\n## Others\n\n- [z](https://github.com/z)\n`;
  assert.ok(isCore(text('Core Contributors'), 'me'));
  assert.ok(!isCore(text('Contributors'), 'me'));
  assert.ok(!isCore(text('Core Contributors'), 'z') && !isCore('', 'me'));
  const answer = (status, body, card = true) => async (url) => (url.startsWith('https://img') ? { ok: card } : { ok: status === 200, status, text: async () => body, json: async () => ({ stargazers_count: 19007 }) });
  const project = [{ repo: 'a/b', dark: 'https://img/d' }];
  assert.deepEqual(await core('me', project, answer(200, text('Core Contributors'))), [{ ...project[0], stars: 19007, card: true }]);
  assert.equal((await core('me', project, answer(200, text('Core Contributors'), false)))[0].card, false);
  assert.deepEqual(await core('me', project, answer(200, text('Thanks'))), []);
  assert.deepEqual(await core('me', project, answer(404, '')), []);
  await assert.rejects(core('me', project, answer(403, '')), /403/);
});

test('the core contributor line: stars rounded down, a card with words, nothing when there is no project', () => {
  const md = coreLines([{ repo: 'a/b', dark: 'https://img/d', light: 'https://img/l', stars: 19007, card: true }, { repo: 'a/c', dark: 'https://img/e', stars: 5599, card: false }], 'me');
  assert.match(md, /^\*\*Core contributor to \[b\]\([^)]+CONTRIBUTORS\.md\) \(19,000\+ stars\) and \[c\]\([^)]+\) \(5,500\+ stars\)\.\*\*/);
  assert.equal(md.match(/<img /g).length, 1);
  assert.match(md, /alt="The card b made for me, marked Core Contributor"/);
  assert.equal(coreLines([], 'me'), '');
});

test('count refuses a partial or short answer', async () => {
  await assert.rejects(count('someone', pages({ total_count: 1, incomplete_results: true, items: [item('a/b')] })), /partial/);
  await assert.rejects(count('someone', pages({ total_count: 5, incomplete_results: false, items: [item('a/b')] }, { total_count: 5, incomplete_results: false, items: [] })), /counted 1 of 5/);
  await assert.rejects(count('someone', async () => ({ ok: false, status: 403 })), /403/);
});

test('the picture names every project with its running total and ends on the real total', () => {
  const rows = order(sample), svg = window95(rows, 52);
  for (const r of rows) assert.ok(svg.includes(`>${r.repo}</text>`), r.repo);
  assert.match(svg, />40 of 52<\/text>/);
  assert.match(svg, />52 of 52<\/text>/);
  assert.match(svg, />Done\. 52 changes merged into 7 projects\.<\/text>/);
  assert.match(svg, new RegExp(`<title id="t">${SENTENCE.replace('.', '\\.')} 52 changes merged into 7 projects\\.</title>`));
});

test('the spelling mistake is marked from the first frame', () => {
  const svg = window95(order(sample), 52);
  assert.match(svg, /@keyframes wave\{0%\{opacity:1\}/);
  assert.match(svg, /@keyframes early\{0%\{opacity:1\}/);
});

test('the picture plays twice, then rests on the corrected sentence and a full bar', () => {
  const svg = window95(order(sample), 52);
  assert.doesNotMatch(svg, /infinite/);
  assert.match(svg, /step-end 2 both/);
  assert.match(svg, /@keyframes ra\{[^@]*100%\{opacity:1\}\}/);
  assert.match(svg, /@keyframes wb\{[^@]*100%\{opacity:0\}\}/);
  assert.match(svg, /@keyframes late\{[^@]*100%\{opacity:1\}\}/);
  assert.match(svg, /@keyframes fill\{[^@]*100%\{transform:translateX\(380px\)\}\}/);
});

test('with no animation at all the picture is already the finished frame', () => {
  const svg = window95(order(sample), 52);
  assert.match(svg, /\.wrong,\.caret,\.wave,\.early,\.slot,\.mid\{opacity:0\}\.cover\{transform:translateX\(380px\)\}/);
  assert.match(svg, /prefers-reduced-motion:reduce\)\{\*\{animation:none!important\}\}/);
});

test('bigger projects stay on screen longer', () => {
  assert.ok(seconds(46, 46) > seconds(4, 46) && seconds(4, 46) > seconds(1, 46));
  assert.ok(seconds(1, 46) >= 0.6 && seconds(46, 46) <= 2);
});

test('the phone picture is narrower and a name cannot break the markup', () => {
  const rows = order({ 'a/b&<c': 2 });
  assert.match(window95(rows, 2, { narrow: true }), /viewBox="0 0 320 118"/);
  assert.match(window95(rows, 2), /viewBox="0 0 440 118"/);
  assert.match(window95(rows, 2), />a\/b&amp;&lt;c<\/text>/);
});

test('phones and GitHub\'s narrow column both get the narrow picture', () => {
  assert.match(render('someone', sample), /<source media="\(max-width: 600px\), \(min-width: 768px\) and \(max-width: 1011px\)" srcset="assets\/merging-narrow\.svg">/);
});

test('the bar and the number beside the project always agree', () => {
  const rows = order(sample), svg = window95(rows, 52);
  const steps = [...svg.match(/@keyframes fill\{(.*)\}\n/)[1].matchAll(/([\d.]+)%\{transform:translateX\(([\d.]+)(?:px)?\)/g)].map((m) => [m[1], +m[2] / 380]);
  let cum = 0;
  rows.forEach((r, i) => {
    cum += r.n;
    const from = svg.match(new RegExp(`@keyframes s${i}\\{0%\\{opacity:0\\}([\\d.]+)%`))[1];
    const step = steps.find(([at]) => at === from);
    assert.ok(step && Math.abs(step[1] - cum / 52) < 0.03, `${r.name}: bar ${step?.[1]} for ${cum} of 52`);
  });
});
