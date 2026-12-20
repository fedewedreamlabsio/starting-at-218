import test from 'node:test';
import assert from 'node:assert/strict';
import { bookmarkBoard, moreWaiting, nextOpen, openBookmarkStore, pullBookmarks, pullMills, updateBookmark } from '../src/bookmarks.js';
import { bookmarksPage } from '../src/bookmarks-page.js';
import { authorizeUrl, codeFromRedirect, connectScopes, exchangeCode, listenForCallback, localCallback } from '../src/connect.js';
import { openSpendStore } from '../src/spend.js';
import { openStore } from '../src/store.js';
import { fetchBookmarks } from '../src/x.js';

const noon = Date.parse('2026-12-11T12:00:00Z');
const budget = 2000;

function store() {
  const db = openStore(':memory:');
  openSpendStore(db);
  openBookmarkStore(db);
  return db;
}

const bookmark = (id) => ({ id: String(id), authorId: '7', username: 'ann', name: 'Ann', text: 'post ' + id,
  createdAt: '2026-12-09T10:00:00Z', imageUrl: null });
// Newest first, as X returns them: range(60, 31) is the page holding bookmarks 60 down to 31.
const range = (from, to) => Array.from({ length: from - to + 1 }, (_, index) => bookmark(from - index));
const page = (posts, nextToken, users = 3) => async () => ({ posts, users, nextToken });
const ids = (rows) => rows.map(row => Number(row.post_id));
const spent = (db) => Object.fromEntries(db.prepare("SELECT kind, resources FROM x_spend WHERE tool = 'bookmarks'").all().map(row => [row.kind, row.resources]));

const json = (body, status = 200) => async (url) => {
  json.url = new URL(url);
  return { ok: status === 200, status, json: async () => body };
};

test('fetchBookmarks reads posts, authors and the first image', async () => {
  const body = {
    data: [
      { id: '11', author_id: '7', created_at: '2026-12-09T10:00:00Z', text: 'short…', note_tweet: { text: 'the long version' },
        attachments: { media_keys: ['m1', 'm2'] } },
      { id: '12', author_id: '8', created_at: '2026-12-08T10:00:00Z', text: 'https://t.co/x', article: { title: 'An Article' },
        attachments: { media_keys: ['m2'] } },
      { id: '13', author_id: '8', created_at: '2026-12-07T10:00:00Z', text: 'plain &amp; simple' },
    ],
    includes: {
      users: [{ id: '7', username: 'ann', name: 'Ann' }, { id: '8', username: 'bob', name: 'Bob' }],
      media: [{ media_key: 'm1', type: 'photo', url: 'https://pbs.twimg.com/media/a.jpg' },
        { media_key: 'm2', type: 'video', preview_image_url: 'https://pbs.twimg.com/thumb/b.jpg' }],
    },
    meta: { result_count: 3, next_token: 'next' },
  };
  const result = await fetchBookmarks('token', { userId: '42' }, json(body));
  assert.equal(json.url.pathname, '/2/users/42/bookmarks');
  assert.equal(json.url.searchParams.get('max_results'), '30');
  assert.equal(json.url.searchParams.get('expansions'), 'author_id,attachments.media_keys');
  assert.equal(json.url.searchParams.has('pagination_token'), false);
  assert.deepEqual(result.posts, [
    { id: '11', authorId: '7', username: 'ann', name: 'Ann', text: 'the long version', createdAt: '2026-12-09T10:00:00Z', imageUrl: 'https://pbs.twimg.com/media/a.jpg' },
    { id: '12', authorId: '8', username: 'bob', name: 'Bob', text: 'An Article', createdAt: '2026-12-08T10:00:00Z', imageUrl: 'https://pbs.twimg.com/thumb/b.jpg' },
    { id: '13', authorId: '8', username: 'bob', name: 'Bob', text: 'plain &amp; simple', createdAt: '2026-12-07T10:00:00Z', imageUrl: null },
  ]);
  assert.equal(result.users, 2);
  assert.equal(result.nextToken, 'next');
  await fetchBookmarks('token', { userId: '42', nextToken: 'next' }, json({ meta: { result_count: 0 } }));
  assert.equal(json.url.searchParams.get('pagination_token'), 'next');
});

