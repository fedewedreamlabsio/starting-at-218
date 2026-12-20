import { readFileSync } from 'node:fs';
import { acquireScanLease, postReadsUsed, refundPostReads, reservePostReads, transaction } from './store.js';
import { analyzeHooks, day, dayOneMin, dayOneMax } from './hook-patterns.js';
import { hookPostFields } from './x.js';

const cohortsByList = new Map([
  ['seo', 'seo'],
  ['hyperscalers', 'hyperscalers'],
]);
const groupSize = 18;
const pageSize = 25;
const numericId = /^\d{1,20}$/;
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

export const hookCohorts = { builders: 'AI & indie builders', seo: 'SEO & AEO', hyperscalers: 'Hyperscalers' };

export function readHookCohort(path = process.env.HOOK_COHORT_PATH || 'data/hook-cohort.json') {
  const cohorts = Object.fromEntries(Object.keys(hookCohorts).map((key) => [key, new Map()]));
  try {
    const snapshot = JSON.parse(readFileSync(path, 'utf8'));
    for (const { id, username, listIds } of snapshot.accounts) {
      if (typeof id !== 'string' || !numericId.test(id) || !/^[a-z0-9_]{1,15}$/i.test(username) || !Array.isArray(listIds)) continue;
      for (const listId of listIds) cohorts[cohortsByList.get(listId) ?? 'builders'].set(id, username);
    }
    return cohorts;
  } catch (error) {
    if (error.code === 'ENOENT') return cohorts;
    throw new Error('The saved Hook Scout cohort could not be read.', { cause: error });
  }
}

