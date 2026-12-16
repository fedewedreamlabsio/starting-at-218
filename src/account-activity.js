import { openSpendStore, recordSpend } from './spend.js';
import { transaction } from './store.js';
import { fetchAccountPosts } from './x.js';

export function openAccountActivity(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS account_activity_posts (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, created INTEGER NOT NULL,
      impressions INTEGER, observed INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS account_activity_runs (
      sampled INTEGER PRIMARY KEY, status TEXT NOT NULL, error TEXT,
      fetched INTEGER, gained INTEGER, compared INTEGER, previous INTEGER
    );
  `);
  if (!db.prepare("SELECT 1 FROM pragma_table_info('account_activity_runs') WHERE name = 'depth'").get()) {
    db.exec(`ALTER TABLE account_activity_runs ADD COLUMN depth INTEGER;
      ALTER TABLE account_activity_runs ADD COLUMN tail_gained INTEGER;
      ALTER TABLE account_activity_runs ADD COLUMN tail_compared INTEGER;
      ALTER TABLE account_activity_runs ADD COLUMN tail_since INTEGER;`);
  }
  openSpendStore(db);
}

// X returns at most 3,200 timeline items. A quick refresh reads the newest 300, about two days of posting.
export const snapshotDepths = { quick: 300, full: 3200 };

export async function readTimeline(auth, depth = snapshotDepths.full, fetchImpl = fetch) {
  const posts = new Map();
  const tokens = new Set();
  let nextToken;
  do {
    const size = Math.min(100, Math.max(5, depth - posts.size));
    const page = await fetchAccountPosts(auth.access_token, { accountId: auth.user_id, includeReplies: true,
      size, nextToken, fields: 'article,author_id,created_at,in_reply_to_user_id,public_metrics,referenced_tweets', strict: true, allowFieldErrors: true }, fetchImpl);
    for (const post of page.posts) {
      if (post.author_id !== auth.user_id || !/^\d{1,20}$/.test(post.id) || !Number.isFinite(Date.parse(post.created_at))) {
        throw new Error('X returned incomplete account timeline data.');
      }
      posts.set(post.id, post);
      if (posts.size >= depth) break;
    }
    nextToken = page.nextToken;
    if (nextToken && (tokens.has(nextToken) || tokens.size >= 100)) throw new Error('X timeline pagination stalled.');
    tokens.add(nextToken);
  } while (nextToken && posts.size < depth);
  return [...posts.values()];
}

// Runs only when asked. Each item read is one owned read, so the depth is the most a refresh can cost.
export async function sampleAccountActivity(db, credentials, now = Date.now(), load = readTimeline, depth = snapshotDepths.full) {
  const claim = transaction(db, () => {
    const previous = db.prepare("SELECT sampled FROM account_activity_runs WHERE status='ok' ORDER BY sampled DESC LIMIT 1").get()?.sampled;
    if (!db.prepare("INSERT OR IGNORE INTO account_activity_runs(sampled,status) VALUES (?,'running')").run(now).changes) return;
    return { previous };
  });
  if (!claim) return;
  try {
    const posts = await load(await credentials(), depth);
    transaction(db, () => {
      // X charges a post once per UTC day, so a second snapshot the same day only pays for new items.
      const dayStart = Math.floor(now / 86_400_000) * 86_400_000;
      const seenToday = db.prepare('SELECT 1 FROM account_activity_posts WHERE id = ? AND observed >= ?');
      recordSpend(db, 'snapshot', 'owned', posts.filter(post => !seenToday.get(post.id, dayStart)).length, now);
      const prior = db.prepare('SELECT impressions, observed FROM account_activity_posts WHERE id=?');
      const save = db.prepare(`INSERT INTO account_activity_posts VALUES (?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET impressions=COALESCE(excluded.impressions, account_activity_posts.impressions),
          observed=CASE WHEN excluded.impressions IS NULL THEN account_activity_posts.observed ELSE excluded.observed END,
          kind=excluded.kind`);
      let gained = 0, compared = 0, tailGained = 0, tailCompared = 0, tailSince = null;
      for (const post of posts) {
        const created = Date.parse(post.created_at);
        const metrics = post.public_metrics?.impression_count;
        const impressions = Number.isSafeInteger(metrics) && metrics >= 0 ? metrics : null;
        const refs = post.referenced_tweets ?? [];
        const kind = post.in_reply_to_user_id || refs.some(ref => ref.type === 'replied_to') ? 'Reply'
          : post.article ? 'Article' : refs.some(ref => ref.type === 'quoted') ? 'Quote' : 'Post';
        const before = prior.get(post.id);
        const baseline = before && before.observed === claim.previous ? before.impressions
          : claim.previous != null && created >= claim.previous ? 0 : null;
        if (baseline != null && impressions != null && impressions >= baseline) {
          gained += impressions - baseline;
          compared++;
        } else if (before && before.observed !== claim.previous && before.impressions != null && impressions >= before.impressions) {
          // Last read by an earlier refresh that the previous one skipped: its gain covers a longer stretch, so it is kept apart.
          tailGained += impressions - before.impressions;
          tailCompared++;
          tailSince = Math.min(tailSince ?? before.observed, before.observed);
        }
        save.run(post.id, kind, created, impressions, now);
      }
      db.prepare(`UPDATE account_activity_runs SET status='ok',fetched=?,gained=?,compared=?,previous=?,
        depth=?,tail_gained=?,tail_compared=?,tail_since=? WHERE sampled=?`)
        .run(posts.length, compared ? gained : null, compared, claim.previous ?? null, depth, tailGained, tailCompared, tailSince, now);
    });
  } catch (error) {
    db.prepare("UPDATE account_activity_runs SET status='failed',error=? WHERE sampled=?").run(error.message,now);
  }
}