test('a bookmark keeps its place when its author or image is unavailable', async () => {
  const body = {
    data: [{ id: '11', author_id: '7', created_at: '2026-12-09T10:00:00Z', text: 'orphan', attachments: { media_keys: ['m1'] } }],
    includes: { media: [{ media_key: 'm1', type: 'photo', url: 'https://evil.example/a.jpg' }] },
    meta: { result_count: 1 },
  };
  const { posts, users, nextToken } = await fetchBookmarks('token', { userId: '42' }, json(body));
  assert.deepEqual(posts, [{ id: '11', authorId: '7', username: null, name: null, text: 'orphan', createdAt: '2026-12-09T10:00:00Z', imageUrl: null }]);
  assert.equal(users, 0);
  assert.equal(nextToken, undefined);
});

test('an incomplete bookmarks response is refused', async () => {
  const incomplete = /X returned an incomplete bookmarks response\./;
  await assert.rejects(fetchBookmarks('token', { userId: '42' }, json({ data: [{ id: '1', text: 'a' }], meta: { result_count: 2 } })), incomplete);
  await assert.rejects(fetchBookmarks('token', { userId: '42' }, json({ data: [{ id: 'abc', text: 'a' }], meta: { result_count: 1 } })), incomplete);
  await assert.rejects(fetchBookmarks('token', { userId: '42' }, json({})), incomplete);
  await assert.rejects(fetchBookmarks('token', { userId: '42' }, json({}, 403)), (error) => error.status === 403 && !error.served);
  // X answered these, so it may have billed them: the pull must be able to tell.
  await assert.rejects(fetchBookmarks('token', { userId: '42' }, json({})), (error) => error.served === true);
  const garbled = async () => ({ ok: true, status: 200, json: async () => JSON.parse('<html>') });
  await assert.rejects(fetchBookmarks('token', { userId: '42' }, garbled), (error) => error.served === true);
  const slow = async () => { throw new DOMException('The operation timed out.', 'TimeoutError'); };
  await assert.rejects(fetchBookmarks('token', { userId: '42' }, slow), (error) => error.served === true);
  const offline = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(fetchBookmarks('token', { userId: '42' }, offline), (error) => !error.served);
});

test('the first pull starts the board with the newest 30 and records the spend', async () => {
  const db = store();
  assert.equal(pullMills, 330);
  const result = await pullBookmarks(db, { load: page(range(30, 1), 'older', 12), budget, now: noon });
  assert.deepEqual(result, { status: 'ok', received: 30, added: 30 });
  assert.equal(moreWaiting(db), false);
  assert.deepEqual(spent(db), { owned: 30, user: 12 });
  const view = bookmarkBoard(db);
  assert.deepEqual(ids(view.board), ids(range(30, 1).map(post => ({ post_id: post.id }))));
  assert.deepEqual(view.counts, { board: 30, slipping: 0, done: 0 });
  db.close();
});

test('new bookmarks land on top and the oldest open ones slip', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(30, 1)), budget, now: noon });
  updateBookmark(db, '5', 'save', { takeaway: 'keep this', label: 'Hook' }, noon);
  const result = await pullBookmarks(db, { load: page(range(32, 3), 'older'), budget, now: noon });
  assert.deepEqual(result, { status: 'ok', received: 30, added: 2 });
  assert.equal(moreWaiting(db), false);
  const view = bookmarkBoard(db);
  assert.deepEqual(ids(view.board).slice(0, 3), [32, 31, 30]);
  assert.deepEqual(ids(view.slipping), [2, 1]);
  assert.equal(view.board.find(row => row.post_id === '5').takeaway, 'keep this');
  assert.deepEqual(view.counts, { board: 30, slipping: 2, done: 0 });
  db.close();
});

