import { hookOpening } from './hook-patterns.js';
import { auditDepths } from './reverse-scout.js';
import { escape, reviewShell } from './review-page.js';
import { price as cost, rates } from './spend.js';

const count = new Intl.NumberFormat('en');
const decimal = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const stamped = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const label = (n) => n === null || n === undefined ? '—' : count.format(n);

function depthOptions(selected, minimum = 0) {
  return auditDepths.filter((depth) => depth >= minimum).map((depth) =>
    `<option value="${depth}"${depth === selected ? ' selected' : ''}>${count.format(depth)} reads · up to ${cost(depth * rates.post)}</option>`).join('');
}

export function reverseHome({ audits, used, limit, spend, error }) {
  return reviewShell('Account audit', 'reverse', `
    <section class="heading"><div><h1>Account audit</h1><p>Study how an X account posts, which openings it uses, and what gets unusual reach.</p></div></section>
    ${error ? `<p class="error" role="alert">${escape(error)}</p>` : ''}
    ${!process.env.X_BEARER_TOKEN ? '<p class="notice">To collect a timeline, set <code>X_BEARER_TOKEN</code> in <code>.env</code> and restart. <a href="https://github.com/fedewedreamlabsio/starting-at-218/tree/main/05-growth-xray">Account audit guide</a></p>' : ''}
    <form class="scan thread-form" method="post" action="/reverse">
      <label for="profile">X profile link or handle</label>
      <div class="thread-input">
        <input id="profile" name="profile" type="text" inputmode="url" autocomplete="off" maxlength="512" required placeholder="https://x.com/username">
        <button class="primary" type="submit" data-pending="Starting collection…"${!process.env.X_BEARER_TOKEN || limit - used < 5 ? ' disabled' : ''}>Collect timeline</button>
      </div>
      <div class="thread-options reverse-options">
        <label>Collection depth <select name="target">${depthOptions(100)}</select></label>
        <label class="verified-option"><input type="checkbox" name="replies"> Include replies</label>
        <span>plus profile lookup ${cost(rates.user)}</span>
      </div>
      <p class="reverse-help">You pay for the posts X returns, so a short timeline costs less than the depth you pick. The collection pauses when today’s budget runs out and can resume from its last page.</p>
    </form>
    ${audits.length ? `<section class="recent-threads" aria-labelledby="reverse-recent"><h2 id="reverse-recent">Recent accounts</h2>
      <ul>${audits.map((audit) => `<li><a href="/reverse/${audit.id}">@${escape(audit.username)}</a>
      <span>${label(audit.posts)} posts${audit.include_replies ? ' · Includes replies' : ''}</span></li>`).join('')}</ul></section>` : ''}`, spend);
}

function postCard(post, detail = '') {
  const text = hookOpening(post.text) || post.text.slice(0, 300);
  return `<li class="hook-example">
    <p dir="auto">${escape(text)}</p>
    <a target="_blank" rel="noopener noreferrer" href="${escape(post.sourceUrl)}">${escape(date.format(post.publishedAt))} on X <span aria-hidden="true">↗</span></a>
    <span>${escape(post.kind)} · ${escape(post.format)} · ${label(post.impressions)} impressions</span>
    ${detail ? `<span>${escape(detail)}</span>` : ''}</li>`;
}

function groupTable(rows, heading = 'Format') {
  return `<div class="reverse-table"><table><thead><tr><th scope="col">${heading}</th><th scope="col">Posts</th><th scope="col">Median impressions</th><th scope="col">Example</th></tr></thead>
    <tbody>${rows.map((row) => `<tr><th scope="row">${escape(row.label)}</th><td>${label(row.count)}</td><td>${label(row.median)}</td>
      <td><a href="${escape(row.example.sourceUrl)}" target="_blank" rel="noopener noreferrer">Open on X ↗</a></td></tr>`).join('')}</tbody></table></div>`;
}

