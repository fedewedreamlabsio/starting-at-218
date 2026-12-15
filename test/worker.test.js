import assert from 'node:assert/strict';
import test from 'node:test';
import { closeCandidate, openStore, pendingCandidates, pendingReplies, recentThreads } from '../src/store.js';
import { scan } from '../src/worker.js';
import { actionLinks, fetchSearchPage, introCandidate, networkingQuery, threadIdFromUrl } from '../src/x.js';

const at = Date.parse('2026-12-06T14:00:00Z');
const post = (id, author, text = 'Hey everyone, I’m an indie hacker building a tool for founders.') => ({
  id, author_id: author, text, created_at: '2026-12-06T13:45:00Z',
});

function store(t) {
  const db = openStore(':memory:');
  t.after(() => db.close());
  return db;
}

test('recognizes introductions from builders and ignores regular mentions and the owner', () => {
  assert.ok(introCandidate(post('1', '11')));
  assert.ok(introCandidate(post('2', '12', 'Quick intro: I co-founded a SaaS for hardware teams.')));
  assert.equal(introCandidate(post('3', '13', 'What a week. I am excited about this developer conference.')), null);
  assert.equal(introCandidate(post('4', '14', 'Quick intro: I like hiking.')), null);
  assert.equal(introCandidate(post('5', '15'), '15'), null);
  assert.ok(introCandidate(post('6', '16', "👋🇮🇳🧩🎞️🤖 hi, I'm a Staff Design Engineer at FOX.")));
  assert.ok(introCandidate(post('7', '17', "First post here. I’m a software developer building tools for musicians.")));
  assert.equal(introCandidate(post('8', '18', "An engineer told me: I’m excited about this release.")), null);
  assert.match(actionLinks('15', '5').reply, /in_reply_to=5$/);
  assert.match(actionLinks('15', '5').follow, /user_id=15$/);
});

test('requests read-only X fields with a fixed date window and token', async () => {
  const window = { start: '2026-12-06T12:59:00Z', end: '2026-12-06T13:59:00Z', token: 'next' };
  const result = await fetchSearchPage('placeholder', window, 25, async (url, request) => {
    assert.equal(url.origin + url.pathname, 'https://api.x.com/2/tweets/search/recent');
    assert.equal(url.searchParams.get('start_time'), window.start);
    assert.equal(url.searchParams.get('end_time'), window.end);
    assert.equal(url.searchParams.get('next_token'), 'next');
    assert.equal(url.searchParams.get('max_results'), '25');
    assert.equal(url.searchParams.get('expansions'), null);
    assert.equal(request.method, undefined);
    assert.equal(request.headers.Authorization, 'Bearer placeholder');
    return Response.json({ data: [post('1', '11')], meta: { result_count: 1, next_token: 'more' } });
  });
  assert.equal(result.posts.length, 1);
  assert.equal(result.nextToken, 'more');
  await fetchSearchPage('placeholder', { ...window, verifiedOnly: true }, 25, async (url) => {
    assert.match(url.searchParams.get('query'), / is:verified$/);
    assert.equal(url.searchParams.has('expansions'), false);
    return Response.json({ meta: { result_count: 0 } });
  });
});

test('resumes a fixed window and adds one review item per author', async (t) => {
  const db = store(t);
  const first = await scan(db, async (window) => {
    if (window.searchQuery) {
      assert.equal(window.searchQuery, networkingQuery);
      return { posts: [post('3', '12', 'Building in public? Let’s connect!')], nextToken: 'network2' };
    }
    assert.equal(window.start, '2026-12-06T12:59:00Z');
    assert.equal(window.end, '2026-12-06T13:59:00Z');
    assert.equal(window.token, undefined);
    return { posts: [post('1', '11'), post('2', '11')], nextToken: 'page2' };
  }, { clock: () => at });
  assert.deepEqual(first, { status: 'pending', received: 3, matched: 3, queued: 2 });
  db.prepare("UPDATE candidates SET status = 'done' WHERE author_id = '11'").run();
  const second = await scan(db, async (window) => {
    assert.equal(window.end, '2026-12-06T13:59:00Z');
    if (window.searchQuery) {
      assert.equal(window.token, 'network2');
      return { posts: [post('30','12','Other developers, lets connect!')] };
    }
    assert.equal(window.token, 'page2');
    return { posts: [post('4', '11'), post('5', '13')] };
  }, { clock: () => at + 900_000 });
  assert.deepEqual(second, { status: 'complete', received: 3, matched: 3, queued: 1 });
  assert.equal(db.prepare("SELECT count(*) AS total FROM candidates WHERE status = 'pending'").get().total, 2);
  assert.equal(db.prepare('SELECT reserved FROM budget').get().reserved, 6);
  assert.equal(db.prepare('SELECT start FROM cursor').get().start, '2026-12-06T13:59:00Z');
});

