import { readFileSync } from 'node:fs';
import { snapshotDepths } from './account-activity.js';
import { openActivityStore, ownCredentials, refreshAccountSnapshot, savedScopes, startActivity } from './activity.js';
import { activityPage } from './activity-page.js';
import { createServer } from 'node:http';
import { dailyBudget, dbPath, integer, scannerCredentials } from './config.js';
import { reviewPage } from './review-page.js';
import { canSpend, openSpendStore, price, rates, readLimit, spendSummary } from './spend.js';
import { closeCandidate, openStore, pendingCandidates, pendingReplies, postReadsUsed, recentThreads } from './store.js';
import { maxScanReads, scan } from './worker.js';
import { fetchAccountPosts, fetchSearchPage, threadIdFromUrl } from './x.js';

const host = '127.0.0.1';
const port = integer(process.env.REVIEW_PORT, 'REVIEW_PORT', 4330, 1, 65_535);
const origin = `http://${host}:${port}`;
const db = openStore(dbPath);
openActivityStore(db);
let stopActivity;
openSpendStore(db);
const budget = dailyBudget();
const dailyLimit = readLimit(db, budget);
const spend = () => spendSummary(db, budget);
const snapshotRoutes = { '/activity/snapshot': { label: 'Refresh last 300', depth: snapshotDepths.quick },
  '/activity/snapshot/full': { label: 'Refresh all 3,200', depth: snapshotDepths.full } };
const activeAudits = new Map();
const assets = new Map([
  ['/review.css', 'text/css'],
  ['/activity.css', 'text/css'],
  ['/review-client.js', 'text/javascript'],
  ['/workspace.js', 'text/javascript'],
].map(([path, type]) => [path, [type, readFileSync(new URL('.' + path, import.meta.url))]]));
const reviewPolicy = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

function send(response, status, content, type = 'text/plain') {
  const contentType = type.startsWith('text/') || type === 'application/json' ? type + '; charset=utf-8' : type;
  response.writeHead(status, { 'Content-Type': contentType });
  response.end(content);
}

function show(response, { verifiedOnly = true, replies = false, threadId, notice, error, status = 200 } = {}) {
  const day = new Date().toISOString().slice(0, 10);
  const used = postReadsUsed(db, day);
  const rows = threadId ? pendingReplies(db, threadId) : replies ? [] : pendingCandidates(db);
  const threads = replies && !threadId ? recentThreads(db) : [];
  const page = reviewPage({ rows, verifiedOnly, replies, threadId, threads, used, limit: dailyLimit(day),
    scanMills: maxScanReads * rates.post, spend: spend(), notice, error });
  send(response, status, page, 'text/html');
}

function scanNotice({ status, received, matched, queued }) {
  if (status === 'busy') return 'A scan is already running.';
  if (status === 'caught_up') return 'The search is up to date. Try again in a minute.';
  const summary = received === 0 ? 'X returned 0 posts in this search window.'
    : `Read ${received} posts. ${received - matched} filtered out, ${matched - queued} already known, ${queued} added to this queue.`;
  if (status === 'budget_exhausted') return `${received ? summary + ' ' : ''}Today’s X budget is used up. Wait until midnight UTC.`;
  if (status === 'pending') return `${summary} Scan again to continue this search.`;
  return summary;
}

function redirect(response, location, notice) {
  const query = notice ? `?${new URLSearchParams({ notice })}` : '';
  response.writeHead(303, { Location: `${location}${query}` });
  response.end();
}

async function readForm(request) {
  if (request.headers['content-type']?.split(';', 1)[0] !== 'application/x-www-form-urlencoded') return null;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 4096) return null;
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

async function runScan(response, { verifiedOnly, threadId }) {
  const base = threadId ? `/replies/${threadId}` : '';
  const location = verifiedOnly ? base || '/' : `${base}/all`;
  try {
    const { token, selfId } = scannerCredentials();
    const result = await scan(db, (window, size) => fetchSearchPage(token, window, size), { dailyLimit, selfId, verifiedOnly, threadId });
    return redirect(response, location, scanNotice(result));
  } catch (error) {
    return show(response, { verifiedOnly, replies: Boolean(threadId), threadId, error: error.message, status: 502 });
  }
}