export function openHookStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS hook_posts (
      id TEXT PRIMARY KEY, author_id TEXT NOT NULL, published_at INTEGER NOT NULL,
      text TEXT NOT NULL, format TEXT NOT NULL, refresh_attempt_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS hook_posts_by_author ON hook_posts(author_id, published_at);
    CREATE TABLE IF NOT EXISTS hook_observations (
      post_id TEXT NOT NULL, observed_at INTEGER NOT NULL, impressions INTEGER NOT NULL,
      reposts INTEGER NOT NULL, replies INTEGER NOT NULL, bookmarks INTEGER NOT NULL,
      PRIMARY KEY (post_id, observed_at)
    );
    CREATE TABLE IF NOT EXISTS hook_cursors (
      query TEXT PRIMARY KEY, start INTEGER NOT NULL, end INTEGER, token TEXT, checked_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS hook_budget (day TEXT PRIMARY KEY, reserved INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS saved_hooks (cohort TEXT NOT NULL, pattern TEXT NOT NULL, PRIMARY KEY (cohort, pattern));
  `);
}

export function hookReadsUsed(db, utcDay) {
  return db.prepare('SELECT reserved FROM hook_budget WHERE day = ?').get(utcDay)?.reserved ?? 0;
}

function readQueries(cohort) {
  const handles = [...new Set([...cohort.values()].map((handle) => handle.toLowerCase()))].sort();
  const queries = [];
  for (let offset = 0; offset < handles.length; offset += groupSize) {
    const authors = handles.slice(offset, offset + groupSize).map((handle) => `from:${handle}`).join(' OR ');
    queries.push(`(${authors}) lang:en -is:retweet -is:reply`);
  }
  return queries;
}

function savePage(db, posts, cohort, observedAt) {
  const addPost = db.prepare('INSERT OR IGNORE INTO hook_posts (id, author_id, published_at, text, format) VALUES (?, ?, ?, ?, ?)');
  const addObservation = db.prepare(`INSERT OR IGNORE INTO hook_observations
    (post_id, observed_at, impressions, reposts, replies, bookmarks) VALUES (?, ?, ?, ?, ?, ?)`);
  let observed = 0;
  let added = 0;
  for (const post of posts) {
    if (typeof post.id !== 'string' || !numericId.test(post.id) || !cohort.has(post.author_id)) continue;
    const text = post.note_tweet?.text ?? post.text;
    const publishedAt = Date.parse(post.created_at);
    const metrics = post.public_metrics;
    if (typeof text !== 'string' || !text.trim() || !Number.isFinite(publishedAt) || publishedAt > observedAt
      || !Number.isSafeInteger(metrics?.impression_count) || metrics.impression_count < 0) continue;
    const references = post.referenced_tweets ?? post.referenced_posts ?? [];
    if (references.some(({ type }) => type === 'retweeted' || type === 'reposted' || type === 'replied_to')) continue;
    const format = references.some(({ type }) => type === 'quoted') ? 'Quote post'
      : post.attachments?.media_keys?.length ? 'Media' : post.attachments?.poll_ids?.length ? 'Poll' : 'Text';
    added += addPost.run(post.id, post.author_id, publishedAt, text, format).changes;
    observed += addObservation.run(post.id, observedAt, metrics.impression_count,
      metrics.retweet_count ?? metrics.repost_count ?? 0, metrics.reply_count ?? 0, metrics.bookmark_count ?? 0).changes;
  }
  return { observed, added };
}

function dueForDayOne(db, cohort, now) {
  return db.prepare(`SELECT id FROM hook_posts p
    WHERE author_id IN (SELECT value FROM json_each(?))
      AND published_at BETWEEN ? AND ?
      AND (refresh_attempt_at IS NULL OR refresh_attempt_at < ?)
      AND NOT EXISTS (SELECT 1 FROM hook_observations o WHERE o.post_id = p.id AND o.observed_at BETWEEN p.published_at + ? AND p.published_at + ?)
    ORDER BY published_at LIMIT ?`).all(JSON.stringify([...cohort.keys()]), now - dayOneMax + 10_000, now - dayOneMin,
    now - 30 * 60_000, dayOneMin, dayOneMax, pageSize).map(({ id }) => id);
}

export async function scanHooks(db, cohort, { search, lookup, dailyLimit, hookLimit = Infinity, maxBatchReads = 50, clock = Date.now }) {
  const now = clock();
  const lease = acquireScanLease(db, now);
  const result = { status: lease ? 'complete' : 'busy', received: 0, added: 0, refreshed: 0, hasMore: false };
  if (!lease) return result;

  function reserve(preferred, minimum) {
    const utcDay = new Date(clock()).toISOString().slice(0, 10);
    return transaction(db, () => {
      if (!lease.owns()) return null;
      const size = Math.min(preferred, maxBatchReads - result.received,
        dailyLimit(utcDay) - postReadsUsed(db, utcDay), hookLimit - hookReadsUsed(db, utcDay));
      if (size < minimum) return null;
      reservePostReads(db, utcDay, size);
      db.prepare('INSERT INTO hook_budget VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET reserved = reserved + excluded.reserved').run(utcDay, size);
      return { size, utcDay };
    });
  }

  function refund({ size, utcDay }, count) {
    const unused = size - count;
    refundPostReads(db, utcDay, unused);
    db.prepare('UPDATE hook_budget SET reserved = reserved - ? WHERE day = ?').run(unused, utcDay);
  }

  try {
    const due = dueForDayOne(db, cohort, now);
    const refresh = due.length ? reserve(due.length, 1) : null;
    if (refresh) {
      const ids = due.slice(0, refresh.size);
      const posts = await lookup(ids).catch((error) => {
        if (error.status) refund(refresh, 0);
        throw error;
      });
      const observedAt = clock();
      transaction(db, () => {
        if (!lease.owns()) return;
        refund(refresh, posts.length);
        result.received += posts.length;
        result.refreshed += savePage(db, posts, cohort, observedAt).observed;
        db.prepare('UPDATE hook_posts SET refresh_attempt_at = ? WHERE id IN (SELECT value FROM json_each(?))')
          .run(observedAt, JSON.stringify(ids));
      });
    }

    const getCursor = db.prepare('SELECT start, end, token, checked_at FROM hook_cursors WHERE query = ?');
    const setCursor = db.prepare(`INSERT INTO hook_cursors (query, start, end, token, checked_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(query) DO UPDATE SET start = excluded.start, end = excluded.end, token = excluded.token, checked_at = excluded.checked_at`);
    const groups = readQueries(cohort).map((query) => ({ query, state: getCursor.get(query) }))
      .sort((a, b) => (a.state?.checked_at ?? 0) - (b.state?.checked_at ?? 0));
    const cutoff = Math.floor((now - 60_000) / 1000) * 1000;
    const floor = cutoff - 6 * day;
    for (const { query, state } of groups) {
      const stale = state && state.start < floor;
      const start = stale ? floor : state?.start ?? cutoff - 3 * day;
      const end = (stale ? null : state?.end) ?? cutoff;
      const token = stale ? undefined : state?.token ?? undefined;
      if (start >= end) continue;
      if (maxBatchReads - result.received < 10) {
        result.hasMore = true;
        return result;
      }
      const reservation = reserve(pageSize, 10);
      if (!reservation) {
        result.status = lease.owns() ? 'budget_exhausted' : 'busy';
        return result;
      }
      let page;
      try {
        page = await search({ searchQuery: query, fields: hookPostFields, start: iso(start), end: iso(end), token }, reservation.size);
      } catch (error) {
        // An HTTP error from X returned no posts, so nothing was charged.
        if (error.status) refund(reservation, 0);
        if (token && error.status === 400 && lease.owns()) setCursor.run(query, start, end, null, now);
        throw error;
      }
      transaction(db, () => {
        if (!lease.owns()) return;
        refund(reservation, page.posts.length);
        result.received += page.posts.length;
        result.added += savePage(db, page.posts, cohort, clock()).added;
        result.hasMore ||= Boolean(page.nextToken);
        if (page.nextToken) setCursor.run(query, start, end, page.nextToken, now);
        else setCursor.run(query, end, null, null, now);
      });
    }
    return result;
  } finally {
    lease.release();
  }
}

export function hookReport(db, cohort, now = Date.now()) {
  const rows = db.prepare(`SELECT p.id, p.author_id, p.published_at, p.text, p.format,
      o.observed_at, o.impressions, o.reposts, o.replies, o.bookmarks
    FROM hook_posts p JOIN hook_observations o ON o.post_id = p.id
    WHERE p.author_id IN (SELECT value FROM json_each(?)) AND p.published_at >= ?
    ORDER BY p.id, o.observed_at`).all(JSON.stringify([...cohort.keys()]), now - 67 * day);
  const posts = new Map();
  for (const row of rows) {
    if (!posts.has(row.id)) posts.set(row.id, {
      id: row.id, authorId: row.author_id, username: cohort.get(row.author_id),
      publishedAt: row.published_at, text: row.text, format: row.format, dayOne: null,
    });
    const post = posts.get(row.id);
    const observation = { observedAt: row.observed_at, impressions: row.impressions, reposts: row.reposts, replies: row.replies, bookmarks: row.bookmarks };
    post.latest = observation;
    const age = row.observed_at - row.published_at;
    if (!post.dayOne && age >= dayOneMin && age <= dayOneMax) post.dayOne = observation;
  }
  return analyzeHooks([...posts.values()], now);
}

export function savedHookIds(db, cohort) {
  return new Set(db.prepare('SELECT pattern FROM saved_hooks WHERE cohort = ?').all(cohort).map(({ pattern }) => pattern));
}

export function saveHook(db, cohort, pattern, saved) {
  if (saved) db.prepare('INSERT OR IGNORE INTO saved_hooks VALUES (?, ?)').run(cohort, pattern);
  else db.prepare('DELETE FROM saved_hooks WHERE cohort = ? AND pattern = ?').run(cohort, pattern);
}