test('a pull of 30 unseen bookmarks offers the next page and continues below it', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(30, 1)), budget, now: noon });
  await pullBookmarks(db, { load: page(range(100, 71), 'page-two'), budget, now: noon });
  assert.equal(moreWaiting(db), true);
  let asked;
  const more = async (token) => { asked = token; return { posts: range(70, 41), users: 1, nextToken: 'page-three' }; };
  assert.deepEqual(await pullBookmarks(db, { load: more, budget, more: true, now: noon }), { status: 'ok', received: 30, added: 30 });
  assert.equal(asked, 'page-two');
  assert.equal(moreWaiting(db), true);
  await pullBookmarks(db, { load: page(range(40, 11), 'page-four'), budget, more: true, now: noon });
  assert.equal(moreWaiting(db), false);
  const view = bookmarkBoard(db);
  assert.deepEqual([...ids(view.board), ...ids(view.slipping)], ids(range(100, 1).map(post => ({ post_id: post.id }))));
  let called = false;
  const idle = await pullBookmarks(db, { load: async () => { called = true; }, budget, more: true, now: noon });
  assert.deepEqual([idle.status, called], ['no_more', false]);
  db.close();
});

test('a waiting page survives an ordinary refresh and still fills the gap', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(30, 1)), budget, now: noon });
  await pullBookmarks(db, { load: page(range(70, 41), 'after-41'), budget, now: noon });
  await pullBookmarks(db, { load: page(range(71, 42), 'after-42'), budget, now: noon });
  await pullBookmarks(db, { load: page([]), budget, now: noon });
  assert.equal(moreWaiting(db), true);
  let asked;
  const more = async (token) => { asked = token; return { posts: range(40, 11), users: 1, nextToken: 'after-11' }; };
  assert.deepEqual(await pullBookmarks(db, { load: more, budget, more: true, now: noon }), { status: 'ok', received: 30, added: 10 });
  assert.equal(asked, 'after-41');
  assert.equal(moreWaiting(db), false);
  const view = bookmarkBoard(db);
  assert.deepEqual([...ids(view.board), ...ids(view.slipping)], ids(range(71, 1).map(post => ({ post_id: post.id }))));
  // A newer pull that is all new takes over the waiting place.
  await pullBookmarks(db, { load: page(range(130, 101), 'after-101'), budget, now: noon });
  await pullBookmarks(db, { load: page(range(190, 161), 'after-161'), budget, now: noon });
  await pullBookmarks(db, { load: more, budget, more: true, now: noon });
  assert.equal(asked, 'after-161');
  db.close();
});

test('a waiting page X no longer accepts is cleared instead of failing forever', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(30, 1)), budget, now: noon });
  await pullBookmarks(db, { load: page(range(70, 41), 'after-41'), budget, now: noon });
  const before = spent(db);
  const fail = (status) => async () => { throw Object.assign(new Error('X bookmarks returned HTTP ' + status), { status }); };
  await assert.rejects(pullBookmarks(db, { load: fail(429), budget, more: true, now: noon }), /HTTP 429/);
  await assert.rejects(pullBookmarks(db, { load: fail(401), budget, more: true, now: noon }), /HTTP 401/);
  assert.equal(moreWaiting(db), true);
  assert.deepEqual(await pullBookmarks(db, { load: fail(400), budget, more: true, now: noon }), { status: 'expired', received: 0, added: 0 });
  assert.equal(moreWaiting(db), false);
  assert.deepEqual(spent(db), before);
  await assert.rejects(pullBookmarks(db, { load: fail(400), budget, now: noon }), /HTTP 400/);
  db.close();
});

test('a pull X answered but the page could not use is counted at its full price', async () => {
  const db = store();
  const broken = Object.assign(new Error('X returned an incomplete bookmarks response.'), { served: true });
  await assert.rejects(pullBookmarks(db, { load: async () => { throw broken; }, budget, now: noon }), broken);
  assert.deepEqual(spent(db), { owned: 30, user: 30 });
  assert.equal(db.prepare('SELECT count(*) AS n FROM bookmarks').get().n, 0);
  assert.equal((await pullBookmarks(db, { load: page([]), budget, now: noon })).status, 'ok');
  db.close();
});

test('a pull is refused when the budget cannot cover its full price', async () => {
  const db = store();
  let calls = 0;
  const load = async () => { calls++; return { posts: range(2, 1), users: 1 }; };
  assert.equal((await pullBookmarks(db, { load, budget: 329, now: noon })).status, 'budget');
  assert.equal(calls, 0);
  assert.equal((await pullBookmarks(db, { load, budget: 330, now: noon })).status, 'ok');
  assert.equal(calls, 1);
  db.close();
});

