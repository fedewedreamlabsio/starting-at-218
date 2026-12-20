import { dayOneMax, dayOneMin, hookOpening, hookPatternById, hour } from './hook-patterns.js';
import { escape, reviewShell } from './review-page.js';
import { price } from './spend.js';

const number = new Intl.NumberFormat('en');
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
const liftNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });

function postExample(post) {
  const link = `https://x.com/${escape(post.username)}/status/${escape(post.id)}`;
  const multiple = post.lift === null ? '' : ` · ${liftNumber.format(post.lift)}× at day one`;
  const age = Math.max(0, Math.round((post.latest.observedAt - post.publishedAt) / hour));
  return `<li class="hook-example">
    <p dir="auto">${escape(hookOpening(post.text) || post.text.slice(0, 300))}</p>
    <a target="_blank" rel="noopener noreferrer" href="${link}">@${escape(post.username)} <span aria-hidden="true">↗</span></a>
    <span>${number.format(post.latest.impressions)} impressions at ${age}h${multiple}</span>
    <span>${escape(post.format)} · ${number.format(post.latest.reposts)} reposts · ${number.format(post.latest.bookmarks)} bookmarks</span>
  </li>`;
}

function hookCard(summary, path, saved, savedView) {
  const { pattern, formats, examples } = summary;
  const rates = summary.scored ? `<span>${summary.breakouts} of ${summary.scored} scored posts broke out · ${percent.format(summary.breakouts / summary.scored)}</span>
      <span>${liftNumber.format(summary.medianLift)}× median day-one lift</span>` : '';
  return `<article class="card hook-card" id="${pattern.id}">
    <div class="hook-card-head">
      <div>
        <h3>${escape(pattern.name)}</h3>
        <p class="hook-template">${escape(pattern.template)}</p>
      </div>
      <form method="post" action="${path}/${saved ? 'remove' : 'save'}/${pattern.id}${savedView ? '?view=saved' : ''}">
        <button class="secondary" type="submit" aria-label="${saved ? 'Remove' : 'Save'} ${escape(pattern.name)}">${saved ? 'Remove' : 'Save'}</button>
      </form>
    </div>
    ${summary.count ? `<div class="hook-facts">
      <span>${summary.count} matched posts · ${summary.authors} accounts</span>${rates}
      ${formats.length ? `<span>${formats.map(({ format, count }) => `${escape(format)} ${percent.format(count / summary.count)}`).join(' · ')}</span>` : ''}
    </div>` : ''}
    <p class="hook-breakdown">${escape(pattern.breakdown)}</p>
    ${examples.length ? `<ul class="hook-examples">${examples.map(postExample).join('')}</ul>` : ''}
  </article>`;
}

export function hooksPage({ comparison='', report, cohorts, key, saved, savedView, used, limit, scanMills, spend, notice, error }) {
  const path = `/hooks/${key}`;
  const accountCount = cohorts[key].count;
  const scanDisabled = !process.env.X_BEARER_TOKEN || !accountCount || limit - used < 1;
  const summaries = new Map([...report.ranked, ...report.early].map((row) => [row.pattern.id, row]));
  const savedCards = [...saved].map((id) => summaries.get(id) ?? { pattern: hookPatternById(id), formats: [], examples: [] })
    .filter(({ pattern }) => pattern);
  const cards = (rows) => rows.map((row) => hookCard(row, path, saved.has(row.pattern.id), savedView)).join('');
  return reviewShell('Hook Scout', 'hooks', `
    <section class="heading" aria-labelledby="title">
      <div><h1 id="title" tabindex="-1">Hook Scout</h1><p>Find opening lines that repeatedly outperform an author’s usual reach.</p></div>
      <form class="scan" method="post" action="${path}/scan">
        <button class="primary" type="submit"${scanDisabled ? ' disabled' : ''}>Scan cohort <span aria-hidden="true">↻</span></button>
        <span>up to ${price(scanMills)} · ${number.format(scanMills / 5)} post reads at most</span>
      </form>
    </section>
    <nav class="tabs hook-tabs" aria-label="Hook audiences">
      ${Object.entries(cohorts).map(([id, { name, count }]) => `<a href="/hooks/${id}"${key === id && !savedView ? ' aria-current="page"' : ''}>${escape(name)} <span>${count}</span></a>`).join('')}
      <a href="${path}/saved"${savedView ? ' aria-current="page"' : ''}>Saved <span>${saved.size}</span></a>
    </nav>
    ${!process.env.X_BEARER_TOKEN ? '<p class="notice">For live scans, set <code>X_BEARER_TOKEN</code> in <code>.env</code> and restart. <a href="https://github.com/fedewedreamlabsio/starting-at-218/tree/main/04-hook-scout">Hook Scout guide</a></p>' : ''}
    <p class="notice" role="status">${escape(notice ?? '')}</p>
    ${error ? `<p class="error" role="alert">${escape(error)}</p>` : ''}
    ${!accountCount ? '<div class="empty"><h2>No accounts in this cohort</h2><p>Copy hook-cohort.example.json to data/hook-cohort.json, add your own account IDs and handles, then reload.</p></div>' : ''}
    ${savedView ? `<section class="hook-section"><h2>Saved hooks · ${escape(cohorts[key].name)}</h2>
      ${savedCards.length ? `<div class="hook-grid">${cards(savedCards)}</div>` : '<p>Save a hook from a cohort to keep its template and breakdown here.</p>'}</section>` : ''}
    ${!savedView && accountCount ? `<h2 class="hook-window">Last 7 days</h2><div class="hook-stats" aria-label="Sample coverage">
      <div><strong>${number.format(report.posts)}</strong><span>posts sampled</span></div>
      <div><strong>${report.authors} / ${accountCount}</strong><span>accounts sampled</span></div>
      <div><strong>${number.format(report.measured)}</strong><span>day-one measurements</span></div>
      <div><strong>${number.format(report.scored)}</strong><span>posts with a baseline</span></div>
    </div>
    ${comparison}
    <section class="hook-section">
      <h2>Ranked hook formats</h2>
      ${report.ranked.length ? `<div class="hook-grid">${cards(report.ranked)}</div>` : '<p>Rankings appear when a format has at least 10 scored posts from 3 authors, with breakouts from 2 authors.</p>'}
    </section>
    ${report.early.length ? `<section class="hook-section"><h2>Patterns in this sample</h2><p>Ordered by how many sampled authors used each format.</p>
      <div class="hook-grid">${cards(report.early.slice(0, 8))}</div></section>` : ''}
    ${report.top.length ? `<section class="hook-section"><h2>Most viewed posts in this sample</h2><ul class="hook-examples hook-top">${report.top.map(postExample).join('')}</ul></section>` : ''}
    <details class="hook-method"><summary>How the scores work</summary><p>The board covers a rolling seven days. Day-one counts are observed ${dayOneMin / hour}–${dayOneMax / hour} hours after publication. An author’s usual reach is the median of up to 20 earlier posts in the same format, using at least five day-one observations. Breakouts reach 5× that baseline and at least 2,000 day-one impressions. The ranking gives more weight to patterns with enough measured examples to support their breakout rate.</p></details>` : ''}`, spend);
}