test('verified scans retain their own cursor, share the budget and upgrade existing candidates', async (t) => {
  const db = store(t);
  await scan(db, async w => ({ posts: w.searchQuery ? [] : [post('1', '11'), post('2', '12')] }), { clock: () => at });
  const broadCursor = db.prepare('SELECT start FROM cursor').get().start;
  const outcome = await scan(db, async (window, size) => {
    assert.equal(window.verifiedOnly, true);
    assert.equal(window.start, '2026-12-06T13:00:00Z');
    assert.equal(size, 10);
    return { posts: [post('3', '11')] };
  }, { clock: () => at + 60_000, verifiedOnly: true, dailyLimit: (day) => day === '2026-12-06' ? 12 : 100 });
  assert.equal(outcome.queued, 0);
  assert.deepEqual(pendingCandidates(db).map((row) => [row.post_id, row.verified]), [['2', 0], ['1', 1]]);
  assert.equal(db.prepare('SELECT start FROM cursor').get().start, broadCursor);
  assert.equal(db.prepare('SELECT start FROM verified_cursor').get().start, '2026-12-06T14:00:00Z');
  assert.equal(db.prepare('SELECT reserved FROM budget').get().reserved, 3);
});

test('extracts a post ID from shared X URLs and searches for direct replies', async () => {
  const threadId = threadIdFromUrl('https://x.com/Alfred_Lin/status/2128503430482419764?a=share&s=20');
  assert.equal(threadId, '2128503430482419764');
  assert.equal(threadIdFromUrl('https://twitter.com/i/web/status/33'), '33');
  assert.equal(threadIdFromUrl('https://x.com.example.org/user/status/33'), null);
  assert.equal(threadIdFromUrl('https://x.com/Alfred_Lin'), null);
  const window = { start: '2026-12-03T14:00:00Z', end: '2026-12-06T14:00:00Z', threadId, verifiedOnly: true };
  await fetchSearchPage('placeholder', window, 25, async (url) => {
    assert.equal(url.searchParams.get('query'), `in_reply_to_tweet_id:${threadId} is:verified`);
    assert.equal(url.searchParams.has('expansions'), false);
    return Response.json({ meta: { result_count: 0 } });
  });
});

test('isolates thread cursors and shares review decisions and read budget across scouts', async (t) => {
  const db = store(t);
  await scan(db, async w => ({ posts: w.searchQuery ? [] : [post('1', '11'), post('2', '12')] }), { clock: () => at });
  assert.equal(closeCandidate(db, '2', 'skipped'), true);
  const settings = { threadId: '44', selfId: '19', verifiedOnly: true, dailyLimit: 50, clock: () => at };
  const a = post('31', '11', 'This mirrors our experience hiring early engineers.');
  const b = post('33', '13', 'We use a work sample and a short paid trial.');
  const results = await scan(db, async (window, size) => {
    assert.equal(window.threadId, '44');
    assert.ok(Date.parse(window.end) - Date.parse(window.start) > 6 * 24 * 3600_000);
    assert.equal(size, 25);
    return { posts: [a, b, post('32', '11'), post('34', '12'), post('35', '19')] };
  }, settings);
  assert.deepEqual(results, { status: 'complete', received: 5, matched: 4, queued: 2 });
  assert.deepEqual(pendingCandidates(db).map((row) => row.post_id), ['1']);
  assert.deepEqual(pendingReplies(db, '44').map((row) => [row.post_id, row.verified]), [['33', 1], ['31', 1]]);
  assert.deepEqual(recentThreads(db).map((row) => row.thread_id), ['44']);

  await scan(db, async (window) => {
    assert.equal(window.verifiedOnly, false);
    assert.equal(window.token, undefined);
    return { posts: [post('36', '16', 'A different view on the same thread.')] };
  }, { ...settings, verifiedOnly: false });
  assert.equal(db.prepare('SELECT count(*) AS total FROM reply_cursors').get().total, 2);

  assert.equal(closeCandidate(db, '31', 'done', '45'), false);
  assert.equal(closeCandidate(db, '31', 'done', '44'), true);
  assert.equal(pendingCandidates(db).length, 0);
  await scan(db, async () => ({ posts: [post('37', '11'), post('38', '13')] }), { ...settings, threadId: '45' });
  assert.deepEqual(pendingReplies(db, '45').map((row) => row.post_id), ['38']);
  await scan(db, async w => ({ posts: w.searchQuery ? [] : [post('4', '13')] }), { clock: () => at + 60_000 });
  assert.deepEqual(pendingCandidates(db).map((row) => row.post_id), ['4']);
  assert.equal(closeCandidate(db, '4', 'done'), true);
  assert.equal(pendingReplies(db, '45').length, 0);
  assert.deepEqual(pendingReplies(db, '44').map((row) => row.post_id), ['36']);
  assert.equal(db.prepare('SELECT reserved FROM budget').get().reserved, 11);
});