test('a second pull while one is running does not call X', async () => {
  const db = store();
  let release, calls = 0;
  const slow = () => { calls++; return new Promise(resolve => { release = () => resolve({ posts: range(2, 1), users: 1 }); }); };
  const first = pullBookmarks(db, { load: slow, budget, now: noon });
  assert.equal((await pullBookmarks(db, { load: slow, budget, now: noon })).status, 'busy');
  release();
  assert.equal((await first).added, 2);
  assert.equal(calls, 1);
  assert.equal((await pullBookmarks(db, { load: page([]), budget, now: noon })).status, 'ok');
  db.close();
});

test('a failed or empty pull writes nothing it should not', async () => {
  const db = store();
  const refused = Object.assign(new Error('X bookmarks returned HTTP 403'), { status: 403 });
  await assert.rejects(pullBookmarks(db, { load: async () => { throw refused; }, budget, now: noon }), refused);
  assert.deepEqual(await pullBookmarks(db, { load: page([], undefined, 0), budget, now: noon }), { status: 'ok', received: 0, added: 0 });
  assert.equal(db.prepare('SELECT count(*) AS n FROM bookmarks').get().n, 0);
  assert.deepEqual(spent(db), {});
  db.close();
});

test('used needs a takeaway, let go does not, and a done card can be reopened', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(3, 1)), budget, now: noon });
  const status = (id) => db.prepare('SELECT status, takeaway, label, decided_at FROM bookmarks WHERE post_id = ?').get(id);
  assert.equal(updateBookmark(db, '1', 'used', { takeaway: '   ', label: 'Idea' }, noon), 'takeaway');
  assert.deepEqual([status('1').status, status('1').label], ['open', 'Idea']);
  assert.equal(updateBookmark(db, '1', 'used', { takeaway: 'x'.repeat(2000), label: 'l'.repeat(99) }, noon), 'ok');
  assert.deepEqual([status('1').status, status('1').takeaway.length, status('1').label.length, status('1').decided_at], ['used', 280, 24, noon]);
  assert.equal(updateBookmark(db, '2', 'drop', {}, noon + 1), 'ok');
  assert.deepEqual([status('2').status, status('2').decided_at], ['dropped', noon + 1]);
  assert.deepEqual(ids(bookmarkBoard(db).done), [2, 1]);
  assert.equal(updateBookmark(db, '1', 'reopen', {}, noon + 2), 'ok');
  assert.deepEqual([status('1').status, status('1').takeaway.length, status('1').decided_at], ['open', 280, null]);
  assert.deepEqual(ids(bookmarkBoard(db).board), [1, 3]);
  assert.equal(updateBookmark(db, '999', 'drop', {}, noon), 'missing');
  assert.equal(updateBookmark(db, '3', 'delete', {}, noon), 'missing');
  db.close();
});

test('labels filter every section without changing the counts', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(32, 1)), budget, now: noon });
  updateBookmark(db, '32', 'save', { label: 'Hook' }, noon);
  updateBookmark(db, '1', 'save', { label: 'hook' }, noon);
  updateBookmark(db, '20', 'used', { takeaway: 'did it', label: 'Format' }, noon);
  updateBookmark(db, '19', 'drop', { label: 'HOOK' }, noon);
  const view = bookmarkBoard(db, 'hook');
  assert.deepEqual([ids(view.board), ids(view.slipping), ids(view.done)], [[32, 1], [], [19]]);
  assert.deepEqual(view.counts, { board: 30, slipping: 0, done: 2 });
  assert.deepEqual(view.labels, ['Format', 'Hook']);
  assert.equal(view.filter, 'Hook');
  db.close();
});