async function handle(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', reviewPolicy);
  if (request.headers.host !== `${host}:${port}`) return send(response, 403, 'Use the local review URL.');
  const url = new URL(request.url, origin);
  const path = url.pathname;

  if (request.method === 'GET') {
    const asset = assets.get(path);
    if (asset) return send(response, 200, asset[1], asset[0]);
    const notice = url.searchParams.get('notice')?.slice(0, 200);
    if (path === '/' || path === '/all') return show(response, { verifiedOnly: path === '/', notice });
    const activity = /^\/activity(?:\/(\d{1,20}))?$/.exec(path);
    if (activity) {
      response.setHeader('Content-Security-Policy', reviewPolicy + "; img-src 'self'; font-src 'self'");
      const page = activityPage(db, url.searchParams, activity[1], undefined,
        { spend: spend(), snapshots: Object.entries(snapshotRoutes).map(([action, { label, depth }]) =>
          ({ action, label, mills: depth * rates.owned, can: canSpend(db, budget, depth * rates.owned) })) });
      return page ? send(response, 200, page, 'text/html') : send(response, 404, 'Tracked post not found.');
    }
    const replyView = /^\/replies(?:\/(\d{1,20})(\/all)?)?$/.exec(path);
    if (replyView) return show(response, { replies: true, threadId: replyView[1], verifiedOnly: !replyView[2], notice });
  }

  if (request.method !== 'POST') return send(response, 404, 'Page not found.');
  if (request.headers.origin !== origin) return send(response, 403, 'This action requires the local review page.');

  if (Object.hasOwn(snapshotRoutes, path)) {
    const { depth } = snapshotRoutes[path];
    if (canSpend(db, budget, depth * rates.owned)) await refreshAccountSnapshot(db, depth);
    return redirect(response, '/activity#account');
  }
  if (path === '/replies') {
    const form = await readForm(request);
    const postUrl = form?.get('postUrl');
    const threadId = threadIdFromUrl(postUrl);
    if (!threadId) return show(response, { replies: true, error: 'Enter the full link to an X post.', status: 400 });
    return runScan(response, { threadId, verifiedOnly: form.get('verifiedOnly') === 'on' });
  }

  const action = /^(?:\/replies\/(\d{1,20}))?\/(verified|all)\/(scan|(?:done|skip)\/\d{1,20})$/.exec(path);
  if (!action) return send(response, 404, 'Page not found.');
  const [, threadId, view, operation] = action;
  const verifiedOnly = view === 'verified';
  const base = threadId ? `/replies/${threadId}` : '';
  const location = verifiedOnly ? base || '/' : `${base}/all`;
  if (operation === 'scan') return runScan(response, { verifiedOnly, threadId });

  const [decision, postId] = operation.split('/');
  const updated = closeCandidate(db, postId, decision === 'done' ? 'done' : 'skipped', threadId);
  if (request.headers.accept === 'application/json') {
    const rows = threadId ? pendingReplies(db, threadId) : pendingCandidates(db);
    return send(response, 200, JSON.stringify({ updated, total: rows.length, verified: rows.filter((row) => row.verified).length }), 'application/json');
  }
  return redirect(response, location, updated ? 'Review saved.' : 'This candidate has already been reviewed.');
}

const server = createServer((request, response) => {
  handle(request, response).catch((error) => {
    console.error(error.message);
    send(response, 500, 'The review queue is temporarily unavailable.');
  });
});

server.listen(port, host, () => {
  stopActivity = startActivity(db);
  console.log(`Starting at 218 is ready at ${origin}/`);
});
server.on('close', () => {
  const jobs = [...activeAudits.values()];
  for (const { controller } of jobs) controller.abort();
  void Promise.allSettled([stopActivity?.(), ...jobs.map(({ task }) => task)]).then(() => db.close());
});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