test('enforces a shared daily budget and retains the reservation on failed requests', async (t) => {
  const db = store(t);
  const options = { dailyLimit: 25, clock: () => at };
  await assert.rejects(scan(db, async () => {
    assert.equal((await scan(db, () => assert.fail('Overlapping worker called X'), options)).status, 'busy');
    throw new Error('Response lost');
  }, options), /Response lost/);
  assert.equal((await scan(db, () => assert.fail('Failed reservation was refunded'), options)).status, 'budget_exhausted');
  assert.equal(db.prepare('SELECT reserved FROM budget').get().reserved, 25);
  await scan(db, async (window) => {
    // The failed window is read again from its own start, now up to the present.
    if (!window.searchQuery) assert.equal(window.start, '2026-12-06T12:59:00Z');
    assert.equal(window.end, '2026-12-07T13:59:00Z');
    return { posts: [] };
  }, { dailyLimit: 25, clock: () => at + 24 * 3600_000 });
});

test('discovers networking invitations without requiring an introduction, while retaining audience and verification filters', async () => {
  for (const text of [
    "Any founders here? Let's connect!",
    'Devs building in public, lets connect 🤝',
    'SaaS builders: looking to connect with other builders.',
    'Would love to connect with other developers.',
    'Looking to meet cofounders. Let us connect.',
  ]) assert.ok(introCandidate(post('1','11',text)), text);
  for (const text of ['Lets connect!', 'Founders: let’s connect your wallet.', 'Developers: let’s connect the dots.']) {
    assert.equal(introCandidate(post('1','11',text)),null,text);
  }
  await fetchSearchPage('placeholder',{start:'2026-12-06T12:00:00Z',end:'2026-12-06T13:00:00Z',
    verifiedOnly:true, searchQuery:networkingQuery},25,async url=>{
    const q=url.searchParams.get('query');
    for (const term of ['"lets connect"', '"let’s connect"', 'developers', 'lang:en', '-is:reply', 'is:verified']) assert.ok(q.includes(term));
    assert.ok(q.length<=512);
    return Response.json({meta:{result_count:0}});
  });
});

test('a search paused for more than an hour is dropped so the next scan starts from the newest posts', async (t) => {
  const db = store(t);
  const paused = await scan(db, async (window) => ({ posts: [], nextToken: window.searchQuery ? 'network2' : 'page2' }), { clock: () => at });
  assert.equal(paused.status, 'pending');
  const seen = [];
  await scan(db, async (window) => {
    seen.push([window.start, window.end, window.token]);
    return { posts: [] };
  }, { clock: () => at + 3 * 24 * 3600_000 });
  const fresh = ['2026-12-06T13:59:00Z', '2026-12-09T13:59:00Z', undefined];
  assert.deepEqual(seen, [fresh, fresh]);
});

test('a window that was saved but never read is searched again up to now, not up to its old end', async (t) => {
  const db = store(t);
  await assert.rejects(scan(db, async () => { throw new Error('offline'); }, { clock: () => at }), /offline/);
  const seen = [];
  await scan(db, async (window) => {
    seen.push([window.start, window.end, window.token]);
    return { posts: [] };
  }, { clock: () => at + 2 * 3600_000 });
  assert.deepEqual(seen[0], ['2026-12-06T12:59:00Z', '2026-12-06T15:59:00Z', undefined]);
});