test('a label that no longer exists shows everything instead of an empty board', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(3, 1)), budget, now: noon });
  updateBookmark(db, '3', 'save', { label: 'Hook' }, noon);
  updateBookmark(db, '3', 'save', { label: 'Idea' }, noon);
  const view = bookmarkBoard(db, 'Hook');
  assert.deepEqual([view.filter, ids(view.board)], ['', [3, 2, 1]]);
  const html = bookmarksPage({ view, connected: true, canPull: true, more: false, pullMills, spend: { today: 0, month: 0, budget: 2000, left: 2000 } });
  assert.match(html, /<a href="\/bookmarks" aria-current="page">All/);
  assert.match(html, /id="b-2"/);
  assert.doesNotMatch(html, /Press Refresh/);
  db.close();
});

const spend = { today: 0, month: 0, budget: 2000, left: 2000 };
const render = (db, options = {}) => bookmarksPage({ view: bookmarkBoard(db, options.label), connected: true, canPull: true,
  more: false, pullMills, spend, ...options });

test('the bookmarks page shows the board, the price and escaped post text', async () => {
  const db = store();
  const hostile = { ...bookmark(2), text: '<script>alert(1)</script> &amp; more', imageUrl: 'https://pbs.twimg.com/media/a.jpg' };
  await pullBookmarks(db, { load: page([hostile, bookmark(1)]), budget, now: noon });
  updateBookmark(db, '1', 'save', { takeaway: 'try "this" hook', label: 'Hook' }, noon);
  const html = render(db);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; more/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /up to \$0\.33 · 30 bookmarks/);
  assert.match(html, /<form[^>]+method="post" action="\/bookmarks\/refresh"/);
  assert.match(html, /<form[^>]+method="post" action="\/bookmarks\/2"/);
  assert.match(html, /<img[^>]+src="https:\/\/pbs\.twimg\.com\/media\/a\.jpg"/);
  assert.match(html, /href="https:\/\/x\.com\/ann\/status\/2"/);
  assert.match(html, /try &quot;this&quot; hook/);
  assert.match(html, /href="\/bookmarks\?label=Hook"/);
  assert.match(html, /<a href="\/bookmarks" aria-current="page">All/);
  for (const action of ['save', 'drop', 'used']) assert.match(html, new RegExp(`name="action" value="${action}"`));
  assert.match(render(db, { canPull: false }), /action="\/bookmarks\/refresh">\s*<button class="primary" type="submit" data-pending="Pulling…" disabled/);
  db.close();
});

test('without bookmark permission the page explains the one-time sign-in instead of offering Refresh', () => {
  const db = store();
  const html = render(db, { connected: false });
  assert.match(html, /run <code>npm run connect -- --bookmarks<\/code>/);
  assert.doesNotMatch(html, /\/bookmarks\/refresh/);
  assert.match(render(db), /No bookmarks yet\. Press Refresh to pull your newest 30\./);
  db.close();
});

test('a bookmark with no known author links by post id', async () => {
  const db = store();
  await pullBookmarks(db, { load: page([{ ...bookmark(9), username: null, name: null, createdAt: null }]), budget, now: noon });
  const html = render(db);
  assert.match(html, /Unknown author/);
  assert.match(html, /href="https:\/\/x\.com\/i\/status\/9"/);
  db.close();
});

test('slipping and done appear only when they hold cards, and a waiting page offers Pull 30 more', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(31, 1)), budget, now: noon });
  let html = render(db);
  assert.match(html, /id="slipping"/);
  assert.doesNotMatch(html, /id="done"/);
  assert.doesNotMatch(html, /\/bookmarks\/more/);
  updateBookmark(db, '31', 'used', { takeaway: 'posted it', label: 'Idea' }, noon);
  updateBookmark(db, '30', 'drop', {}, noon);
  html = render(db, { more: true });
  assert.doesNotMatch(html, /id="slipping"/);
  assert.match(html, /id="done"/);
  assert.match(html, /posted it/);
  assert.match(html, /name="action" value="reopen"/);
  assert.match(html, /action="\/bookmarks\/more"/);
  assert.match(render(db, { label: 'Idea' }), /No open bookmarks with this label\./);
  assert.match(render(db, { label: 'Idea' }), /name="filter" value="Idea"/);
  db.close();
});

