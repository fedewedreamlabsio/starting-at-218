import { acquireScanLease, postReadsUsed, refundPostReads, reservePostReads, transaction } from './store.js';

export const auditDepths = [100, 500, 1000, 2000, 3200];
const validId = /^\d{1,20}$/;
const minPageSize = 5;
const maxPageSize = 100;
const metric = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;

export function openReverseStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS reverse_audits (
      id INTEGER PRIMARY KEY, account_id TEXT NOT NULL, username TEXT NOT NULL,
      include_replies INTEGER NOT NULL, profile TEXT NOT NULL, profile_at INTEGER NOT NULL,
      end_time TEXT NOT NULL, target INTEGER NOT NULL, reads INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ready', note TEXT, exhausted INTEGER NOT NULL DEFAULT 0,
      token TEXT, before_id TEXT, oldest_id TEXT, updated_at INTEGER NOT NULL,
      UNIQUE (account_id, include_replies)
    );
    CREATE TABLE IF NOT EXISTS reverse_posts (
      audit_id INTEGER NOT NULL, post_id TEXT NOT NULL, published_at INTEGER NOT NULL, evidence TEXT NOT NULL,
      PRIMARY KEY (audit_id, post_id)
    );
  `);
}

export function beginReverseAudit(db, profile, target, includeReplies, now = Date.now()) {
  const endTime = new Date(now - 60_000).toISOString();
  // A new collection uses the depth just selected, even if a larger one paused earlier.
  // Keep the paid reads and evidence already collected.
  db.prepare(`INSERT INTO reverse_audits
    (account_id, username, include_replies, profile, profile_at, end_time, target, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(account_id, include_replies) DO UPDATE SET
      username = excluded.username, profile = excluded.profile, profile_at = excluded.profile_at,
      target = max(reverse_audits.reads, excluded.target), updated_at = excluded.updated_at`)
    .run(profile.id, profile.username, Number(includeReplies), JSON.stringify(profile), now, endTime, target, now);
  return db.prepare('SELECT * FROM reverse_audits WHERE account_id = ? AND include_replies = ?').get(profile.id, Number(includeReplies));
}

export function reverseAudit(db, id) {
  return db.prepare('SELECT * FROM reverse_audits WHERE id = ?').get(id);
}

export function recentReverseAudits(db) {
  return db.prepare(`SELECT id, username, include_replies, updated_at,
    (SELECT count(*) FROM reverse_posts WHERE audit_id = a.id) AS posts
    FROM reverse_audits a ORDER BY updated_at DESC LIMIT 20`).all();
}

export function setReverseTarget(db, id, target) {
  db.prepare('UPDATE reverse_audits SET target = max(reads, ?) WHERE id = ?').run(target, id);
}

export function setReverseStatus(db, id, status, note = null, now = Date.now()) {
  db.prepare('UPDATE reverse_audits SET status = ?, note = ?, updated_at = ? WHERE id = ?').run(status, note, now, id);
}

export function reversePosts(db, id) {
  return db.prepare('SELECT evidence FROM reverse_posts WHERE audit_id = ? ORDER BY published_at DESC, post_id DESC')
    .all(id).map(({ evidence }) => JSON.parse(evidence));
}

function timelineEvidence(post, audit, observedAt) {
  if (typeof post?.id !== 'string' || !validId.test(post.id) || post.author_id !== audit.account_id) return null;
  const publishedAt = Date.parse(post.created_at);
  const text = post.note_tweet?.text ?? post.text;
  if (!Number.isFinite(publishedAt) || typeof text !== 'string') return null;
  const references = post.referenced_tweets ?? post.referenced_posts ?? [];
  if (references.some(({ type }) => type === 'retweeted' || type === 'reposted')) return null;
  const kind = references.some(({ type }) => type === 'replied_to') || post.in_reply_to_user_id ? 'Reply'
    : references.some(({ type }) => type === 'quoted') ? 'Quote' : 'Original';
  if (kind === 'Reply' && !audit.include_replies) return null;
  const attachments = post.attachments?.media_keys ?? [];
  const entities = post.note_tweet?.entities ?? post.entities;
  const format = attachments.length ? 'Media' : post.attachments?.poll_ids?.length ? 'Poll'
    : entities?.urls?.some(({ expanded_url }) => expanded_url && !/^(?:https?:\/\/)?(?:x\.com|twitter\.com)\//i.test(expanded_url)) ? 'Link' : 'Text';
  const metrics = post.public_metrics;
  return {
    id: post.id, sourceUrl: `https://x.com/i/status/${post.id}`, publishedAt, observedAt, text, kind, format,
    language: post.lang ?? null, conversationId: post.conversation_id ?? null,
    references, attachments, hashtags: entities?.hashtags?.map(({ tag }) => tag) ?? [],
    impressions: metric(metrics?.impression_count), likes: metric(metrics?.like_count),
    reposts: metric(metrics?.retweet_count ?? metrics?.repost_count), replies: metric(metrics?.reply_count),
    quotes: metric(metrics?.quote_count), bookmarks: metric(metrics?.bookmark_count),
  };
}

