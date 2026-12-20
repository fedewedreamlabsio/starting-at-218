import assert from 'node:assert/strict';
import test from 'node:test';
import { day } from '../src/hook-patterns.js';
import { analyzeReverseAudit, reverseEvidence } from '../src/reverse-report.js';
import { beginReverseAudit, collectReverseAudit, openReverseStore, reverseAudit, reversePosts, setReverseTarget } from '../src/reverse-scout.js';
import { openStore, postReadsUsed, reservePostReads } from '../src/store.js';
import { fetchAccountPosts, fetchAccountProfile, profileHandle } from '../src/x.js';

const now = Date.parse('2026-12-07T12:00:00Z');
const profile = { id: '60', username: 'builder', name: 'Builder', public_metrics: { followers_count: 600 } };

function fixturePost(index) {
  return {
    id: String(8000 - index), author_id: profile.id, text: 'I built a small tool for builders.',
    created_at: new Date(now - (index + 1) * 60_000).toISOString(),
    public_metrics: { impression_count: index === 1 ? 6000 : 500, bookmark_count: 4 },
  };
}

function testStore(t) {
  const db = openStore(':memory:');
  t.after(() => db.close());
  openReverseStore(db);
  return db;
}

test('a smaller selection cannot resume a previous large collection past the new depth', async (t) => {
  const db = testStore(t);
  const { id } = beginReverseAudit(db, profile, 1000, false, now);
  let count = 0;
  const run = dailyLimit => collectReverseAudit(db, id, {
    clock: () => now, dailyLimit: () => dailyLimit,
    fetchPage: async ({ size }) => {
      const posts = Array.from({ length: size }, () => fixturePost(count++));
      return { posts, nextToken: String(count) };
    },
  });
  await run(50);
  assert.equal(count, 50);
  const resumed = beginReverseAudit(db, profile, 100, false, now);
  assert.equal(resumed.id, id);
  await run(1000);
  assert.equal(count, 100);
  assert.equal(reversePosts(db, id).length, 100);
  setReverseTarget(db, id, 500);
  await run(150);
  assert.equal(count, 150);
  setReverseTarget(db, id, 100);
  await run(1000);
  assert.equal(count, 150);
  assert.equal(reversePosts(db, id).length, 150);
});

test('parses X profile links and requests public profiles and paginated timelines', async () => {
  assert.equal(profileHandle('https://x.com/Builder?s=20'), 'Builder');
  assert.equal(profileHandle('@builder'), 'builder');
  assert.equal(profileHandle('https://x.com.example.org/builder'), null);
  assert.equal(profileHandle('https://x.com/builder/status/123'), null);
  await fetchAccountProfile('placeholder', 'builder', async (url, request) => {
    assert.equal(url.pathname, '/2/users/by/username/builder');
    assert.match(url.searchParams.get('user.fields'), /public_metrics/);
    assert.equal(request.headers.Authorization, 'Bearer placeholder');
    return Response.json({ data: profile });
  });
  await fetchAccountPosts('placeholder', { accountId: '60', size: 100, includeReplies: true, beforeId: '8000', nextToken: 'next' }, async (url) => {
    assert.equal(url.pathname, '/2/users/60/tweets');
    assert.equal(url.searchParams.get('max_results'), '100');
    assert.equal(url.searchParams.get('exclude'), 'retweets');
    assert.equal(url.searchParams.get('until_id'), '8000');
    assert.equal(url.searchParams.get('pagination_token'), 'next');
    assert.equal(url.searchParams.has('expansions'), false);
    assert.match(url.searchParams.get('tweet.fields'), /note_tweet/);
    return Response.json({ data: [fixturePost(1)], meta: { result_count: 1, next_token: 'another' } });
  });
  await assert.rejects(fetchAccountProfile('placeholder', 'builder', async () =>
    Response.json({ data: { ...profile, protected: true } })), /protected timeline/);
});

test('captures 3,200 posts across two days without rereading pages or exceeding the shared cap', async (t) => {
  const db = testStore(t);
  reservePostReads(db, '2026-12-07', 50);
  const audit = beginReverseAudit(db, profile, 3200, false, now);
  let fetched = 0;
  const fetchPage = async ({ accountId, size, nextToken, endTime }) => {
    assert.equal(accountId, profile.id);
    assert.equal(Number(nextToken ?? 0), fetched);
    assert.equal(endTime, audit.end_time);
    assert.ok(size <= 100);
    const posts = Array.from({ length: size }, (_, index) => fixturePost(fetched + index));
    fetched += size;
    return { posts, nextToken: String(fetched) };
  };
  const limits = { fetchPage, dailyLimit: () => 2000 };
  await collectReverseAudit(db, audit.id, { ...limits, clock: () => now });
  assert.equal(reverseAudit(db, audit.id).status, 'budget');
  assert.equal(reverseAudit(db, audit.id).token, '1950');
  assert.equal(reversePosts(db, audit.id).length, 1950);
  assert.equal(postReadsUsed(db, '2026-12-07'), 2000);

  await collectReverseAudit(db, audit.id, { ...limits, clock: () => now + day });
  const completed = reverseAudit(db, audit.id);
  const posts = reversePosts(db, audit.id);
  assert.equal(completed.status, 'target');
  assert.equal(completed.reads, 3200);
  assert.equal(posts.length, 3200);
  assert.equal(new Set(posts.map(({ id }) => id)).size, 3200);
  assert.equal(postReadsUsed(db, '2026-12-08'), 1250);
  const report = analyzeReverseAudit(completed, posts);
  assert.equal(report.outliers[0].multiple, 12);
  assert.equal(report.patterns[0].label, 'I built it');
  assert.equal(report.top[0].sourceUrl, 'https://x.com/i/status/7999');
  assert.equal(reverseEvidence(completed, posts, report).posts.length, 3200);
});

test('pausing retains completed posts; an expired token falls back to the last saved ID', async (t) => {
  const db = testStore(t);
  const audit = beginReverseAudit(db, profile, 500, true, now);
  const controller = new AbortController();
  const options = { dailyLimit: () => 400, clock: () => now };
  await collectReverseAudit(db, audit.id, { ...options, signal: controller.signal, fetchPage: async () => {
    controller.abort();
    return { posts: [fixturePost(0), fixturePost(1)], nextToken: 'expired' };
  } });
  assert.equal(reverseAudit(db, audit.id).status, 'paused');
  assert.equal(reversePosts(db, audit.id).length, 2);

  await collectReverseAudit(db, audit.id, { ...options, fetchPage: async ({ nextToken, beforeId }) => {
    if (nextToken === 'expired') throw Object.assign(new Error('Invalid token'), { status: 400 });
    assert.equal(beforeId, '7999');
    return { posts: [fixturePost(2)] };
  } });
  assert.equal(reverseAudit(db, audit.id).status, 'exhausted');
  assert.equal(reversePosts(db, audit.id).length, 3);
  // The refused page returned nothing, so only the three posts X delivered count.
  assert.equal(postReadsUsed(db, '2026-12-07'), 3);
});