test('a card asked for its takeaway says so on the card itself', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(3, 1)), budget, now: noon });
  const html = render(db, { needs: '2' });
  assert.equal(html.match(/Write a one-line takeaway first/g).length, 1);
  const card = html.slice(html.indexOf('id="b-2"'), html.indexOf('id="b-1"'));
  assert.match(card, /<p class="bookmark-need" id="need-2" role="alert">Write a one-line takeaway first, then press Used\.<\/p>/);
  assert.match(card, /<textarea id="takeaway-2"[^>]* aria-describedby="need-2" autofocus>/);
  assert.doesNotMatch(render(db), /bookmark-need|autofocus/);
  assert.doesNotMatch(render(db, { needs: '9' }), /bookmark-need|autofocus/);
  db.close();
});

test('after a card leaves, the page returns to the open card that took its place', async () => {
  const db = store();
  await pullBookmarks(db, { load: page(range(4, 1)), budget, now: noon });
  assert.equal(nextOpen(db, '3'), '2');
  assert.equal(nextOpen(db, '1'), '2');
  assert.equal(nextOpen(db, '9'), null);
  updateBookmark(db, '4', 'save', { label: 'Hook' }, noon);
  updateBookmark(db, '2', 'save', { label: 'hook' }, noon);
  assert.equal(nextOpen(db, '4', 'hook'), '2');
  assert.equal(nextOpen(db, '2', 'Hook'), '4');
  updateBookmark(db, '4', 'drop', {}, noon);
  assert.equal(nextOpen(db, '2', 'Hook'), null);
  assert.equal(nextOpen(db, '4'), null);
  db.close();
});

test('the sign-in link asks for bookmark reading on top of the saved permissions', () => {
  assert.deepEqual(connectScopes(['offline.access', 'tweet.write', 'bookmark.read']), ['offline.access', 'tweet.write', 'bookmark.read', 'tweet.read', 'users.read']);
  assert.deepEqual(connectScopes(['tweet.write', 'not a scope', 7], true), ['tweet.write', 'tweet.read', 'users.read', 'offline.access', 'bookmark.read']);
  assert.deepEqual(connectScopes('tweet.write media.write', true), ['tweet.write', 'media.write', 'tweet.read', 'users.read', 'offline.access', 'bookmark.read']);
  assert.deepEqual(connectScopes(undefined, true), ['tweet.read', 'users.read', 'offline.access', 'bookmark.read']);
  const url = new URL(authorizeUrl({ clientId: 'client', redirectUri: 'https://example.com/back', scopes: connectScopes(['tweet.read'], true), state: 's1', challenge: 'c1' }));
  assert.equal(url.origin + url.pathname, 'https://x.com/i/oauth2/authorize');
  assert.deepEqual(Object.fromEntries(url.searchParams), { response_type: 'code', client_id: 'client', redirect_uri: 'https://example.com/back',
    scope: 'tweet.read users.read offline.access bookmark.read', state: 's1', code_challenge: 'c1', code_challenge_method: 'S256' });
});

test('a pasted address is accepted only with the matching state', () => {
  assert.equal(codeFromRedirect(' https://example.com/back?state=s1&code=abc \n', 's1'), 'abc');
  assert.throws(() => codeFromRedirect('https://example.com/back?state=other&code=abc', 's1'), /does not come from this sign-in/);
  assert.throws(() => codeFromRedirect('not an address', 's1'), /does not come from this sign-in/);
  assert.throws(() => codeFromRedirect('https://example.com/back?state=s1&error=access_denied', 's1'), /X did not approve the request\./);
  assert.throws(() => codeFromRedirect('https://example.com/back?state=s1', 's1'), /X did not approve the request\./);
});

