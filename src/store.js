import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS cursor (
      id INTEGER PRIMARY KEY CHECK(id = 1), start TEXT NOT NULL, end TEXT, token TEXT
    );
    CREATE TABLE IF NOT EXISTS verified_cursor (
      id INTEGER PRIMARY KEY CHECK(id = 1), start TEXT NOT NULL, end TEXT, token TEXT
    );
    CREATE TABLE IF NOT EXISTS networking_cursor (
      id INTEGER PRIMARY KEY, start TEXT NOT NULL, end TEXT, token TEXT
    );
    CREATE TABLE IF NOT EXISTS budget (day TEXT PRIMARY KEY, reserved INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lease (id INTEGER PRIMARY KEY CHECK(id = 1), owner TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS candidates (
      author_id TEXT PRIMARY KEY, post_id TEXT NOT NULL UNIQUE,
      text TEXT NOT NULL, created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'done', 'skipped')),
      source TEXT NOT NULL DEFAULT 'intro' CHECK(source IN ('intro', 'reply'))
    );
    CREATE TABLE IF NOT EXISTS verified_authors (author_id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS reply_cursors (
      thread_id TEXT NOT NULL, verified_only INTEGER NOT NULL,
      start TEXT NOT NULL, end TEXT, token TEXT, searched_at TEXT NOT NULL,
      PRIMARY KEY (thread_id, verified_only)
    );
    CREATE TABLE IF NOT EXISTS thread_replies (
      thread_id TEXT NOT NULL, author_id TEXT NOT NULL, post_id TEXT NOT NULL UNIQUE,
      text TEXT NOT NULL, created_at TEXT NOT NULL,
      PRIMARY KEY (thread_id, author_id)
    );
  `);
  if (!hasCandidateSource(db)) {
    transaction(db, () => {
      if (!hasCandidateSource(db)) db.exec("ALTER TABLE candidates ADD COLUMN source TEXT NOT NULL DEFAULT 'intro' CHECK(source IN ('intro', 'reply'))");
    });
  }
  return db;
}

function hasCandidateSource(db) {
  return db.prepare("SELECT 1 FROM pragma_table_info('candidates') WHERE name = 'source'").get();
}

export function pendingCandidates(db, limit = -1) {
  return db.prepare(`
    SELECT candidates.*, verified_authors.author_id IS NOT NULL AS verified
    FROM candidates LEFT JOIN verified_authors USING (author_id)
    WHERE source = 'intro' AND status = 'pending' ORDER BY created_at DESC, post_id DESC LIMIT ?
  `).all(limit);
}

export function pendingReplies(db, threadId) {
  return db.prepare(`
    SELECT thread_replies.*, verified_authors.author_id IS NOT NULL AS verified
    FROM thread_replies JOIN candidates USING (author_id) LEFT JOIN verified_authors USING (author_id)
    WHERE thread_id = ? AND status = 'pending' ORDER BY thread_replies.created_at DESC, thread_replies.post_id DESC
  `).all(threadId);
}

export function recentThreads(db) {
  return db.prepare(`
    SELECT thread_id, max(searched_at) AS searched_at FROM reply_cursors
    GROUP BY thread_id ORDER BY searched_at DESC LIMIT 10
  `).all();
}

export function closeCandidate(db, postId, status, threadId) {
  if (threadId) {
    return db.prepare(`
      UPDATE candidates SET status = ? WHERE status = 'pending' AND author_id = (
        SELECT author_id FROM thread_replies WHERE thread_id = ? AND post_id = ?
      )
    `).run(status, threadId, postId).changes > 0;
  }
  return db.prepare("UPDATE candidates SET status = ? WHERE post_id = ? AND status = 'pending'").run(status, postId).changes > 0;
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function postReadsUsed(db, day) {
  return db.prepare('SELECT reserved FROM budget WHERE day = ?').get(day)?.reserved ?? 0;
}

export function reservePostReads(db, day, size) {
  db.prepare('INSERT INTO budget VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET reserved = reserved + excluded.reserved').run(day, size);
}

export function refundPostReads(db, day, unused) {
  db.prepare('UPDATE budget SET reserved = reserved - ? WHERE day = ?').run(unused, day);
}

export function acquireScanLease(db, now) {
  const owner = randomUUID();
  const result = db.prepare(`
    INSERT INTO lease VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET owner = excluded.owner, expires = excluded.expires
    WHERE lease.expires <= ?
  `).run(owner, now + 90_000, now);
  if (!result.changes) return null;
  const owns = db.prepare('SELECT 1 FROM lease WHERE id = 1 AND owner = ?');
  const release = db.prepare('DELETE FROM lease WHERE id = 1 AND owner = ?');
  return { owns: () => Boolean(owns.get(owner)), release: () => release.run(owner) };
}
