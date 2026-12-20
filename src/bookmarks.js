import { canSpend, rates, recordSpend } from './spend.js';
import { transaction } from './store.js';

// A working set of the owner's X bookmarks. A pull only adds rows; a card changes when the owner marks it.
export const pullSize = 30;
export const boardSize = 30;
// Worst case for one pull: X may bill each author at the full user rate, not the owned rate.
export const pullMills = pullSize * (rates.owned + rates.user);
const takeawayMax = 280;
const labelMax = 24;
const doneShown = 100;
let pulling = false;

export function openBookmarkStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS bookmarks (
      post_id TEXT PRIMARY KEY, author_id TEXT, username TEXT, name TEXT, text TEXT NOT NULL, created_at TEXT, image_url TEXT,
      pull INTEGER NOT NULL, position INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'used', 'dropped')),
      takeaway TEXT NOT NULL DEFAULT '', label TEXT NOT NULL DEFAULT '', decided_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS bookmark_order ON bookmarks(status, pull DESC, position);
    CREATE TABLE IF NOT EXISTS bookmark_more (
      id INTEGER PRIMARY KEY CHECK(id = 1), token TEXT NOT NULL, pull INTEGER NOT NULL, position INTEGER NOT NULL
    );
  `);
}

// True while X may hold older, unseen bookmarks directly below a pull that was all new.
export const moreWaiting = (db) => Boolean(db.prepare('SELECT 1 FROM bookmark_more').get());

// load(nextToken) returns { posts, users, nextToken } from X. It is called at most once per pull.
export async function pullBookmarks(db, { load, budget, more = false, now = Date.now() }) {
  const idle = (status) => ({ status, received: 0, added: 0 });
  if (pulling) return idle('busy');
  const waiting = more ? db.prepare('SELECT token, pull, position FROM bookmark_more').get() : undefined;
  if (more && !waiting) return idle('no_more');
  if (!canSpend(db, budget, pullMills, now)) return idle('budget');
  pulling = true;
  try {
    let page;
    try { page = await load(waiting?.token); }
    catch (error) {
      // X answered without a usable page and may have billed it: count the full price so the ledger never runs low.
      if (error?.served) transaction(db, () => {
        recordSpend(db, 'bookmarks', 'owned', pullSize, now);
        recordSpend(db, 'bookmarks', 'user', pullSize, now);
      });
      // X refused the saved place itself (not the sign-in or the rate): it will never work again.
      if (more && error?.status >= 400 && error.status < 500 && ![401, 403, 429].includes(error.status)) {
        db.exec('DELETE FROM bookmark_more');
        return idle('expired');
      }
      throw error;
    }
    return transaction(db, () => {
      const first = !db.prepare('SELECT 1 FROM bookmarks LIMIT 1').get();
      const pull = waiting?.pull ?? db.prepare('SELECT COALESCE(MAX(pull), 0) + 1 AS next FROM bookmarks').get().next;
      const start = waiting?.position ?? 0;
      const insert = db.prepare(`INSERT OR IGNORE INTO bookmarks (post_id, author_id, username, name, text, created_at, image_url, pull, position)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      let added = 0;
      page.posts.forEach((post, index) => {
        added += insert.run(post.id, post.authorId, post.username, post.name, post.text, post.createdAt, post.imageUrl, pull, start + index).changes;
      });
      recordSpend(db, 'bookmarks', 'owned', page.posts.length, now);
      recordSpend(db, 'bookmarks', 'user', page.users, now);
      // A page with nothing known on it means older unseen bookmarks may sit right below it.
      // An ordinary refresh that meets known bookmarks leaves an earlier waiting place alone.
      if (!first && page.nextToken && page.posts.length && added === page.posts.length) {
        db.prepare('INSERT OR REPLACE INTO bookmark_more VALUES (1, ?, ?, ?)').run(page.nextToken, pull, start + page.posts.length);
      } else if (more) db.exec('DELETE FROM bookmark_more');
      return { status: 'ok', received: page.posts.length, added };
    });
  } finally {
    pulling = false;
  }
}

export function bookmarkBoard(db, label = '') {
  const open = db.prepare("SELECT * FROM bookmarks WHERE status = 'open' ORDER BY pull DESC, position").all();
  const done = db.prepare("SELECT * FROM bookmarks WHERE status != 'open' ORDER BY decided_at DESC, post_id DESC").all();
  const labels = db.prepare("SELECT DISTINCT label FROM bookmarks WHERE label != '' ORDER BY label COLLATE NOCASE").all().map(row => row.label);
  // A label nothing carries any more shows everything, not an empty page.
  const filter = labels.find(known => known.toLowerCase() === label.toLowerCase()) ?? '';
  const wanted = filter.toLowerCase();
  const match = (rows) => wanted ? rows.filter(row => row.label.toLowerCase() === wanted) : rows;
  const board = open.slice(0, boardSize);
  const slipping = open.slice(boardSize);
  return {
    board: match(board), slipping: match(slipping), done: match(done).slice(0, doneShown),
    labels, filter,
    counts: { board: board.length, slipping: slipping.length, done: done.length },
  };
}

// The open card shown right after this one (or before it, for the last): where the page returns once this card leaves.
export function nextOpen(db, id, label = '') {
  const { board, slipping } = bookmarkBoard(db, label);
  const open = [...board, ...slipping];
  const index = open.findIndex(row => row.post_id === id);
  return index < 0 ? null : (open[index + 1] ?? open[index - 1])?.post_id ?? null;
}

const clean = (value, max) => [...String(value).replace(/\s+/g, ' ').trim()].slice(0, max).join('');

// action: save | used | drop | reopen. Returns 'ok', 'takeaway' (Used needs one) or 'missing'.
export function updateBookmark(db, id, action, { takeaway, label } = {}, now = Date.now()) {
  return transaction(db, () => {
    const row = db.prepare('SELECT takeaway, label FROM bookmarks WHERE post_id = ?').get(id);
    if (!row || !['save', 'used', 'drop', 'reopen'].includes(action)) return 'missing';
    if (action === 'reopen') {
      // A reopened card goes back to the top of the board.
      db.prepare(`UPDATE bookmarks SET status = 'open', decided_at = NULL,
        pull = (SELECT MAX(pull) FROM bookmarks),
        position = (SELECT MIN(position) - 1 FROM bookmarks WHERE pull = (SELECT MAX(pull) FROM bookmarks))
        WHERE post_id = ? AND status != 'open'`).run(id);
      return 'ok';
    }
    const note = takeaway === undefined ? row.takeaway : clean(takeaway, takeawayMax);
    let tag = label === undefined ? row.label : clean(label, labelMax);
    // One spelling per label, so "hook" joins "Hook".
    if (tag) tag = db.prepare('SELECT label FROM bookmarks WHERE label = ? COLLATE NOCASE AND post_id != ? LIMIT 1').get(tag, id)?.label ?? tag;
    if (action === 'used' && !note) {
      db.prepare('UPDATE bookmarks SET label = ? WHERE post_id = ?').run(tag, id);
      return 'takeaway';
    }
    if (action === 'save') db.prepare('UPDATE bookmarks SET takeaway = ?, label = ? WHERE post_id = ?').run(note, tag, id);
    else db.prepare('UPDATE bookmarks SET takeaway = ?, label = ?, status = ?, decided_at = ? WHERE post_id = ?')
      .run(note, tag, action === 'used' ? 'used' : 'dropped', now, id);
    return 'ok';
  });
}
