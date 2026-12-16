import { openAccountActivity, sampleAccountActivity } from './account-activity.js';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { recordSpend } from './spend.js';
import { transaction } from './store.js';
import { fetchAccountPosts, fetchMetricPosts } from './x.js';

export const interval = 600_000;
const windowSize = 30;
export const observationPeriod = 288 * interval;
export const slotAt = (time, phase = 0) => Math.floor((time - phase) / interval);
export function activityPhase(db, now) {
  const first = db.prepare('SELECT sampled FROM activity_runs ORDER BY slot LIMIT 1').get();
  return (first?.sampled ?? now) % interval;
}
export const tokenPath = process.env.ACTIVITY_OAUTH_PATH || 'data/x-articles.oauth.json';

export function openActivityStore(db) {
  openAccountActivity(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS activity_runs (
      slot INTEGER PRIMARY KEY, sampled INTEGER NOT NULL, status TEXT NOT NULL, error TEXT
    );
    CREATE TABLE IF NOT EXISTS activity_posts (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, created TEXT NOT NULL, active INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS activity_samples (
      post TEXT NOT NULL, slot INTEGER NOT NULL, sampled INTEGER NOT NULL, impressions INTEGER,
      likes INTEGER, replies INTEGER, reposts INTEGER, quotes INTEGER, bookmarks INTEGER,
      PRIMARY KEY(post, slot)
    );
    CREATE INDEX IF NOT EXISTS activity_sample_slot ON activity_samples(slot);
    CREATE INDEX IF NOT EXISTS activity_sample_age ON activity_samples(post, sampled);
  `);
  if (!db.prepare('PRAGMA table_info(activity_posts)').all().some(col => col.name === 'track_until')) {
    transaction(db, () => {
      db.exec(`ALTER TABLE activity_posts ADD COLUMN track_until INTEGER NOT NULL DEFAULT 0;
        UPDATE activity_posts SET track_until = COALESCE(
          (SELECT MIN(sampled) FROM activity_samples WHERE post=activity_posts.id) + ${observationPeriod}, 0);`);
    });
  }
}

// What the saved sign-in is allowed to do. Reads the file only, so a page view never calls X.
export async function savedScopes(path = tokenPath) {
  try {
    const { scopes } = JSON.parse(await readFile(path, 'utf8'));
    return Array.isArray(scopes) ? scopes : [];
  } catch { return []; }
}

export async function ownCredentials(path = tokenPath) {
  let auth;
  try { auth = JSON.parse(await readFile(path, 'utf8')); }
  catch { throw new Error('Connect your X user account to start tracking.'); }
  if (!/^\d{1,20}$/.test(auth.user_id) || (process.env.X_SELF_USER_ID && auth.user_id !== process.env.X_SELF_USER_ID)) {
    throw new Error('The saved X account does not match the scout account.');
  }
  if (auth.access_token && auth.expires_at > Date.now() + 60_000) return auth;
  const client = process.env.X_CLIENT_ID;
  if (!auth.refresh_token || !client) throw new Error('Reconnect the X user account to renew tracking access.');
  const form = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: auth.refresh_token, client_id: client });
  const headers = {};
  if (process.env.X_CLIENT_SECRET) headers.Authorization = 'Basic ' + Buffer.from(client + ':' + process.env.X_CLIENT_SECRET).toString('base64');
  const response = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST', headers, body: form, signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('X could not renew the user token (HTTP ' + response.status + ').');
  const data = await response.json();
  if (!data.access_token || !(data.expires_in > 0)) throw new Error('X returned an incomplete token renewal.');
  const renewed = { ...auth, access_token: data.access_token, refresh_token: data.refresh_token || auth.refresh_token,
    expires_at: Date.now() + Number(data.expires_in) * 1000 };
  const temp = path + '.' + randomUUID() + '.tmp';
  await writeFile(temp, JSON.stringify(renewed), { mode: 0o600, flag: 'wx' });
  await rename(temp, path);
  return renewed;
}

export async function fetchActivityPosts() {
  const auth = await ownCredentials();
  const posts = new Map();
  const seen = new Set();
  let nextToken;
  do {
    const page = await fetchAccountPosts(auth.access_token, { accountId: auth.user_id, size: Math.max(5, windowSize - posts.size),
      nextToken, fields: 'article,author_id,created_at,public_metrics,note_tweet', strict: true });
    for (const post of page.posts) {
      if (post.author_id !== auth.user_id || !/^\d{1,20}$/.test(post.id) || !post.created_at || !post.public_metrics) {
        throw new Error('X returned incomplete post data.');
      }
      posts.set(post.id, post);
    }
    nextToken = page.nextToken;
    if (nextToken && (seen.has(nextToken) || seen.size >= 100)) throw new Error('X could not finish paging through the timeline.');
    seen.add(nextToken);
  } while (nextToken && posts.size < windowSize);
  return [...posts.values()].sort((a,b) => b.created_at.localeCompare(a.created_at)).slice(0, windowSize);
}

async function lookupRetained(ids) {
  const auth = await ownCredentials();
  return fetchMetricPosts(auth.access_token, ids);
}

export async function sampleActivity(db, load = fetchActivityPosts, now = Date.now(), lookup = lookupRetained) {
  const slot = slotAt(now, activityPhase(db, now));
  if (!db.prepare("INSERT OR IGNORE INTO activity_runs VALUES (?, ?, 'running', NULL)").run(slot, now).changes) return;
  try {
    const posts = await load();
    const currentIds = new Set(posts.map(post => post.id));
    const retainedIds = db.prepare('SELECT id FROM activity_posts WHERE track_until > ?')
      .all(now - interval).map(row => row.id).filter(id => !currentIds.has(id));
    const retained = [];
    const unavailable = [];
    let warning = null;
    for (let start = 0; start < retainedIds.length; start += 100) {
      const ids = retainedIds.slice(start, start + 100);
      try {
        const batch = await lookup(ids);
        if (batch.some(post => !post.public_metrics)) throw new Error('Missing public counters.');
        retained.push(...batch);
        const returned = new Set(batch.map(post => post.id));
        unavailable.push(...ids.filter(id => !returned.has(id)));
      } catch (error) {
        warning = 'Retained post lookup incomplete: ' + error.message;
        break;
      }
    }
    transaction(db, () => {
      // X charges a post once per UTC day, so only the day's first sample of each post costs anything.
      const sampledToday = db.prepare('SELECT 1 FROM activity_samples WHERE post = ? AND sampled >= ? LIMIT 1');
      const fresh = (list) => list.filter(post => !sampledToday.get(post.id, Math.floor(now / 86_400_000) * 86_400_000)).length;
      recordSpend(db, 'tracker', 'owned', fresh(posts), now);
      recordSpend(db, 'tracker', 'post', fresh(retained), now);
      db.exec('UPDATE activity_posts SET active = 0 WHERE active = 1');
      const save = db.prepare(`INSERT INTO activity_posts (id,title,kind,created,active,track_until) VALUES (?, ?, ?, ?, 1, ?)
        ON CONFLICT(id) DO UPDATE SET title=excluded.title, kind=excluded.kind, active=1`);
      const sample = db.prepare('INSERT INTO activity_samples VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const post of posts) {
        save.run(post.id, post.article?.title || post.note_tweet?.text || post.text, post.article ? 'Article' : 'Post', post.created_at, now + observationPeriod);
      }
      for (const id of unavailable) db.prepare('UPDATE activity_posts SET track_until=0 WHERE id=?').run(id);
      for (const post of [...posts, ...retained]) {
        const metrics = post.public_metrics;
        const values = ['impression_count','like_count','reply_count','retweet_count','quote_count','bookmark_count']
          .map(key => Number.isSafeInteger(metrics[key]) && metrics[key] >= 0 ? metrics[key] : null);
        sample.run(post.id, slot, now, ...values);
      }
      db.prepare("UPDATE activity_runs SET status='ok', error=? WHERE slot=?").run(warning, slot);
    });
  } catch (error) {
    db.prepare("UPDATE activity_runs SET status='failed', error=? WHERE slot=?").run(error.message, slot);
  }
}

// Each change belongs to its ending slot. A missing baseline, clock gap or counter correction is unknown.
export function activityDeltas(samples, metric = 'impressions') {
  const deltas = new Map();
  for (let i = 1; i < samples.length; i++) {
    const before = samples[i - 1], after = samples[i];
    const elapsed = after.sampled - before.sampled;
    if (after.slot === before.slot + 1 && elapsed >= interval / 2 && elapsed <= interval * 1.5 &&
        Number.isFinite(before[metric]) && Number.isFinite(after[metric]) && after[metric] >= before[metric]) {
      deltas.set(after.slot, after[metric] - before[metric]);
    }
  }
  return deltas;
}

export function bucket(deltas, end, size) {
  let sum = 0, count = 0;
  for (let slot = end - size + 1; slot <= end; slot++) {
    if (deltas.has(slot)) { sum += deltas.get(slot); count++; }
  }
  return { sum, count, size, end };
}

export const refreshAccountSnapshot = (db, depth) => sampleAccountActivity(db, ownCredentials, Date.now(), undefined, depth);

export function startActivity(db) {
  let job, timer, stopped = false;
  function tick() {
    job = sampleActivity(db).catch(error => console.error('Activity tracker:', error.message)).finally(() => {
      if (!stopped) {
        const now = Date.now();
        const phase = activityPhase(db, now);
        const next = (slotAt(now, phase) + 1) * interval + phase;
        timer = setTimeout(tick, next - now + 100);
      }
    });
  }
  if (process.env.ACTIVITY_ENABLED === 'true') tick();
  return () => { stopped = true; clearTimeout(timer); return job; };
}
