import { activityDeltas, activityPhase, bucket, interval, slotAt } from './activity.js';
import { ageComparisons, comparison, hourlyBins, savesAgainstLikes, secondWave } from './activity-insights.js';
import { decodePostText, escape, reviewShell } from './review-page.js';
import { price } from './spend.js';

const number = new Intl.NumberFormat('en');
const stamp = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const total = value => value == null ? '—' : number.format(value);
function gain(b) {
  if (!b.count) return '—';
  return '+' + total(b.sum) + (b.count < b.size ? '<abbr title="Partial coverage">*</abbr>' : '');
}

const savedBadge = '<strong class="activity-wave activity-saved" title="More bookmarks than likes at the last snapshot">Saved more than liked</strong>';

function displayTitle(text) {
  const excerpt = text.length > 130 ? text.slice(0, 127) + '…' : text;
  return escape(decodePostText(excerpt));
}

function byline(post, state = '') {
  return `<p class="activity-byline"><span class="activity-kind${post.kind === 'Article' ? ' kind-article' : ''}">${escape(post.kind)}</span>
    <time datetime="${escape(post.created)}" title="Publication time">${stamp.format(Date.parse(post.created))}</time>
    ${state ? `<span>${state}</span>` : ''}</p>`;
}

function accountOverview(db, end, phase, { snapshots = [] }) {
  const snapshot = db.prepare("SELECT * FROM account_activity_runs WHERE status='ok' ORDER BY sampled DESC LIMIT 1").get();
  const attempt = db.prepare('SELECT * FROM account_activity_runs ORDER BY sampled DESC LIMIT 1').get();
  const warning = attempt?.status === 'failed' ? '<p>The last refresh failed. Press Refresh to try again.</p>' : '';
  const refresh = snapshots.map(({ action, label, mills, can }) => `<form class="scan account-refresh" method="post" action="${action}">
      <button class="${action.endsWith('/full') ? 'secondary' : 'primary'}" type="submit" data-pending="Refreshing…"${can ? '' : ' disabled'}>${label} <span aria-hidden="true">↻</span></button>
      <span>up to ${price(mills)}${can ? '' : ' · above budget'}</span></form>`).join('');
  const groups = db.prepare(`SELECT kind, COUNT(*) AS posts, COUNT(impressions) AS measured, SUM(impressions) AS views
    FROM account_activity_posts GROUP BY kind ORDER BY views DESC`).all();
  const measured = groups.reduce((sum, group) => sum + group.measured, 0);
  const cumulative = groups.reduce((sum, group) => sum + (group.views ?? 0), 0);
  const posts = groups.reduce((sum, group) => sum + group.posts, 0);
  const deltas = db.prepare(`SELECT a.slot, SUM(a.impressions-b.impressions) AS gain
    FROM activity_samples a JOIN activity_samples b ON b.post=a.post AND b.slot=a.slot-1
    WHERE a.slot BETWEEN ? AND ? AND a.sampled-b.sampled BETWEEN ? AND ? AND a.impressions>=b.impressions
    GROUP BY a.slot`).all(end - 287, end, interval / 2, interval * 1.5);
  const observed = new Map(deltas.map(row => [row.slot, row.gain]));
  const bins = hourlyBins(observed, end);
  return `<section class="activity-chart account-summary">
    <div class="trend-title"><h2>New impressions</h2><span class="muted">Last 48 hours · hourly</span></div>
    <dl class="activity-metrics account-kinds">${[1, 24, 48].map(hours => {
      const window = bucket(observed, end, hours * 6);
      return `<div><dt>Last ${hours}h</dt><dd>${gain(window)}</dd><small>${window.count}/${window.size} intervals observed</small></div>`;
    }).join('')}</dl>
    ${plot(bins,phase,null,true)}
    <p>Tracked posts and articles only. Missing intervals and first readings add no gain.</p>
    <details class="snapshot" id="account"><summary>Account snapshot ${snapshot ? ' · '+stamp.format(snapshot.sampled) : ''}</summary>
    ${snapshot ? `<strong class="account-total">${total(measured ? cumulative : null)}</strong>
      <p>Lifetime impressions across ${total(measured)} measured items. Last snapshot ${stamp.format(snapshot.sampled)}.</p>
      <dl class="activity-metrics account-kinds">${groups.map(g => `<div><dt>${({Post:'Original posts',Quote:'Quote posts',Article:'Articles',Reply:'Replies'})[g.kind]}</dt><dd>${total(g.views)}</dd><small>${total(g.posts)} items${cumulative && g.views != null ? ' · ' + (100*g.views/cumulative).toFixed(1) + '% of impressions' : ''}</small></div>`).join('')}</dl>
      ${snapshot.gained != null ? `<p><b>+${total(snapshot.gained)} measured impressions</b> since ${stamp.format(snapshot.previous)} across ${total(snapshot.compared)} comparable items.</p>` : '<p>The first snapshot sets the baseline for measuring new account impressions.</p>'}
      ${snapshot.tail_compared ? `<p><b>+${total(snapshot.tail_gained)} impressions</b> on ${total(snapshot.tail_compared)} older item${snapshot.tail_compared === 1 ? '' : 's'} the refresh before skipped, since ${stamp.format(snapshot.tail_since)}.</p>` : ''}
      <p>Quick refresh reads up to 300 items. Full refresh reads up to 3,200. ${total(snapshot.fetched)} of ${total(posts)} saved items were refreshed. Older saved items retain their last count. Reposts are excluded. Counts include impressions from all viewers.</p>` : '<p>No snapshot yet. It runs only when you press Refresh.</p>'}
    ${warning}
    <div class="account-refreshes">${refresh}</div>
    </details></section>`;
}

