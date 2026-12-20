import { price, rates } from './spend.js';
import { actionLinks, networkingInvitation } from './x.js';
import { icon, logo } from './icons.js';

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = value => String(value).replace(/[&<>"']/g, ch=>entities[ch]);
const postEntities = { '&amp;':'&', '&lt;':'<', '&gt;':'>' };
export const decodePostText = text => text.replace(/&(?:amp|lt|gt);/g, entity=>postEntities[entity]);
const day = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric'});
const time = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'});
const tools = [["Discover", [["scout", "Intro Scout", "/"], ["replies", "Replies", "/replies"], ["breakouts", "Breakouts", "/breakouts"], ["hooks", "Hook Scout", "/hooks"]]], ["Analyze", [["activity", "Activity", "/activity"], ["reverse", "Account audit", "/reverse"], ["growth", "Growth X-ray", "/growth"]]], ["Library", [["bookmarks", "Bookmarks", "/bookmarks"], ["charts", "Chart studio", "/charts/"]]]];

function spendMeter(spend) {
  if (!spend) return '';
  const percent = spend.budget ? Math.min(100,100*spend.today/spend.budget) : 0;
  return `<details class="spend">
    <summary><span class="meter-title">Estimated X spend ${icon('down',14)}</span>
      <span class="spent"><b>${price(spend.today)}</b> / ${price(spend.budget)} today</span>
      <progress value="${percent}" max="100" aria-label="Daily allowance used"></progress>
    </summary>
    <dl><div><dt>Remaining</dt><dd>${price(spend.left)}</dd></div><div><dt>This month</dt><dd>${price(spend.month)}</dd></div></dl>
    <p>Resets at midnight UTC.</p><a href="https://docs.x.com/x-api/getting-started/pricing" target="_blank" rel="noreferrer">X pricing ${icon('link',13)}</a>
  </details>`;
}
const item = ([id,name,href],active)=>`<a href="${href}"${id===active?' aria-current="page"':''}>${icon(id)}<span>${name}</span></a>`;
export function reviewShell(title, active, content, spend) {
  const links=tools.flatMap(([,items])=>items);
  const selected=links.find(([id])=>id===active)??links[0];
  const nav=tools.map(([label,items])=>`<div class="nav-group"><h2>${label}</h2>${items.map(tool=>item(tool,active)).join('')}</div>`).join('');
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark light"><meta name="referrer" content="same-origin">
  <title>${escape(title)} · Starting at 218</title>
  <script src="/workspace.js"></script>
  <link rel="stylesheet" href="/review.css">
  ${active==='activity'?'<link rel="stylesheet" href="/activity.css">':''}
  ${active==='charts'?'<link rel="icon" href="/charts/chart-icon.svg"><link rel="stylesheet" href="/charts/chart-review.css"><script type="module" src="/charts/chart-editor.js"></script>':''}
  <script src="/review-client.js" defer></script>
</head>
<body data-tool="${active}">
<a class="skip-main" href="#main">Skip to content</a>
<aside id="rail" class="rail" aria-label="Workspace navigation">
  <div class="brand-row"><a class="brand" href="/">${logo}Starting at 218</a>
    <button class="icon-btn mobile" data-toggle-rail aria-label="Close navigation">${icon('close')}</button></div>
  <button class="jump" data-command>${icon('search',16)} Find a tool <kbd>⌘ K</kbd></button>
  <nav aria-label="Tools">${nav}</nav>
  <div class="rail-end">${spendMeter(spend)}</div>
</aside>
<button class="overlay" aria-label="Close menu" tabindex="-1" data-toggle-rail></button>
<div class="surface">
  <header class="top">
    <button class="icon-btn" data-toggle-rail aria-label="Toggle navigation" aria-controls="rail" title="Toggle sidebar">${icon('panel',18)}</button>
    <span class="crumb"><span>Workspace</span><i>/</i>${selected[1]}</span>
    <div class="top-end"><span class="local"><i></i>Local workspace</span>
      <button class="icon-btn" id="theme" aria-label="Switch to light mode" title="Switch to light mode">${icon('sun',18)}${icon('moon',18)}</button></div>
  </header>
  <main class="shell" id="main">${content}</main>
</div>
<dialog id="palette" aria-label="Find a tool">
  <div class="search-row">${icon('search',19)}<input type="search" placeholder="Find a tool…" aria-label="Filter tools" autocomplete="off"><button data-close-command class="icon-btn" aria-label="Close search">${icon('close')}</button></div>
  <nav aria-label="Results">${links.map(tool=>item(tool,active)).join('')}</nav>
  <p hidden>No matching tools</p>
  <footer><span><kbd>↑</kbd> <kbd>↓</kbd> Move</span><span><kbd>↵</kbd> Open</span><span><kbd>Esc</kbd> Close</span></footer>
</dialog>
</body></html>`;
}

function card(row,path,threadId) {
  const links=actionLinks(row.author_id,row.post_id);
  const text=decodePostText(row.text);
  const published=new Date(row.created_at);
  const type=threadId?'Reply':networkingInvitation(text)?'Looking to connect':'Introduction';
  return `<li class="card candidate" data-post="${escape(row.post_id)}">
    <div class="meta"><strong>${type}</strong>${row.verified?`<span class="verified" aria-label="Verified author" title="Verified author">${icon('verified',16)}</span>`:''}
      <time datetime="${escape(row.created_at)}" title="${escape(published.toLocaleString())}">${day.format(published)} · ${time.format(published)}</time>
      <a class="original" href="${escape(links.original)}" target="_blank" rel="noopener noreferrer">${threadId?'Open reply':'Original post'} ${icon('link',14)}</a></div>
    <p class="post" dir="auto">${escape(text)}</p>
    <div class="actions">
      <div class="x-links">
        <a href="${escape(links.reply)}" target="_blank" rel="noopener noreferrer">${icon('replies',16)} Reply</a>
        <a href="${escape(links.follow)}" target="_blank" rel="noopener noreferrer">${icon('user',16)} Follow</a>
      </div>
      <div class="decisions">
        <form class="decision" method="post" action="${path}/skip/${escape(row.post_id)}"><button type="submit">Skip</button></form>
        <form class="decision" method="post" action="${path}/done/${escape(row.post_id)}"><button class="done" type="submit">${icon('tick',15)}Done</button></form>
      </div>
    </div>
  </li>`;
}

function startThread(threads,disabled,budget) {
  return `<form class="scan thread-form" method="post" action="/replies">
  <label for="post-url">X post link</label>
  <div class="thread-input">
    <input id="post-url" name="postUrl" type="url" inputmode="url" autocomplete="off" maxlength="512" required placeholder="https://x.com/username/status/…">
    <button class="primary" type="submit"${disabled}>${icon('scan')}Scan replies</button>
  </div>
  <div class="thread-options">
    <label class="verified-option"><input type="checkbox" name="verifiedOnly" checked> Verified authors only</label><span>${budget}</span>
  </div>
</form>
${threads.length?`<section class="recent-threads" aria-labelledby="recent-threads">
  <h2 id="recent-threads">Recent threads</h2>
  <ul>${threads.map(({thread_id:id,searched_at:searched})=>`<li>
    <a href="/replies/${escape(id)}">Post ${escape(id)}</a>
    <time datetime="${escape(searched)}">${day.format(new Date(searched))}</time>
  </li>`).join('')}</ul>
</section>`:''}`;
}
function setup() {
  return `<section class="setup connect">
    <div class="setup-title">${icon('key',19)}<h2>Connect your X developer app</h2></div>
    <ol class="steps"><li><div>Create a local settings file.<div class="command"><code>cp -n .env.example .env</code><button aria-label="Copy setup command" data-command-text="cp -n .env.example .env" class="icon-btn">${icon('copy',16)}</button></div></div></li>
    <li><div>Set <code>X_BEARER_TOKEN</code> in <code>.env</code> using your <a href="https://console.x.com/" target="_blank" rel="noreferrer">developer console ${icon('link',14)}</a>. Keep the token private.</div></li>
    <li><div>Restart with <code>npm start</code> and choose a scan.</div></li></ol>
    <p class="setup-note">Only scans use X credits here. Reviewing saved posts is free. <a href="https://docs.x.com/x-api/getting-started/pricing" target="_blank" rel="noreferrer">X pricing ${icon('link',13)}</a></p>
  </section>`;
}
export function reviewPage({ rows, verifiedOnly, replies, threadId, threads, used, limit, scanMills, spend, notice, error }) {
  const verified=rows.filter(row=>row.verified);
  const visible=verifiedOnly ? verified : [...verified,...rows.filter(row=>!row.verified)];
  const threadPath=threadId?`/replies/${escape(threadId)}`:'';
  const path=`${threadPath}/${verifiedOnly?'verified':'all'}`;
  const scanLabel=`${verifiedOnly?'Scan verified':'Scan all'}${threadId?' replies':''}`;
  const hasKey=Boolean(process.env.X_BEARER_TOKEN);
  const readsLeft=limit-used;
  const disabled=!hasKey||readsLeft<10?' disabled':'';
  const budget=`Est. up to ${price(scanMills)} · ${scanMills/rates.post} posts`;
  const title=replies?'Reply scout':'Review queue';
  const isStart=replies&&!threadId;
  const subtitle=isStart?'Find people who replied directly to a post.':threadId?'One reply per account. Open the thread for context.':'Builders introducing themselves or looking to connect.';
  const feedback=`<p class="notice" role="status" id="notice">${escape(notice??'')}</p>${error?`<p class="error" role="alert">${escape(error)}</p>`:''}`;
  return reviewShell(title,replies?'replies':'scout',`
  <section class="heading" aria-labelledby="title">
    <div><h1 id="title" tabindex="-1">${title}</h1><p>${subtitle}</p>
      ${threadId?`<div class="thread-links"><a href="https://x.com/i/status/${escape(threadId)}" target="_blank" rel="noopener noreferrer">Original thread ${icon('link',14)}</a><a href="/replies">Scan another post</a></div>`:''}
    </div>
    ${isStart?'':`<form class="scan" method="post" action="${path}/scan">
      <button class="primary" type="submit"${disabled}>${icon('scan')}${scanLabel}</button><span>${budget}</span></form>`}
  </section>
  ${!hasKey?(rows.length||threads?.length&&replies?`<details class="setup reconnect"><summary>Connect X to run new scans</summary>${setup()}</details>`:setup()):''}
  ${isStart?feedback+startThread(threads,disabled,budget):!hasKey&&!rows.length?feedback:`<div class="toolbar">
    <nav class="tabs" aria-label="Queue filters">
      <a href="${threadPath||'/'}"${verifiedOnly?' aria-current="page"':''}>Verified <span id="verified-count">${verified.length}</span></a>
      <a href="${threadPath}/all"${verifiedOnly?'':' aria-current="page"'}>${threadId?'All replies':'All candidates'} <span id="all-count">${rows.length}</span></a>
    </nav>
    ${visible.length?`<div class="switcher" role="group" aria-label="Queue view">
      <button data-view="list" aria-label="List view" title="List view" aria-pressed="true">${icon('list')}</button>
      <button data-view="focus" aria-label="Focus view" title="Focus on one post" aria-pressed="false">${icon('focus')}</button>
    </div>`:''}
  </div>
  ${feedback}
  <ol class="queue" id="queue">${visible.map(row=>card(row,path,threadId)).join('\n')}</ol>
  <div id="pager" hidden>
    <button class="icon-btn" aria-label="Previous post" title="Previous post (K)" data-prev>${icon('left')}</button>
    <span aria-live="polite"></span>
    <button class="icon-btn" aria-label="Next post" title="Next post (J)" data-next>${icon('right')}</button>
  </div>
  <div class="empty" id="empty"${visible.length?' hidden':''}>
    ${icon(threadId?'replies':'scout',25)}<h2>${verifiedOnly?`No verified ${threadId?'replies':'candidates'} to review`:'You’re caught up'}</h2>
    <p>${!hasKey?'Connect your app to run the first search.':readsLeft<10?'The daily allowance is used up. It resets at midnight UTC.':`Use ${scanLabel} to look for more ${threadId?'replies':'introductions'}.`}</p>
  </div>`}`,spend);
}