test('the approval code is swapped for a token with its permissions listed', async () => {
  let sent;
  const reply = (body, ok = true) => async (url, options) => { sent = { url: String(url), ...options }; return { ok, status: ok ? 200 : 400, json: async () => body }; };
  const input = { code: 'abc', verifier: 'v1', clientId: 'client', clientSecret: 'secret', redirectUri: 'https://example.com/back' };
  const token = await exchangeCode(input, reply({ access_token: 'a', refresh_token: 'r', expires_in: 7200, scope: 'tweet.read bookmark.read' }), 1000);
  assert.deepEqual(token, { access_token: 'a', refresh_token: 'r', expires_at: 7_201_000, scopes: ['tweet.read', 'bookmark.read'] });
  assert.equal(sent.url, 'https://api.x.com/2/oauth2/token');
  assert.deepEqual(Object.fromEntries(sent.body), { grant_type: 'authorization_code', code: 'abc', redirect_uri: 'https://example.com/back', code_verifier: 'v1', client_id: 'client' });
  assert.equal(sent.headers.Authorization, 'Basic ' + Buffer.from('client:secret').toString('base64'));
  await exchangeCode({ ...input, clientSecret: undefined }, reply({ access_token: 'a', expires_in: 60, scope: '' }), 0);
  assert.equal(sent.headers.Authorization, undefined);
  await assert.rejects(exchangeCode(input, reply({}, false)), /X did not accept the approval \(HTTP 400\)/);
  await assert.rejects(exchangeCode(input, reply({ expires_in: 60 })), /incomplete/);
});

test('a callback on this machine is recognised, any other address is not', () => {
  assert.deepEqual(localCallback('http://127.0.0.1:3000/callback'), { host: '127.0.0.1', port: 3000, path: '/callback' });
  assert.deepEqual(localCallback('http://localhost:8787/x/back'), { host: 'localhost', port: 8787, path: '/x/back' });
  assert.equal(localCallback('https://example.com/back'), null);
  assert.equal(localCallback('https://127.0.0.1:3000/callback'), null);
  assert.equal(localCallback(undefined), null);
});

test('the sign-in catches the address X sends the browser to, with nothing to copy', async () => {
  const listener = await listenForCallback({ host: '127.0.0.1', port: 0, path: '/callback' });
  try {
    const stray = await fetch(`http://127.0.0.1:${listener.port}/favicon.ico`);
    assert.equal(stray.status, 404);
    const response = await fetch(`http://127.0.0.1:${listener.port}/callback?state=s1&code=secret-code`);
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /go back to the terminal/);
    assert.doesNotMatch(body, /secret-code/);
    const address = await listener.address;
    assert.equal(codeFromRedirect(address, 's1'), 'secret-code');
  } finally { listener.close(); }
});

test('waiting for the approval gives up instead of hanging forever', async () => {
  const listener = await listenForCallback({ host: '127.0.0.1', port: 0, path: '/callback' }, { timeoutMs: 20 });
  await assert.rejects(listener.address, /No approval arrived/);
});

test('a callback port that is already taken is reported, not waited on', async () => {
  const first = await listenForCallback({ host: '127.0.0.1', port: 0, path: '/callback' });
  try { await assert.rejects(listenForCallback({ host: '127.0.0.1', port: first.port, path: '/callback' }), { code: 'EADDRINUSE' }); }
  finally { first.close(); }
});

test('X naming the media permission "media" in its answer still counts as media.write', async () => {
  const answer = { ok: true, json: async () => ({ access_token: 'a', refresh_token: 'r', expires_in: 7200, scope: 'tweet.read media bookmark.read offline.access' }) };
  const token = await exchangeCode({ code: 'c', verifier: 'v', clientId: 'id', redirectUri: 'http://127.0.0.1:3000/callback' }, async () => answer, 1000);
  assert.deepEqual(token.scopes, ['tweet.read', 'media.write', 'bookmark.read', 'offline.access']);
});

test('a sign-in file can be read and used from any path', async () => {
  const { mkdtemp, writeFile: write } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { ownCredentials, savedScopes } = await import('../src/activity.js');
  const file = join(await mkdtemp(join(tmpdir(), 'bm-')), 'signin.json');
  assert.deepEqual(await savedScopes(file), []);
  await write(file, JSON.stringify({ access_token: 'reader', refresh_token: 'r', expires_at: Date.now() + 3_600_000,
    scopes: ['tweet.read', 'users.read', 'bookmark.read', 'offline.access'], user_id: process.env.X_SELF_USER_ID || '42' }));
  assert.ok((await savedScopes(file)).includes('bookmark.read'));
  assert.equal((await ownCredentials(file)).access_token, 'reader');
});