export function activityPage(db, params, id, now = Date.now(), options = {}) {
  const phase = activityPhase(db, now);
  const end = slotAt(now, phase);
  const recent = db.prepare('SELECT * FROM activity_runs ORDER BY slot DESC LIMIT 1').get();
  const success = db.prepare("SELECT sampled FROM activity_runs WHERE status='ok' ORDER BY slot DESC LIMIT 1").get();
  const polling = process.env.ACTIVITY_ENABLED === 'true';
  const status = [polling ? 'Tracking every 10 min' : 'Manual refresh'];
  if (success) status.push('Last reading ' + stamp.format(success.sampled));
  if (polling) status.push('Next check ' + clock.format((end + 1) * interval + phase));
  if (recent?.error) status.push(recent.error);
  else if (recent?.status === 'running') status.push(recent.slot === end ? 'Collecting snapshot' : 'Last check interrupted');
  const samples = db.prepare('SELECT * FROM activity_samples WHERE post=? AND slot BETWEEN ? AND ? ORDER BY slot');
  const latest = db.prepare('SELECT * FROM activity_samples WHERE post=? ORDER BY slot DESC LIMIT 1');
  const kind = params.get('kind') === 'articles' ? 'articles' : 'all';
  const view = ['archive', 'retained'].includes(params.get('view')) ? params.get('view') : 'active';
  const sortNames = { hour: 'Last hour', period: '48h impressions', replies: '48h replies', bookmarks: '48h bookmarks', saved: 'Saves per like' };
  const sort = Object.hasOwn(sortNames, params.get('sort')) ? params.get('sort') : 'hour';
  const path = (overrides = {}) => '/activity?' + new URLSearchParams({kind, view, sort, ...overrides});
  const listPath = path();
  const statusLine = `<p class="activity-status${polling ? ' is-polling' : ''}">${status.map(text => `<span>${escape(text)}</span>`).join(' ')}</p>`;
  if (id) {
    const post = db.prepare('SELECT * FROM activity_posts WHERE id=?').get(id);
    if (!post) return null;
    const last = latest.get(id);
    const collecting = post.active || post.track_until > now;
    const chartEnd = collecting ? end : last.slot;
    const deltas = activityDeltas(samples.all(id, chartEnd - 288, chartEnd));
    const metrics = [['Impressions','impressions'],['Likes','likes'],['Replies','replies'],['Reposts','reposts'],['Quotes','quotes'],['Bookmarks','bookmarks']];
    const saves = savesAgainstLikes(last);
    return reviewShell('Post activity', 'activity', `<div data-activity>
      <a class="activity-back" href="${escape(listPath)}">← Activity</a>
      <header class="activity-masthead"><div class="activity-detail-heading">
        ${byline(post, post.active ? '' : collecting ? 'In 48h follow-up' : 'Archived')}
        <h1 class="activity-title" dir="auto">${displayTitle(post.title)}</h1>
        <a class="activity-open" href="https://x.com/i/status/${post.id}" target="_blank" rel="noopener noreferrer">Open on X ↗</a>
      </div>${statusLine}</header>
      <dl class="activity-metrics">${metrics.map(([name,key]) => `<div><dt>${name}</dt><dd>${total(last[key])}</dd></div>`).join('')}</dl>
      ${saves ? `<p class="activity-saves">${saves.ahead ? savedBadge : ''}${total(saves.bookmarks)} saves against ${total(saves.likes)} likes. Posts that travel are saved more than they are liked.</p>` : ''}
      ${collecting ? '' : '<p>History ends at the last snapshot on ' + stamp.format(last.sampled) + '.</p>'}
      ${chart(deltas, chartEnd, 6, 1, 'Last hour', phase, post)}${chart(deltas, chartEnd, 48, 6, 'Last 48 hours', phase, post)}
      <p class="activity-note">Each bar shows new impressions between snapshots. A dash marks missing data. Faded hourly bars have partial coverage.</p>
      ${milestoneTable(db, post, now)}</div>`, options.spend);
  }


  const membership = {active: 'active=1', retained: 'active=0 AND track_until>:now', archive: 'active=0 AND track_until<=:now'};
  const query = db.prepare(`SELECT * FROM activity_posts WHERE ${membership[view]} AND (:kind='all' OR kind='Article') ORDER BY created DESC`);
  const posts = query.all(view === 'active' ? {kind} : {kind, now});
  const rows = posts.map(post => {
    const last = latest.get(post.id);
    const stop = view === 'archive' ? last.slot : end;
    const history = samples.all(post.id, stop - 288, stop);
    const deltas = activityDeltas(history);
    const bins = hourlyBins(deltas, stop);
    const saves = savesAgainstLikes(last);
    return { post, last, bins, saves, saved: { count: saves ? 1 : 0, sum: saves?.perLike }, wave: secondWave(bins, deltas), hour: bins.at(-1), period: bucket(deltas, stop, 288),
      replies: bucket(activityDeltas(history, 'replies'), stop, 288),
      bookmarks: bucket(activityDeltas(history, 'bookmarks'), stop, 288) };
  });
  const score = row => row[sort].count ? row[sort].sum : -1;
  rows.sort((a,b) => score(b) - score(a) || b.post.created.localeCompare(a.post.created));
  function link(label, args, current) {
    return `<a href="${escape(path(args))}"${current ? ' aria-current="page"' : ''}>${label}</a>`;
  }
  const descriptions = {active: 'Your latest 30 posts and Articles.', retained: 'Items outside the latest 30, still being sampled for 48 hours from their first observation.',
    archive: 'Completed observations. Each chart ends at the last snapshot for that item.'};
  return reviewShell('Activity', 'activity', `<div data-activity>
    <header class="activity-masthead">
      <div class="heading"><div><h1>Activity</h1><p>${descriptions[view]}</p></div>${statusLine}</div>
      ${!polling?`<details class="tracking-help"${success?'':' open'}><summary>Background tracking is off</summary><p>Follow the <a href="https://github.com/fedewedreamlabsio/starting-at-218/tree/v0.3.0/02-activity-tracker" target="_blank" rel="noreferrer">Activity setup guide ↗</a>. Add your numeric X user ID and OAuth client details to <code>.env</code>, then run <code>npm run connect</code>.</p><p>Set a spending limit in the X Developer Console before enabling <code>ACTIVITY_ENABLED=true</code> and restarting. The tracker makes paid reads every ten minutes and can exceed the local Scout allowance.</p></details>`:''}
    </header>
    ${accountOverview(db, end, phase, options)}
    <div class="activity-window toolbar">
      <nav class="tabs activity-filters" aria-label="Tracking window">
      ${link('Latest 30',{view:'active'},view==='active')}${link('48h follow-up',{view:'retained'},view==='retained')}${link('Archive',{view:'archive'},view==='archive')}</nav>
      <details class="activity-guide"><summary>Chart key</summary><div>
        <p>Each strip shows 48 hours of new impressions, oldest first, scaled to that item’s peak. Tap a bar for its value.</p>
        <p class="activity-symbols"><span><b aria-hidden="true">*</b> Partial coverage</span>
          <span><i aria-hidden="true"></i> Missing observation</span></p>
      </div></details>
    </div>
    <div class="activity-controls"><nav class="activity-kinds" aria-label="Post type">${link('All items',{kind:'all'},kind==='all')}${link('Articles',{kind:'articles'},kind==='articles')}</nav>
    <form method="get" action="/activity"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="view" value="${view}">
    <label>Rank by <select name="sort">${Object.entries(sortNames).map(([key,title])=>`<option value="${key}"${key===sort?' selected':''}>${title}</option>`).join('')}</select></label> <button>Apply</button></form></div>
    ${rows.length ? `<div class="activity-list">${rows.map(row => {
      const {post, bins} = row;
      const itemPath = '/activity/' + post.id + listPath.slice('/activity'.length);
      return `<article class="activity-row"><div class="activity-item">${byline(post)}
      <h2><a href="${escape(itemPath)}" dir="auto">${displayTitle(post.title)}</a></h2>${row.saves?.ahead ? savedBadge : ''}${row.wave ? '<strong class="activity-wave" title="A renewed hour of reach after an earlier peak and a quiet hour">Second wave</strong>' : ''}</div>
      <div class="activity-strip"><p>48h impressions</p>${plot(bins, phase, post, true)}</div>
      <dl class="activity-counts">${[['Last hour','hour'],['48h views','period'],['Replies · 48h','replies'],['Saves · 48h','bookmarks']].map(([label,key])=>`<div${sort === key ? ' class="ranked"' : ''}><dt>${label}</dt><dd>${gain(row[key])}</dd></div>`).join('')}
      <div${sort === 'saved' ? ' class="ranked"' : ''}><dt>Saves : likes</dt><dd>${row.saves ? total(row.saves.bookmarks) + ' : ' + total(row.saves.likes) : '—'}</dd></div>
      <div><dt>Total views</dt><dd>${total(row.last.impressions)}</dd></div></dl></article>`;
    }).join('')}</div>` : '<p class="activity-empty">No items in this view yet.</p>'}
    </div>`, options.spend);
}