export function reverseReportPage({ audit, posts, report, active, pausing, page, dayPage = 1, includeReplies, needsReplyCollection, savedCount, used, limit, spend }) {
  const path = `/reverse/${audit.id}`;
  const profile = report.profile;
  const followers = profile.public_metrics?.followers_count;
  const budgetLeft = limit - used;
  const nextDepth = auditDepths.find((depth) => depth >= audit.target && depth - audit.reads >= 5);
  const maxWeek = Math.max(1, ...report.weeks.map(({ posts }) => posts));
  const pageSize = 25;
  const pages = Math.ceil(posts.length / pageSize);
  const offset = (page - 1) * pageSize;
  const daysPerPage = 30;
  const dayPages = Math.ceil(report.days.length / daysPerPage);
  const currentDayPage = Math.max(1, Math.min(dayPages, dayPage));
  const visibleDays = report.days.slice((currentDayPage - 1) * daysPerPage, currentDayPage * daysPerPage);
  const showReplies = includeReplies && Boolean(audit.include_replies);
  const viewQuery = 'replies=' + Number(includeReplies);
  const overview = showReplies ? 'Originals, quotes, and replies' : 'Original posts and quotes';
  const status = active ? pausing ? 'Pausing after the current page…' : 'Collecting timeline…'
    : audit.status === 'collecting' ? 'Collection interrupted. Resume from the saved search position.' : audit.note;
  return reviewShell(`@${audit.username} · Account audit`, 'reverse', `
    <section class="heading">
      <div><h1>@${escape(audit.username)}</h1>
        <p>${escape(profile.name ?? '')} · ${overview}</p>
        <div class="thread-links"><a href="https://x.com/${escape(audit.username)}" target="_blank" rel="noopener noreferrer">X profile ↗</a>
          <a href="/reverse">Study another account</a><a href="${path}/evidence.json" download>Download full audit evidence</a></div>
      </div>
      ${active ? `<form class="scan" method="post" action="${path}/pause">
        <button class="secondary" type="submit" data-pending="Pausing…"${pausing ? ' disabled' : ''}>Pause collection</button>
        <span>${label(budgetLeft)} post reads left in today’s budget</span></form>` : ''}
      ${!active && !audit.exhausted && nextDepth !== undefined ? `<form class="scan reverse-resume" method="post" action="${path}/resume">
        <label>Collection depth <select name="target">${depthOptions(nextDepth, audit.target)}</select></label>
        <button class="primary" type="submit" data-pending="Resuming…"${budgetLeft < 5 ? ' disabled' : ''}>Resume collection</button>
        <span>${label(budgetLeft)} post reads left in today’s budget</span></form>` : ''}
    </section>
    <div ${active ? 'data-reverse-progress' : ''} class="reverse-progress">
      <span role="status">${escape(status ?? 'Ready to collect.')}</span>
      <span>${label(audit.reads)} / ${label(audit.target)} reads for this audit</span>
      ${active ? `<progress aria-label="Timeline read progress" value="${audit.reads}" max="${audit.target}"></progress>` : ''}
    </div>
    <section class="hook-section" id="reply-view" aria-label="Report filters">
      <form method="get" action="${path}#reply-view">
        <label class="verified-option"><input data-reverse-replies type="checkbox" name="replies" value="1"${includeReplies ? ' checked' : ''}> Include replies written by @${escape(audit.username)}</label>
        <input type="hidden" name="replies" value="0">
        <noscript><button type="submit">Apply</button></noscript>
      </form>
      ${needsReplyCollection ? `<form method="post" action="/reverse" class="scan">
        <p>This audit contains originals and quotes. Collect a timeline with replies to see them here.</p>
        <input type="hidden" name="profile" value="${escape(audit.username)}"><input type="hidden" name="replies" value="on">
        <label>Collection depth <select name="target">${depthOptions(auditDepths.includes(audit.target) ? audit.target : 1000)}</select></label>
        <button class="primary" data-pending="Collecting…" type="submit"${budgetLeft < 5 ? ' disabled' : ''}>Collect timeline with replies</button>
        <span>${label(budgetLeft)} post reads left in today’s budget · plus profile lookup ${cost(rates.user)}</span>
      </form>` : ''}
    </section>
    <p class="reverse-help">At lookup, X showed ${label(profile.public_metrics?.tweet_count)} posts on this profile. This audit collected ${label(savedCount)} unique posts from its recent timeline. ${audit.include_replies ? 'Replies are included.' : 'Replies are excluded.'} Reposts are excluded.</p>
    <div class="hook-stats" aria-label="Account and collection metrics">
      <div><strong>${label(followers)}</strong><span>followers at lookup</span></div>
      <div><strong>${label(report.count)}</strong><span>posts shown</span></div>
      <div><strong>${label(report.measured)}</strong><span>posts with impressions</span></div>
      <div><strong>${label(report.medianImpressions)}</strong><span>median impressions</span></div>
    </div>
    ${profile.description ? `<section class="hook-section"><h2>Profile bio</h2><p dir="auto">${escape(profile.description)}</p></section>` : ''}
    ${report.oldest !== null ? `<section class="hook-section"><h2 id="cadence">Daily posting cadence</h2>
      <p>UTC dates. Counts cover collected posts. Impressions are lifetime totals observed for posts published that day. An asterisk marks a partial collection day.</p>
      <div class="reverse-table"><table><thead><tr><th scope="col">Date</th><th scope="col">Posts</th><th scope="col">Originals</th><th scope="col">Quotes</th>${showReplies ? '<th scope="col">Replies written</th>' : ''}<th scope="col">Impressions</th></tr></thead>
      <tbody>${visibleDays.map(row => `<tr><th scope="row"><time datetime="${row.date}">${escape(date.format(Date.parse(row.date)))}</time>${row.partial ? '*' : ''}</th>
        <td>${label(row.posts)}</td><td>${label(row.originals)}</td><td>${label(row.quotes)}</td>${showReplies ? `<td>${label(row.replies)}</td>` : ''}<td>${label(row.impressions)}${row.measured < row.posts ? ` (measured ${row.measured}/${row.posts})` : ''}</td></tr>`).join('')}</tbody></table></div>
      ${dayPages > 1 ? `<nav class="thread-links" aria-label="Daily cadence pages">
        ${currentDayPage > 1 ? `<a href="${path}?${viewQuery}&amp;page=${page}&amp;dayPage=${currentDayPage - 1}#cadence">Newer dates</a>` : ''}
        <span>Page ${currentDayPage} of ${dayPages}</span>
        ${currentDayPage < dayPages ? `<a href="${path}?${viewQuery}&amp;page=${page}&amp;dayPage=${currentDayPage + 1}#cadence">Older dates</a>` : ''}</nav>` : ''}
      <details class="hook-method"><summary>Weekly posting cadence</summary>
      <p>Collected posts cover ${escape(date.format(report.oldest))} to ${escape(date.format(report.newest))}. Weeks use UTC and can include partial coverage at either end.</p>
      <div class="reverse-table"><table><thead><tr><th scope="col">Week of</th><th scope="col">Collected posts</th></tr></thead>
      <tbody>${report.weeks.map(({ week, posts: total }) => `<tr><th scope="row"><time datetime="${week}">${escape(date.format(Date.parse(week)))}</time></th>
        <td><meter aria-label="${total} collected posts" min="0" max="${maxWeek}" value="${total}"></meter> ${label(total)}</td></tr>`).join('')}</tbody></table></div></details></section>` : ''}
    ${report.formats.length ? `<section class="hook-section"><h2>Post formats</h2>${groupTable(report.formats)}</section>` : ''}
    ${report.patterns.length ? `<section class="hook-section"><h2>Recurring hooks</h2><p>Matches come from the opening two lines. The example links to the most-viewed match in this sample.</p>
      ${groupTable(report.patterns, 'Hook')}</section>` : ''}
    ${report.hashtags.length ? `<section class="hook-section"><h2>Repeated hashtags</h2><p>${report.hashtags.map(([tag, total]) => `#${escape(tag)} (${total})`).join(' · ')}</p></section>` : ''}
    ${report.outliers.length ? `<section class="hook-section"><h2>Posts that outperformed their peers</h2>
      <p>Each multiple compares lifetime impressions with at least five other posts collected from this account in a comparable age band and format.</p>
      <ul class="hook-examples hook-top">${report.outliers.map((post) => postCard(post, `${decimal.format(post.multiple)}× the median of ${post.peerCount} comparable posts`)).join('')}</ul></section>` : ''}
    ${report.top.length ? `<section class="hook-section"><h2>Most viewed in this audit</h2><ul class="hook-examples hook-top">${report.top.map((post) => postCard(post)).join('')}</ul></section>` : ''}
    ${posts.length ? `<section class="hook-section" id="history"><h2>Collected posts</h2>
      <ul class="hook-examples hook-top">${posts.slice(offset, offset + pageSize).map((post) => postCard(post,
        `${label(post.reposts)} reposts · ${label(post.replies)} replies · ${label(post.bookmarks)} bookmarks`)).join('')}</ul>
      ${pages > 1 ? `<nav class="thread-links" aria-label="Post history pages">
        ${page > 1 ? `<a href="${path}?${viewQuery}&amp;page=${page - 1}&amp;dayPage=${currentDayPage}#history">Previous</a>` : ''}
        <span>Page ${page} of ${pages}</span>
        ${page < pages ? `<a href="${path}?${viewQuery}&amp;page=${page + 1}&amp;dayPage=${currentDayPage}#history">Next</a>` : ''}</nav>` : ''}</section>` : ''}
    <details class="hook-method"><summary>Evidence and coverage</summary>
      <p>Profile counts were observed ${escape(stamped.format(audit.profile_at))} UTC. Each post has its own collection timestamp. Performance differences can reflect distribution, age, or media as well as wording. The timeline returns up to 3,200 recent public posts.</p>
      <p>The evidence export includes the collected posts, metrics, links, search coverage, and open questions for a deeper analysis using the <a href="https://github.com/morluto/rea" target="_blank" rel="noopener noreferrer">REA evidence workflow</a>.</p>
    </details>`, spend);
}
