import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeHooks, day, hookOpening, hookPattern, hour } from '../src/hook-patterns.js';
import { hookReadsUsed, hookReport, openHookStore, savedHookIds, saveHook, scanHooks } from '../src/hook-scout.js';
import { openStore, postReadsUsed, reservePostReads } from '../src/store.js';
import { fetchMetricPosts } from '../src/x.js';

const now = Date.parse('2026-12-06T14:00:00Z');
const utcDay = '2026-12-06';

test('extracts opening lines and ranks patterns on day-one outliers across creators', () => {
  assert.equal(hookOpening('How I built a queue\n\nIt works today https://t.co/short\nRest of post'), 'How I built a queue\nIt works today');
  assert.equal(hookPattern('I gave three assistants the same bug.\nOnly one fixed it.').id, 'firsthand-test');
  assert.equal(hookPattern('I walked the dog.'), null);
  const rows = [];
  for (const authorId of ['1', '2', '3']) {
    for (let index = 0; index < 5; index++) {
      const publishedAt = now - (20 - index) * day;
      const dayOne = { observedAt: publishedAt + day, impressions: 500 };
      rows.push({ id: `${authorId}0${index}`, authorId, publishedAt, dayOne, format: 'Text', latest: dayOne });
    }
    for (let index = 0; index < 4; index++) {
      const publishedAt = now - (5 - index) * day;
      const dayOne = { observedAt: publishedAt + day, impressions: index === 0 ? 2_000 : 3_000 };
      rows.push({ id: `${authorId}1${index}`, authorId, publishedAt, dayOne, format: 'Text', latest: dayOne,
        text: 'I tested this on three projects.\nHere is what changed.' });
    }
  }
  rows.push({ id: '90', authorId: '4', publishedAt: now - 2 * day, dayOne: null,
    latest: { observedAt: now, impressions: 60_000 }, format: 'Media', text: 'I tested the app in production.' });
  const result = analyzeHooks(rows, now);
  assert.equal(result.posts, 13);
  assert.equal(result.scored, 12);
  assert.equal(result.top[0].lift, null);
  const [winner] = result.ranked;
  assert.equal(winner.pattern.id, 'firsthand-test');
  assert.equal(winner.count, 13);
  assert.equal(winner.scored, 12);
  assert.equal(winner.breakouts, 9);
  assert.equal(winner.medianLift, 6);
  assert.equal(new Set(winner.examples.map(({ authorId }) => authorId)).size, 3);
});

test('scan resumes pagination, refreshes due posts, and shares the read budget', async (t) => {
  const db = openStore(':memory:');
  t.after(() => db.close());
  openHookStore(db);
  reservePostReads(db, utcDay, 5);
  const cohort = new Map([['1', 'Alice'], ['2', 'Bob']]);
  const settings = { dailyLimit: () => 40, hookLimit: 30, clock: () => now };
  const original = { id: '21', author_id: '1', created_at: new Date(now - 23 * hour).toISOString(), text: 'I built a tool',
    public_metrics: { impression_count: 21, bookmark_count: 4 } };
  const other = { ...original, id: '22', author_id: '3' };
  const first = await scanHooks(db, cohort, { ...settings, lookup: () => assert.fail('Metrics refreshed too soon'), search: async (window, size) => {
    assert.equal(window.searchQuery, '(from:alice OR from:bob) lang:en -is:retweet -is:reply');
    assert.match(window.fields, /public_metrics/);
    assert.equal(size, 25);
    return { posts: [original, other], nextToken: 'next' };
  } });
  assert.deepEqual(first, { status: 'complete', received: 2, added: 1, refreshed: 0, hasMore: true });
  assert.equal(postReadsUsed(db, utcDay), 7);
  assert.equal(hookReadsUsed(db, utcDay), 2);

  const later = now + 2 * hour;
  const second = await scanHooks(db, cohort, { ...settings, clock: () => later, lookup: async (ids) => {
    assert.deepEqual(ids, ['21']);
    return [{ ...original, public_metrics: { impression_count: 1234 } }];
  }, search: async (window) => {
    assert.equal(window.token, 'next');
    assert.equal(window.end, '2026-12-06T13:59:00Z');
    return { posts: [] };
  } });
  assert.equal(second.refreshed, 1);
  assert.equal(hookReport(db, cohort, later).measured, 1);
  assert.equal(hookReport(db, cohort, later).top[0].dayOne.impressions, 1234);
  assert.equal(postReadsUsed(db, utcDay), 8);
  assert.equal(hookReadsUsed(db, utcDay), 3);

  const exhausted = await scanHooks(db, cohort, { ...settings, dailyLimit: () => 17, clock: () => later,
    lookup: () => assert.fail('Day-one metrics already exist'), search: () => assert.fail('Shared budget exhausted') });
  assert.equal(exhausted.status, 'budget_exhausted');
  saveHook(db, 'builders', 'shipping', true);
  assert.deepEqual([...savedHookIds(db, 'builders')], ['shipping']);
  assert.equal(savedHookIds(db, 'seo').size, 0);
  saveHook(db, 'builders', 'shipping', false);
  assert.equal(savedHookIds(db, 'builders').size, 0);
});

test('metric lookups account for every requested post or known unavailable result', async () => {
  const result = await fetchMetricPosts('placeholder', ['31', '32'], async (url) => {
    assert.equal(url.searchParams.get('ids'), '31,32');
    assert.equal(url.searchParams.has('expansions'), false);
    return Response.json({ data: [{ id: '31' }], errors: [{ resource_id: '32', type: 'https://api.x.com/2/problems/resource-not-found' }] });
  });
  assert.deepEqual(result, [{ id: '31' }]);
  await assert.rejects(fetchMetricPosts('placeholder', ['31', '32'], async () => Response.json({ data: [{ id: '31' }] })), /incomplete metrics/);
});
