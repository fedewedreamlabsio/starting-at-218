import { compareQuestions, questionCheck } from './observations.js';
import { growthPage } from './growth-page.js';
import { breakoutPage } from './tools-page.js';
import { readFileSync } from 'node:fs';
import { snapshotDepths } from './account-activity.js';
import { openActivityStore, ownCredentials, refreshAccountSnapshot, savedScopes, startActivity } from './activity.js';
import { activityPage } from './activity-page.js';
import { bookmarkBoard, moreWaiting, nextOpen, openBookmarkStore, pullBookmarks, pullMills, updateBookmark } from './bookmarks.js';
import { bookmarksPage } from './bookmarks-page.js';
import { createServer } from 'node:http';
import { chartRoute, saveChartRequest } from './chart-review.js';
import { dailyBudget, dbPath, integer, scannerCredentials } from './config.js';
import { hookPatternById } from './hook-patterns.js';
import { hookCohorts, hookReport, openHookStore, readHookCohort, saveHook, savedHookIds, scanHooks } from './hook-scout.js';
import { hooksPage } from './hooks-page.js';
import { reviewPage } from './review-page.js';
import { reverseHome, reverseReportPage } from './reverse-page.js';
import { analyzeReverseAudit, reverseEvidence } from './reverse-report.js';
import { auditDepths, beginReverseAudit, collectReverseAudit, openReverseStore, recentReverseAudits, reverseAudit, reversePosts,
  setReverseStatus, setReverseTarget } from './reverse-scout.js';
import { canSpend, openSpendStore, price, rates, readLimit, recordSpend, spendSummary } from './spend.js';
import { closeCandidate, openStore, pendingCandidates, pendingReplies, postReadsUsed, recentThreads } from './store.js';
import { maxScanReads, scan } from './worker.js';
import { fetchAccountPosts, fetchAccountProfile, fetchBookmarks, fetchMetricPosts, fetchSearchPage, profileHandle, threadIdFromUrl } from './x.js';

const host = '127.0.0.1';
const port = integer(process.env.REVIEW_PORT, 'REVIEW_PORT', 4330, 1, 65_535);
const origin = `http://${host}:${port}`;
const db = openStore(dbPath);
openHookStore(db);
openReverseStore(db);
openActivityStore(db);
openBookmarkStore(db);
let stopActivity;
openSpendStore(db);
const budget = dailyBudget();
const dailyLimit = readLimit(db, budget);
const spend = () => spendSummary(db, budget);
const hookBatchReads = 25;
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

function showHooks(response, { key = 'builders', savedView = false, status = 200, notice, error } = {}) {
  const snapshot = readHookCohort();
  const day = new Date().toISOString().slice(0, 10);
  const cohorts = Object.fromEntries(Object.entries(hookCohorts).map(([id, name]) => [id, { name, count: snapshot[id].size }]));
  const page = hooksPage({ comparison: questionCheck(compareQuestions(db,snapshot[key])), report: hookReport(db, snapshot[key]), cohorts, key, saved: savedHookIds(db, key), savedView,
    used: postReadsUsed(db, day), limit: dailyLimit(day), scanMills: hookBatchReads * rates.post, spend: spend(), notice, error });
  return send(response, status, page, 'text/html');
}

function hookNotice({ status, received, added, refreshed, hasMore }) {
  if (status === 'busy') return 'A scan is already running.';
  const scan = `Read ${received} posts. Added ${added} to the sample and refreshed ${refreshed}.`;
  if (status === 'budget_exhausted') return `${scan} The remaining reads may only cover metric refreshes.`;
  return hasMore ? `${scan} Scan again to continue collecting this window.` : scan;
}