function storeTimelinePage(db, audit, page, observedAt) {
  const insert = db.prepare(`INSERT INTO reverse_posts VALUES (?, ?, ?, ?)
    ON CONFLICT(audit_id, post_id) DO NOTHING`);
  let oldest = audit.oldest_id ? BigInt(audit.oldest_id) : null;
  for (const post of page.posts) {
    const evidence = timelineEvidence(post, audit, observedAt);
    if (!evidence) continue;
    const numeric = BigInt(evidence.id);
    if (oldest === null || numeric < oldest) oldest = numeric;
    insert.run(audit.id, evidence.id, evidence.publishedAt, JSON.stringify(evidence));
  }
  db.prepare('UPDATE reverse_audits SET token = ?, oldest_id = ?, exhausted = ?, updated_at = ? WHERE id = ?')
    .run(page.nextToken ?? null, oldest?.toString() ?? null, Number(!page.nextToken), observedAt, audit.id);
}

export async function collectReverseAudit(db, id, { fetchPage, dailyLimit, signal, clock = Date.now }) {
  const finish = (status, note) => setReverseStatus(db, id, status, note, clock());
  let emptyPages = 0;
  finish('collecting');
  for (let pageIndex = 0; pageIndex < 80; pageIndex++) {
    if (signal?.aborted) return finish('paused', 'Collection paused. Your posts and search position are saved.');
    const audit = reverseAudit(db, id);
    if (audit.exhausted) return finish('exhausted', 'Reached the end of the timeline X returned.');
    const remaining = audit.target - audit.reads;
    if (remaining < minPageSize) return finish('target', remaining ? 'Fewer than five reads are left at this depth.' : 'Reached the selected read limit.');
    const utcDay = new Date(clock()).toISOString().slice(0, 10);
    const lease = acquireScanLease(db, clock());
    if (!lease) return finish('paused', 'Another scout is using X. Resume collection when it finishes.');
    try {
      const size = transaction(db, () => {
        const available = Math.min(maxPageSize, remaining, dailyLimit(utcDay) - postReadsUsed(db, utcDay));
        if (available < minPageSize) return 0;
        reservePostReads(db, utcDay, available);
        db.prepare('UPDATE reverse_audits SET reads = reads + ? WHERE id = ?').run(available, id);
        return available;
      });
      if (!size) return finish('budget', 'Today’s X budget is used up. Wait until midnight UTC, then resume.');
      let page;
      try {
        page = await fetchPage({ accountId: audit.account_id, size, nextToken: audit.token, beforeId: audit.before_id,
          endTime: audit.end_time, includeReplies: Boolean(audit.include_replies) });
      } catch (error) {
        if (error.status) {
          // An HTTP error from X returned no posts, so nothing was charged.
          refundPostReads(db, utcDay, size);
          db.prepare('UPDATE reverse_audits SET reads = reads - ? WHERE id = ?').run(size, id);
        }
        if (error.status === 400 && audit.token && audit.oldest_id && audit.oldest_id !== audit.before_id) {
          db.prepare('UPDATE reverse_audits SET before_id = oldest_id, token = NULL WHERE id = ?').run(id);
          continue;
        }
        return finish('error', error.message);
      }
      transaction(db, () => {
        if (!lease.owns()) return;
        const unused = size - page.posts.length;
        refundPostReads(db, utcDay, unused);
        db.prepare('UPDATE reverse_audits SET reads = reads - ? WHERE id = ?').run(unused, id);
        storeTimelinePage(db, audit, page, clock());
      });
      if (!lease.owns()) return finish('paused', 'The scan lock expired. Resume from the saved search position.');
      emptyPages = page.posts.length ? 0 : emptyPages + 1;
      if (emptyPages >= 3 && page.nextToken) return finish('paused', 'X returned three empty pages. The next page is saved.');
    } finally {
      lease.release();
    }
  }
  finish('paused', 'The collection reached its page limit. Resume to continue from the saved search position.');
}
