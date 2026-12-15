import { acquireScanLease, postReadsUsed, refundPostReads, reservePostReads, transaction } from './store.js';
import { introCandidate, networkingQuery, replyCandidate } from './x.js';

const hour = 3600_000;
const maxPages = 2;
const maxPageSize = 25;
const minPageSize = 10;
// The most one press of a scan button can read: two pages, or one page for each of the two searches.
export const maxScanReads = maxPages * maxPageSize;
const timestamp = (time) => new Date(Math.floor(time / 1000) * 1000).toISOString().replace('.000Z', 'Z');

function searchCursor(db, { threadId, verifiedOnly, now, networking }) {
  if (threadId) {
    const key = [threadId, Number(verifiedOnly)];
    const state = db.prepare('SELECT start, end, token FROM reply_cursors WHERE thread_id = ? AND verified_only = ?').get(...key);
    const statement = db.prepare(`INSERT INTO reply_cursors (thread_id, verified_only, start, end, token, searched_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(thread_id, verified_only) DO UPDATE SET start = excluded.start, end = excluded.end, token = excluded.token, searched_at = excluded.searched_at`);
    return { state, save: (start, end, token) => statement.run(...key, start, end, token, new Date(now).toISOString()) };
  }
  const table = networking ? 'networking_cursor' : verifiedOnly ? 'verified_cursor' : 'cursor';
  const id = networking ? Number(verifiedOnly) : 1;
  const state = db.prepare(`SELECT start, end, token FROM ${table} WHERE id = ?`).get(id);
  const statement = db.prepare(`INSERT INTO ${table} VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET start = excluded.start, end = excluded.end, token = excluded.token`);
  return { state, save: (start, end, token) => statement.run(id, start, end, token) };
}

function candidateWriter(db, threadId) {
  if (!threadId) {
    const insert = db.prepare(`INSERT INTO candidates (author_id, post_id, text, created_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(author_id) DO UPDATE SET post_id = excluded.post_id, text = excluded.text, created_at = excluded.created_at, source = 'intro'
      WHERE candidates.status = 'pending' AND candidates.source = 'reply'`);
    return ({ authorId, postId, text, createdAt }) => insert.run(authorId, postId, text, createdAt).changes;
  }
  const rememberAuthor = db.prepare(`INSERT INTO candidates (author_id, post_id, text, created_at, source)
    VALUES (?, ?, ?, ?, 'reply') ON CONFLICT DO NOTHING`);
  const insertReply = db.prepare(`INSERT INTO thread_replies (thread_id, author_id, post_id, text, created_at)
    SELECT ?, author_id, ?, ?, ? FROM candidates WHERE author_id = ? AND status = 'pending'
    ON CONFLICT DO NOTHING`);
  return ({ authorId, postId, text, createdAt }) => {
    rememberAuthor.run(authorId, postId, text, createdAt);
    return insertReply.run(threadId, postId, text, createdAt, authorId).changes;
  };
}

export async function scan(db, fetchPage, options = {}) {
  const now = (options.clock ?? Date.now)();
  const lease = acquireScanLease(db, now);
  if (!lease) return { status: 'busy', received: 0, matched: 0, queued: 0 };
  try {
    if (options.threadId) return await scanWindow(db, fetchPage, options, now, lease, false, maxPages);
    const intro = await scanWindow(db, fetchPage, options, now, lease, false, 1);
    if (intro.status === 'budget_exhausted' || intro.status === 'busy') return intro;
    const network = await scanWindow(db, fetchPage, options, now, lease, true, 1);
    const statuses = [intro.status, network.status];
    const status = ['busy', 'budget_exhausted', 'pending', 'complete'].find(s => statuses.includes(s)) ?? 'caught_up';
    return { status, received: intro.received + network.received, matched: intro.matched + network.matched,
      queued: intro.queued + network.queued };
  } finally {
    lease.release();
  }
}

async function scanWindow(db, fetchPage, { dailyLimit = 100, selfId, verifiedOnly = false, threadId, clock = Date.now },
  now, lease, networking, pageLimit) {
  let received = 0;
  let matched = 0;
  let queued = 0;
  const result = (status) => ({ status, received, matched, queued });
  const cutoff = now - 60_000;
  const floor = timestamp(threadId ? now - 7 * 24 * hour + 120_000 : cutoff - 6 * 24 * hour);
  const { state, save: saveWindow } = searchCursor(db, { threadId, verifiedOnly, now, networking });
  // X returns the newest posts of a window first. A window whose end is more than an hour old would
  // keep serving old posts, so it is left behind: a half-read one continues from its end, an unread one
  // from its start, and both run up to now.
  const old = !threadId && state?.end && state.end < timestamp(cutoff - hour);
  const resume = old ? (state.token ? state.end : state.start) : null;
  const window = !state ? { start: threadId ? floor : timestamp(cutoff - hour), end: timestamp(cutoff) }
    : old ? { start: resume < floor ? floor : resume, end: timestamp(cutoff) }
    : state.start < floor ? { start: floor, end: timestamp(cutoff) }
    : { start: state.start, end: state.end ?? timestamp(cutoff), token: state.token };
  if (window.start >= window.end) return result('caught_up');

  const toCandidate = threadId ? replyCandidate : introCandidate;
  const addCandidate = candidateWriter(db, threadId);
  const rememberVerified = db.prepare('INSERT OR IGNORE INTO verified_authors (author_id) VALUES (?)');
  for (let index = 0; index < pageLimit; index++) {
    const day = new Date(clock()).toISOString().slice(0, 10);
    const limit = typeof dailyLimit === 'function' ? dailyLimit(day) : dailyLimit;
    const pageSize = transaction(db, () => {
      if (!lease.owns()) return 0;
      const used = postReadsUsed(db, day);
      const size = Math.min(maxPageSize, limit - used);
      if (size < minPageSize) return 0;
      // Reserve the largest possible response until X confirms how many posts it returned.
      reservePostReads(db, day, size);
      saveWindow(window.start, window.end, window.token ?? null);
      return size;
    });
    if (!pageSize) return result('budget_exhausted');

    let page;
    try {
      page = await fetchPage({ ...window, verifiedOnly, threadId, searchQuery: networking ? networkingQuery : undefined }, pageSize);
    } catch (error) {
      // An HTTP error from X returned no posts, so nothing was charged. A lost response keeps its reservation.
      if (error.status) refundPostReads(db, day, pageSize);
      if (window.token && error.status === 400) {
        transaction(db, () => {
          if (lease.owns()) saveWindow(window.start, window.end, null);
        });
      }
      throw error;
    }
    received += page.posts.length;
    const saved = transaction(db, () => {
      if (!lease.owns()) return null;
      refundPostReads(db, day, pageSize - page.posts.length);
      let count = 0;
      for (const post of page.posts) {
        const candidate = toCandidate(post, selfId);
        if (!candidate) continue;
        matched++;
        if (verifiedOnly) rememberVerified.run(candidate.authorId);
        count += addCandidate(candidate);
      }
      if (page.nextToken) saveWindow(window.start, window.end, page.nextToken);
      else saveWindow(window.end, null, null);
      return count;
    });
    if (saved === null) return result('busy');
    queued += saved;
    if (!page.nextToken) return result('complete');
    window.token = page.nextToken;
  }
  return result('pending');
}