async function runHookScan(response, key) {
  try {
    const cohort = readHookCohort()[key];
    if (!cohort.size) return showHooks(response, { key, status: 400, error: 'Add accounts to this cohort before scanning.' });
    const { token } = scannerCredentials();
    const result = await scanHooks(db, cohort, {
      search: (window, size) => fetchSearchPage(token, window, size), lookup: (ids) => fetchMetricPosts(token, ids), dailyLimit, maxBatchReads: hookBatchReads,
    });
    return redirect(response, `/hooks/${key}`, hookNotice(result));
  } catch (error) {
    return showHooks(response, { key, error: error.message, status: 502 });
  }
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

function currentReadBudget() {
  const utcDay = new Date().toISOString().slice(0, 10);
  return { used: postReadsUsed(db, utcDay), limit: dailyLimit(utcDay), spend: spend() };
}

function showReverseHome(response, status = 200, error) {
  return send(response, status, reverseHome({ audits: recentReverseAudits(db), ...currentReadBudget(), error }), 'text/html');
}

function showReverseReport(response, audit, query, exportEvidence) {
  const saved = reversePosts(db, audit.id);
  if (exportEvidence) {
    response.setHeader('Content-Disposition', `attachment; filename="reverse-${audit.username}.json"`);
    return send(response, 200, JSON.stringify(reverseEvidence(audit, saved, analyzeReverseAudit(audit, saved)), null, 2), 'application/json');
  }
  const includeReplies = query.has('replies') ? query.get('replies') === '1' : Boolean(audit.include_replies);
  const needsReplyCollection = includeReplies && !audit.include_replies;
  if (needsReplyCollection) {
    const existing = db.prepare('SELECT id FROM reverse_audits WHERE account_id = ? AND include_replies = 1').get(audit.account_id);
    if (existing) return redirect(response, `/reverse/${existing.id}#reply-view`);
  }
  const posts = !includeReplies && audit.include_replies ? saved.filter(post => post.kind !== 'Reply') : saved;
  const report = analyzeReverseAudit(audit, posts);
  const controller = activeAudits.get(audit.id)?.controller;
  const page = Math.max(1, Math.min(Math.ceil(posts.length / 25), Number.parseInt(query.get('page'), 10) || 1));
  return send(response, 200, reverseReportPage({ audit, posts, report, active: Boolean(controller), pausing: controller?.signal.aborted,
    ...currentReadBudget(), page, includeReplies, needsReplyCollection, savedCount: saved.length, dayPage: Number.parseInt(query.get('dayPage'), 10) || 1 }), 'text/html');
}

function startReverseCollection(id, token) {
  if (activeAudits.has(id)) return;
  const controller = new AbortController();
  const task = Promise.resolve().then(() => collectReverseAudit(db, id, {
    fetchPage: (options) => fetchAccountPosts(token, options), dailyLimit, signal: controller.signal,
  })).catch((error) => {
    console.error(error.message);
    setReverseStatus(db, id, 'error', 'Collection paused after an unexpected error. The last saved page is available.');
  }).finally(() => activeAudits.delete(id));
  activeAudits.set(id, { controller, task });
}

async function submitReverseAccount(request, response) {
  const form = await readForm(request);
  const handle = profileHandle(form?.get('profile'));
  const target = Number(form?.get('target'));
  if (!handle || !auditDepths.includes(target)) return showReverseHome(response, 400, 'Enter an X profile link or handle and select a collection depth.');
  const reads = currentReadBudget();
  if (reads.limit - reads.used < 5) return showReverseHome(response, 409, 'Today’s X budget is used up. Wait until midnight UTC.');
  try {
    const { token } = scannerCredentials();
    const profile = await fetchAccountProfile(token, handle);
    recordSpend(db, 'audit', 'user', 1);
    const audit = beginReverseAudit(db, profile, target, form.get('replies') === 'on');
    startReverseCollection(audit.id, token);
    return redirect(response, `/reverse/${audit.id}`);
  } catch (error) {
    return showReverseHome(response, error.status === 404 ? 404 : 502, error.message);
  }
}

async function reverseAction(request, response, audit, action) {
  if (action === 'pause') activeAudits.get(audit.id)?.controller.abort();
  else if (!activeAudits.has(audit.id)) {
    const form = await readForm(request);
    const target = Number(form?.get('target'));
    if (!auditDepths.includes(target)) return send(response, 400, 'Select a collection depth.');
    const { token } = scannerCredentials();
    setReverseTarget(db, audit.id, target);
    startReverseCollection(audit.id, token);
  }
  return redirect(response, `/reverse/${audit.id}`);
}

async function showBookmarks(response, { label = '', notice, error, needs, status = 200 } = {}) {
  response.setHeader('Content-Security-Policy', reviewPolicy + '; img-src https://pbs.twimg.com');
  const connected = (await savedScopes()).includes('bookmark.read');
  const page = bookmarksPage({ view: bookmarkBoard(db, label), connected, canPull: canSpend(db, budget, pullMills),
    more: moreWaiting(db), pullMills, spend: spend(), notice, error, needs });
  return send(response, status, page, 'text/html');
}

function bookmarkNotice({ status, received, added }) {
  if (status === 'busy') return 'A pull is already running.';
  if (status === 'no_more') return 'Nothing more is waiting on X.';
  if (status === 'expired') return 'X no longer accepts that place in your bookmarks, so it was cleared at no cost. Press Refresh for your newest.';
  if (status === 'budget') return `Today’s X budget cannot cover a pull (up to ${price(pullMills)}). Wait until midnight UTC.`;
  if (!received) return 'X returned no bookmarks.';
  return `Pulled ${received} bookmarks. ${added} ${added === 1 ? 'is' : 'are'} new.`;
}

// The only place bookmarks are read from X: one page per press of Refresh or Pull 30 more.
async function runBookmarkPull(response, more) {
  try {
    if (!(await savedScopes()).includes('bookmark.read')) return showBookmarks(response, { status: 409 });
    const auth = await ownCredentials();
    const result = await pullBookmarks(db, { budget, more,
      load: (nextToken) => fetchBookmarks(auth.access_token, { userId: auth.user_id, nextToken }) });
    return redirect(response, '/bookmarks', bookmarkNotice(result));
  } catch (error) {
    const refused = error.status === 401 || error.status === 403;
    return showBookmarks(response, { status: 502,
      error: refused ? 'X refused bookmark access. Run npm run connect -- --bookmarks once, then try again.'
        : error.served ? `${error.message} X may still have billed it, so the spend line counts it at the full ${price(pullMills)}.` : error.message });
  }
}

async function markBookmark(request, response, id) {
  const form = await readForm(request);
  if (!form) return send(response, 400, 'Use the form on the Bookmarks page.');
  const action = form.get('action');
  const filter = form.get('filter')?.slice(0, 24) ?? '';
  // Found before the change: the card that takes this one's place if it leaves the open cards.
  const next = nextOpen(db, id, filter);
  const result = updateBookmark(db, id, action, { takeaway: form.get('takeaway') ?? undefined, label: form.get('label') ?? undefined });
  if (result === 'missing') return send(response, 404, 'Bookmark not found.');
  const query = new URLSearchParams();
  if (filter) query.set('label', filter);
  // The page comes back where the user was. A card asked for its takeaway takes the cursor instead of an anchor,
  // because browsers skip autofocus when the address names one.
  let anchor = '#b-' + id;
  if (result === 'takeaway') { query.set('needs', id); anchor = ''; }
  else if (action === 'used' || action === 'drop') anchor = next ? '#b-' + next : '#board';
  response.writeHead(303, { Location: `/bookmarks${query.size ? '?' + query : ''}${anchor}` });
  return response.end();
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
    if (path === '/charts' || path.startsWith('/charts/')) return chartRoute(path, db, response, spend());
    if (path === '/breakouts') return send(response, 200, breakoutPage(spend()), 'text/html');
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
    if (path === '/bookmarks') return showBookmarks(response, { label: url.searchParams.get('label')?.slice(0, 24) ?? '', notice, needs: url.searchParams.get('needs') });
    if (path === '/growth') return send(response, 200, growthPage(db, url.searchParams, spend()), 'text/html');
    if (path === '/reverse') return showReverseHome(response);
    const reverseView = /^\/reverse\/(\d{1,15})(\/evidence\.json)?$/.exec(path);
    if (reverseView) {
      const audit = reverseAudit(db, Number(reverseView[1]));
      if (audit) return showReverseReport(response, audit, url.searchParams, Boolean(reverseView[2]));
      return send(response, 404, 'Account audit not found.');
    }
    const hookView = /^\/hooks(?:\/([a-z]+)(\/saved)?)?$/.exec(path);
    if (hookView && (!hookView[1] || Object.hasOwn(hookCohorts, hookView[1]))) {
      return showHooks(response, { key: hookView[1], savedView: Boolean(hookView[2]), notice });
    }
    const replyView = /^\/replies(?:\/(\d{1,20})(\/all)?)?$/.exec(path);
    if (replyView) return show(response, { replies: true, threadId: replyView[1], verifiedOnly: !replyView[2], notice });
  }

  if (request.method !== 'POST') return send(response, 404, 'Page not found.');
  if (request.headers.origin !== origin) return send(response, 403, 'This action requires the local review page.');
  if (path === '/charts/save') return saveChartRequest(request, response);

  if (Object.hasOwn(snapshotRoutes, path)) {
    const { depth } = snapshotRoutes[path];
    if (canSpend(db, budget, depth * rates.owned)) await refreshAccountSnapshot(db, depth);
    return redirect(response, '/activity#account');
  }
  if (path === '/bookmarks/refresh' || path === '/bookmarks/more') return runBookmarkPull(response, path === '/bookmarks/more');
  const bookmark = /^\/bookmarks\/(\d{1,20})$/.exec(path);
  if (bookmark) return markBookmark(request, response, bookmark[1]);
  if (path === '/reverse') return submitReverseAccount(request, response);
  const reverseOperation = /^\/reverse\/(\d{1,15})\/(resume|pause)$/.exec(path);
  if (reverseOperation) {
    const audit = reverseAudit(db, Number(reverseOperation[1]));
    if (audit) return reverseAction(request, response, audit, reverseOperation[2]);
    return send(response, 404, 'Account audit not found.');
  }

  const hookAction = /^\/hooks\/([a-z]+)\/(scan|(?:save|remove)\/[a-z-]+)$/.exec(path);
  if (hookAction && Object.hasOwn(hookCohorts, hookAction[1])) {
    const [, key, action] = hookAction;
    if (action === 'scan') return runHookScan(response, key);
    const [operation, pattern] = action.split('/');
    if (!hookPatternById(pattern)) return send(response, 404, 'Pattern not found.');
    saveHook(db, key, pattern, operation === 'save');
    const savedView = url.searchParams.get('view') === 'saved';
    response.writeHead(303, { Location: `/hooks/${key}${savedView ? '/saved' : ''}#${pattern}` });
    return response.end();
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
