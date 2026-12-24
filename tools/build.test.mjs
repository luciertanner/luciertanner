import test from 'node:test';
import assert from 'node:assert/strict';
import { render, count, query, NAMED } from './build.mjs';

const item = (repo) => ({ repository_url: `https://api.github.com/repos/${repo}` });
const pages = (...bodies) => {
  let i = 0;
  return async () => ({ ok: true, status: 200, json: async () => bodies[i++] });
};

test('the sentence carries the total, the project count and the named projects', () => {
  const md = render('someone', { 'mozilla/sccache': 3, 'a/b': 40, 'PrismJS/prism': 1 });
  assert.match(md, /\[44 changes merged into 3 projects\]\(https:\/\/github\.com\/search\?q=/);
  assert.match(md, /among them \[sccache\]\([^)]+\) and \[prism\]\([^)]+\)\./);
  assert.doesNotMatch(md, /\[b\]/);
});

test('named projects keep their order and need at least one merge', () => {
  const md = render('someone', Object.fromEntries(NAMED.map((r) => [r, 1])));
  const at = NAMED.map((r) => md.indexOf(`[${r.split('/')[1]}]`));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.ok(at.every((i) => i > 0));
  assert.doesNotMatch(render('someone', { 'a/b': 2 }), /among them/);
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
  assert.doesNotMatch(render('someone', { 'a/b': 2 }), /\u2014/);
});

test('count adds up every page', async () => {
  const first = { total_count: 3, incomplete_results: false, items: [item('a/b'), item('a/b')] };
  const second = { total_count: 3, incomplete_results: false, items: [item('c/d')] };
  assert.deepEqual(await count('someone', pages(first, second)), { 'a/b': 2, 'c/d': 1 });
});

test('count refuses a partial or short answer', async () => {
  await assert.rejects(count('someone', pages({ total_count: 1, incomplete_results: true, items: [item('a/b')] })), /partial/);
  await assert.rejects(count('someone', pages({ total_count: 5, incomplete_results: false, items: [item('a/b')] }, { total_count: 5, incomplete_results: false, items: [] })), /counted 1 of 5/);
  await assert.rejects(count('someone', async () => ({ ok: false, status: 403 })), /403/);
});