function milestoneTable(db, post, now) {
  const ageRows = ageComparisons(db, post, now);
  const fields = [['impressions','Impressions'],['replies','Replies'],['likes','Likes'],['bookmarks','Bookmarks']];
  return `<section class="activity-chart"><h2>At the same age</h2><p>Compare with up to 10 earlier ${post.kind === 'Article' ? 'Articles' : 'posts'}. Each count comes from the first snapshot within 10 minutes after the milestone.</p>
  <div class="age-table"><table><thead><tr><th>Age</th>${fields.map(([,label]) => '<th>'+label+'</th>').join('')}</tr></thead><tbody>
  ${ageRows.map(({hours,own,previous,due}) => `<tr><th>${hours}h</th>${fields.map(([key]) => {
    const ref = comparison(previous.map(sample=>sample[key]), own?.[key]);
    const value = own ? total(own[key]) : due ? 'No snapshot' : 'Upcoming';
    const comparisonText = ref.range ? `Typical ${total(ref.range[0])}–${total(ref.range[1])} · n=${ref.n}` : `${ref.n} comparable`;
    const rank = ref.range && ref.ahead !== null ? `<small>Above ${ref.ahead} of ${ref.n}</small>` : '';
    return `<td><b>${value}</b><small>${comparisonText}</small>${rank}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table></div><p>Typical range is the middle half of at least five observations.</p></section>`;
}

function plot(bins, phase, post, compact = false) {
  const ceiling = Math.max(1, ...bins.map(bin => bin.sum));
  const step = 720 / bins.length;
  const published = post ? Date.parse(post.created) : -Infinity;
  const labels = [];
  const bars = bins.map((bin,i) => {
    const time = bin.end * interval + phase;
    const state = time < published ? 'before' : !bin.count ? 'missing' : bin.count < bin.size ? 'partial' : 'measured';
    const value = state === 'before' ? 'Before publication' : state === 'missing' ? 'No observation' :
      total(bin.sum) + ' new impressions · ' + bin.count + '/' + bin.size + ' intervals';
    const label = stamp.format(time) + ' · ' + value;
    labels.push(label);
    const h = Math.max(3, 83 * bin.sum / ceiling);
    return `<rect class="${state}" x="${step*(i+.1)}" y="${90-h}" width="${step*.8}" height="${h}" data-label="${escape(label)}"><title>${escape(label)}</title></rect>`;
  }).join('');
  return `<div class="activity-plot"><svg viewBox="0 0 720 96" preserveAspectRatio="none" tabindex="0" role="group" aria-label="Impression gains. Use left and right arrow keys to inspect intervals.">${bars}</svg>
    <output aria-live="polite"></output>${compact ? '<div class="activity-axis" aria-hidden="true"><span>−48h</span><span>Latest</span></div>' : ''}</div>${compact ? '' : '<details><summary>Interval values</summary><ul>'+labels.map(label=>'<li>'+escape(label)+'</li>').join('')+'</ul></details>'}`;
}

function chart(deltas, end, count, size, title, phase, post) {
  const bins = Array.from({length: count}, (_, i) => bucket(deltas, end - (count - 1 - i) * size, size));
  const axis = size === 1 ? clock : stamp;
  return `<section class="activity-chart"><h2>${title}</h2><p>New impressions per ${size === 1 ? '10 minutes' : 'hour'}</p>
    ${plot(bins, phase, post)}<div class="activity-axis"><span>${axis.format((bins[0].end - size) * interval + phase)}</span>
    <span>${axis.format(end * interval + phase)}</span></div></section>`;
}
