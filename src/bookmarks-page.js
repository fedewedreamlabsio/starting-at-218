import { boardSize, pullSize } from './bookmarks.js';
import { decodePostText, escape, reviewShell } from './review-page.js';
import { price } from './spend.js';

const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const labelLink = (label) => label ? `/bookmarks?${new URLSearchParams({ label })}` : '/bookmarks';

function postPart(row) {
  const posted = Date.parse(row.created_at);
  const link = row.username ? `https://x.com/${row.username}/status/${row.post_id}` : `https://x.com/i/status/${row.post_id}`;
  return `<div class="meta">
      <span class="bookmark-author">${row.username ? '@' + escape(row.username) : 'Unknown author'}</span>
      ${Number.isFinite(posted) ? `<time datetime="${escape(row.created_at)}">${day.format(posted)}</time>` : ''}
      <a href="${escape(link)}" target="_blank" rel="noopener noreferrer">Open <span aria-hidden="true">↗</span></a>
    </div>
    ${row.image_url ? `<img class="bookmark-image" src="${escape(row.image_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
    <p class="post bookmark-text" dir="auto">${escape(decodePostText(row.text))}</p>`;
}

function openCard(row, filter, needs) {
  const id = escape(row.post_id);
  const asked = row.post_id === needs;
  return `<li class="card bookmark" id="b-${id}">
    ${postPart(row)}
    <form class="bookmark-form" method="post" action="/bookmarks/${id}">
      <input type="hidden" name="filter" value="${escape(filter)}">
      ${asked ? `<p class="bookmark-need" id="need-${id}" role="alert">Write a one-line takeaway first, then press Used.</p>` : ''}
      <label for="takeaway-${id}">Takeaway</label>
      <textarea id="takeaway-${id}" name="takeaway" rows="2" maxlength="280" placeholder="What will you do with this?"${asked ? ` aria-describedby="need-${id}" autofocus` : ''}>${escape(row.takeaway)}</textarea>
      <label for="label-${id}">Label</label>
      <input id="label-${id}" name="label" maxlength="24" list="labels" autocomplete="off" value="${escape(row.label)}">
      <div class="decisions">
        <button type="submit" name="action" value="save">Save</button>
        <button type="submit" name="action" value="drop">Let go</button>
        <button class="done" type="submit" name="action" value="used">Used</button>
      </div>
    </form>
  </li>`;
}

function doneCard(row, filter) {
  const id = escape(row.post_id);
  return `<li class="card bookmark bookmark-done" id="b-${id}">
    ${postPart(row)}
    ${row.takeaway ? `<p class="bookmark-takeaway" dir="auto">${escape(row.takeaway)}</p>` : ''}
    <form class="bookmark-form" method="post" action="/bookmarks/${id}">
      <input type="hidden" name="filter" value="${escape(filter)}">
      <div class="decisions">
        <span class="bookmark-state">${row.status === 'used' ? 'Used' : 'Let go'}${row.label ? ' · ' + escape(row.label) : ''}</span>
        <button type="submit" name="action" value="reopen">Reopen</button>
      </div>
    </form>
  </li>`;
}

function section(id, title, hint, rows, count, cardFor, filter, needs) {
  return `<section class="bookmark-section" id="${id}" aria-labelledby="${id}-title">
    <h2 id="${id}-title">${title} <span>${count}</span></h2>
    <p>${hint}</p>
    <ul class="bookmark-grid">${rows.map(row => cardFor(row, filter, needs)).join('\n')}</ul>
  </section>`;
}

export function bookmarksPage({ view, connected, canPull, more, pullMills, spend, notice, error, needs }) {
  const { board, slipping, done, labels, counts, filter } = view;
  const shown = (rows, total) => filter ? rows.length : total;
  const cost = `up to ${price(pullMills)} · ${pullSize} bookmarks`;
  const pull = connected ? `<form class="scan" method="post" action="/bookmarks/refresh">
      <button class="primary" type="submit" data-pending="Pulling…"${canPull ? '' : ' disabled'}>Refresh <span aria-hidden="true">↻</span></button>
      <span>${cost}</span>
    </form>` : '';
  const emptyBoard = !connected ? 'Your saved posts will appear here after you connect X and refresh.' : filter ? 'No open bookmarks with this label.'
    : counts.done ? 'The board is clear. Press Refresh to pull your newest bookmarks.'
    : `No bookmarks yet. Press Refresh to pull your newest ${pullSize}.`;
  return reviewShell('Bookmarks', 'bookmarks', `
  <section class="heading" aria-labelledby="title">
    <div><h1 id="title" tabindex="-1">Bookmarks</h1><p>Your newest ${boardSize} saved posts. Write what you take from each one, then mark it Used or Let go.</p></div>
    ${pull}
  </section>
  ${connected ? '' : `<p class="error" role="alert">Follow the <a href="https://github.com/fedewedreamlabsio/starting-at-218/tree/main/06-bookmark-review">setup guide</a>, then run <code>npm run connect -- --bookmarks</code> to allow bookmark reads. Refresh is a separate paid action.</p>`}
  <nav class="tabs hook-tabs" aria-label="Labels">
    <a href="/bookmarks"${filter ? '' : ' aria-current="page"'}>All</a>
    ${labels.map(known => `<a href="${escape(labelLink(known))}"${known === filter ? ' aria-current="page"' : ''}>${escape(known)}</a>`).join('\n    ')}
  </nav>
  <p class="notice" role="status" id="notice">${escape(notice ?? '')}</p>
  ${error ? `<p class="error" role="alert">${escape(error)}</p>` : ''}
  ${more && connected ? `<form class="bookmark-more" method="post" action="/bookmarks/more">
    <span>A pull came back all new, so older bookmarks may be waiting right below it.</span>
    <button class="secondary" type="submit"${canPull ? '' : ' disabled'}>Pull ${pullSize} more</button>
    <span>${cost}</span>
  </form>` : ''}
  <datalist id="labels">${labels.map(known => `<option value="${escape(known)}"></option>`).join('')}</datalist>
  ${board.length ? section('board', 'Board', 'Newest first. A card stays until you mark it.', board, shown(board, counts.board), openCard, filter, needs)
    : `<div class="empty" id="board"><h2>Board</h2><p>${emptyBoard}</p></div>`}
  ${slipping.length ? section('slipping', 'Slipping', `Pushed off the board by newer bookmarks. Still waiting for you.`, slipping, shown(slipping, counts.slipping), openCard, filter, needs) : ''}
  ${done.length ? section('done', 'Done', 'What you took from each one, newest decision first.', done, shown(done, counts.done), doneCard, filter) : ''}
`, spend);
}
