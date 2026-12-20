const UI = (() => {
  const M = BreakoutsModel;
  const manifest = globalThis.chrome?.runtime?.getManifest?.();
  const escape = (value) =>
    String(value).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const paths = {
    expand: 'M9 5l7 7-7 7',
    bolt: 'M13 2 4 14h7l-1 8 10-13h-8z',
    share: 'M12 15V3m-5 5 5-5 5 5M5 11H3v10h18V11h-2',
    link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 4a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    download: 'M4 16v5h16v-5M12 3v12m-5-5 5 5 5-5',
    search: 'M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
    reply: 'M20 11a8 8 0 0 1-8 8H5l1-3a8 8 0 1 1 14-5z',
    down: 'M12 4v16m-7-7 7 7 7-7',
    trend: 'M3 17l6-6 4 4 8-10m-7 0h7v7',
    settings: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h2m4 0h12M7 4v4m10 2v4M5 16v4',
    back: 'M20 12H4m7-7-7 7 7 7',
    next: 'M4 12h16m-7-7 7 7-7 7',
    external: 'M8 16 19 5m-9 0h9v9M5 6H3v15h15v-2',
    book: 'M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z',
    pause: 'M8 5v14m8-14v14',
    refresh: 'M20 5v5h-5M4 19v-5h5m11-4a8 8 0 0 0-15-2m-1 6a8 8 0 0 0 15 2',
    locate: 'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 11v2',
    lock: 'M6 10h12a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1M8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
    views: 'M3 20V12m6 8V5m6 15v-9m6 9V2',
    bin: 'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
    plus: 'M12 5v14M5 12h14',
    cross: 'M5 5l14 14M19 5 5 19',
    done: 'M5 12l5 5L20 6',
    play: 'M6 4v16l13-8z',
    pin: 'M4 5h16M7 12h10M10 19h4',
  };
  const icon = (name) =>
    `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
  const btn = (act, label, content, cls = '', value = '') =>
    `<button type="button" class="${cls}" data-act="${act}" data-value="${escape(value)}" ${['matches', 'early', 'all', 'preset', 'signal', 'shelf'].includes(act) ? 'aria-pressed="' + cls.split(' ').includes('selected') + '"' : ''} aria-label="${escape(label)}" title="${escape(label)}">${content}</button>`;
  const small = (act, label, sym, val = '') => btn(act, label, icon(sym), 'square', val);
  const primary = (act, label, sym = 'next') => btn(act, label, label + ' ' + icon(sym), 'primary wide');
  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const fmt = (n) => (n == null ? '—' : compact.format(n));
  const exact = (n) => n.toLocaleString('en');
  const ratio = (n) => (n < 0.1 && n > 0 ? '&lt;0.1×' : M.multiple(n) + '×');
  const elapsed = (ms) => {
    const min = Math.max(0, Math.floor((Date.now() - ms) / 60000));
    return min < 1
      ? 'now'
      : min < 60
        ? min + 'm'
        : min < 1440
          ? Math.floor(min / 60) + 'h'
          : Math.floor(min / 1440) + 'd';
  };
  function header(s, r) {
    const secondary = s.screen !== 'main';
    const status =
      !secondary && r && s.page.type === 'feed'
        ? btn(
            'refresh',
            'Refresh ' + (s.page.listName || 'For You') + ' · ' + r.loaded + ' loaded · ' + r.all.length + ' this session',
            s.page.listId
              ? '<span class="list-name">' + escape(s.page.listName) + '</span> · ' + r.loaded + ' loaded'
              : r.loaded + ' loaded · ' + r.all.length + ' this session',
            'session-count'
          )
        : '';
    const tools = secondary
      ? ''
      : (s.settings.enabled && !s.demo
          ? btn('pause', 'Pause reading', icon('pause') + 'Pause', 'subtle pause')
          : '') +
        (s.settings.enabled && (s.feed || s.saved.size) ? small('search', 'Search posts  /', 'search') : '') +
        (s.settings.enabled ? small('library', 'Saved posts and creators', 'book') : '') +
        small('settings', 'Settings', 'settings');
    return `${s.demo ? '<div class="sample"><span>Sample data</span>' + (s.screen === 'main' && s.feed ? btn('simulate', 'Simulate a new flag', '✦ Add a flag', 'text') : '') + btn('exit', 'Exit demo', 'Exit ' + icon('cross'), 'text') + '</div>' : ''}
      <header>${secondary ? small('back', 'Back', 'back') : '<svg class="brand-mark" width="24" height="24" viewBox="3 4 58 56" fill="currentColor" aria-hidden="true"><path d="M7 29.5C26 30 42 23 56 10C52 26 37 36 23 37C16 37 11 35 7 29.5Z" opacity="1"/><path d="M13.5 41Q34 42 51 29C46 40 39 45 31 47C24 48.5 18 47 13.5 41Z" opacity="0.82"/><path d="M22 51Q35 52 45 43C40 54 30 58 22 51Z" opacity="0.62"/></svg>'}
      <div class="identity"><h1>${secondary ? (s.screen === 'settings' ? 'Settings' : 'Saved') : 'Breakouts'}</h1>${status}</div>${tools}</header>`;
  }
  function welcome(s) {
    const paused = s.paused;
    const heights = [9, 12, 16, 5, 11, 8, 7, 10, 9, 13, 18, 8, 6, 9, 11, 13, 10, 120];
    return `<main class="welcome">
    <div class="poster">
      <div class="poster-title"><span>${icon('trend')} Breakout</span>Example</div>
      <div class="factor">12× <span>usual views</span></div>
      <svg viewBox="0 0 300 132" role="img" aria-label="Example post with 12,000 views against a creator median of 1,000">
        ${[28, 56, 84].map((y) => `<path stroke="var(--line)" stroke-dasharray="2 5" d="M1 ${y}H298"/>`).join('')}
        ${heights.map((v, i) => `<rect class="column" style="animation-delay:${i * 28}ms" x="${i * 16.8}" y="${126 - v}" width="11.5" height="${v}" rx="3.5" fill="${i === 17 ? 'var(--green)' : 'var(--columns)'}"/>`).join('')}
        <path stroke="var(--muted)" stroke-dasharray="3 4" d="M0 116H281"/>
        <path d="M263 10v17m-8-9h16m-26 14v9m-4-4h8" stroke="var(--green)" stroke-width="2.4" stroke-linecap="round"/>
      </svg>
      <div class="poster-base"><span>Typical 1K</span><strong>12K views ↗</strong></div>
    </div>
    <h2>${paused ? 'Breakouts is paused' : 'Spot rising posts <span>while you scroll.</span>'}</h2>
    <p>${paused ? 'Resume on For You or a List to start a fresh session.' : 'See views as you scroll For You or X Lists. Amber marks fast-moving posts. Green means a post is beating a saved creator’s usual reach.'}</p>
    ${primary('enable', paused ? 'Resume on X' : 'Enable Breakouts')}
    ${btn('demo', 'Try an interactive demo', icon('play') + 'Try an interactive demo', 'outline wide try')}
    <div class="privacy">${icon('lock')}<span>While enabled and open, this panel reads posts in For You, X Lists and creator profiles. Each List gets its own comparison. Everything stays on this device. Only your settings and saves persist.</span></div>
    </main>`;
  }
  function avatar(h) {
    return `<span aria-hidden="true" class="avatar">${escape(h.slice(0, 1).toUpperCase())}</span>`;
  }
  function timeSpan(ms) {
    const sec = Math.max(1, Math.round(ms / 1000));
    if (sec < 60) return sec + 's';
    if (sec < 3600) return Math.floor(sec / 60) + 'm' + (sec % 60 ? ' ' + (sec % 60) + 's' : '');
    return (
      Math.floor(sec / 3600) +
      'h' +
      (Math.floor((sec % 3600) / 60) ? ' ' + Math.floor((sec % 3600) / 60) + 'm' : '')
    );
  }
  function card(s, p) {
    const f = s.feed;
    const h = escape(p.handle);
    const saved = s.saved.has(p.id);
    const fresh = s.view !== 'all' && s.page.type === 'feed' && f.pending.has(p.id);
    const selected = f.selected === p.id;
    const creator = p.flag === 'creator';
    const explanation = creator
      ? 'Against ' + fmt(p.median) + ' typical views across ' + p.count + ' other saved posts.'
      : 'Average views per hour vs ' + fmt(p.reference) + '/h across ' + p.peerCount + ' other recent posts.';
    const action = p.live
      ? btn('find', 'Find this post in ' + (f.isList ? 'this List' : 'For You'), icon('locate') + 'Find', 'text find', p.id)
      : s.page.type === 'post' && s.page.id === p.id
        ? '<small>Open now</small>'
        : btn(
            'post',
            'X unloaded this post. Open in a new tab',
            'Open ' + icon('external'),
            'text find',
            p.id
          );
    const factor = p.flag ? ratio(M.strength(p)) : null;
    const signal = p.flag
      ? btn(
          'breakdown',
          (creator ? 'Breakout' : 'High pace') + ' · ' + factor + '. Why this post? ' + explanation,
          `<span><b>${factor}</b> ${creator ? 'usual views' : f.isList ? 'list pace' : 'feed pace'}</span>${icon('expand')}`,
          'flagline',
          p.id
        )
      : p.score != null
        ? btn(
            'breakdown',
            'See the comparison for @' + p.handle,
            ratio(p.score) + ' usual ' + icon('expand'),
            'plain-ratio',
            p.id
          )
        : p.views != null
          ? btn(
              'learn',
              'Compare @' + p.handle + ' with their usual views',
              icon('plus') + 'Compare',
              'text learn',
              p.handle
            )
          : '';
    const replies =
      p.replies == null
        ? ''
        : `<span title="${exact(p.replies)} replies">${fmt(p.replies)} ${p.replies === 1 ? 'reply' : 'replies'}</span>`;
    const timeLabel =
      !p.live && s.page.type !== 'post' ? 'Earlier · last seen ' + elapsed(p.lastSeen) : 'Post age';
    const early =
      p.early && s.view !== 'early'
        ? '<span class="early-tag" title="Early" aria-label="Early">' + icon('bolt') + '</span>'
        : '';
    const savedBtn = btn(
      saved ? 'unbookmark' : 'bookmark',
      saved ? 'Remove from saved posts' : 'Save post and excerpt on this device',
      icon('book'),
      'square save-post' + (saved ? ' marked' : ''),
      p.id
    );
    return `<article data-id="${escape(p.id)}" data-signal="${p.flag || ''}" class="${selected ? 'chosen' : ''}">
      <div class="author">${fresh ? '<span class="fresh" role="img" aria-label="New" title="New"></span>' : ''}<strong title="@${h}">@${h}</strong><time title="${timeLabel}">${elapsed(p.createdAt)}</time>${early}${signal}</div>
      ${p.text ? '<p dir="auto">' + escape(p.text) + '</p>' : ''}
      <div class="foot">
        <div class="metrics" title="${timeLabel}"><span title="${p.views == null ? 'Views unavailable' : exact(p.views) + ' views'}"><b>${fmt(p.views)}</b> views</span>${replies}</div>
        <span class="grow"></span>${action}${p.live && !p.flag && p.score == null ? small('post', 'Open post in a new tab', 'external', p.id) : ''}${savedBtn}
      </div></article>`;
  }
  function waiting(s, r) {
    const f = s.feed;
    // Unpacked installs can load new panel files while the old manifest and
    // its original content scripts are still registered with Chrome.
    if (!s.demo && manifest && !manifest.content_scripts?.some(entry =>
      entry.world === 'MAIN' && entry.js?.includes('post-views.js')
    ))
      return `<div class="watching"><h2>Reload Breakouts</h2><p>Chrome is still running version ${escape(manifest.version)}. In chrome://extensions, click Reload on Breakouts for X. Then refresh this X tab and reopen the panel.</p></div>`;
    if (!r.all.length)
      return `<div class="empty"><h2>Waiting for posts</h2><p>Scroll ${f.isList ? 'this List' : 'For You'} to load posts.</p>${btn('refresh', 'Refresh posts', 'Refresh', 'outline')}</div>`;
    if (r.all.length >= 3 && r.all.every((post) => post.views == null))
      return `<div class="watching"><h2>View counts unavailable</h2><p>Breakouts needs views to compare posts. Try reloading X or open a post to check its count.</p>${btn('all', 'See loaded posts', 'See loaded posts ' + icon('next'), 'text')}</div>`;
    const early = s.view === 'early';
    const recent = r.all.filter((p) => p.rate != null).length;
    const needed = M.pacePeers + 1;
    const warming = s.settings.paceEnabled && !early && f.filter !== 'creator' && recent < needed;
    const message = warming
      ? `Scroll ${f.isList ? 'this List' : 'For You'} to compare pace · ${recent} of ${needed} posts`
      : f.filter
        ? 'Change the filter to see other flags.'
        : early
          ? 'Keep scrolling for early conversations.'
          : s.settings.paceEnabled
            ? 'Keep scrolling to spot posts that stand out.'
            : 'Compare a creator in Top views.';
    return `<div class="watching">
      <h2>${f.filter ? 'No matches for this filter' : early ? 'No early flags yet' : 'No flags yet'}</h2><p>${message}</p>
      ${warming ? `<progress aria-label="Posts for pace comparison" max="${needed}" value="${recent}"></progress>` : ''}
      ${early || f.filter ? btn('matches', 'See all flags', 'See all flags', 'text') : btn('all', 'Show top views', 'See top views ' + icon('next'), 'text')}</div>`;
  }
  function feed(s, r) {
    const f = s.feed,
      linked = s.page.type === 'post';
    const { all, flagged } = r;
    const early = flagged.filter((p) => p.early);
    const posts =
      s.view === 'all'
        ? all
        : s.view === 'early'
          ? early
          : flagged.filter((p) => !f.filter || p.flag === f.filter);
    const pending = linked ? [] : M.pendingFor(f, r, s.view);

    const count = flagged.filter((p) => p.match).length;
    const speed = flagged.length - count;
    const chip = (name, text) =>
      btn(
        'signal',
        'Show ' + text,
        '<span>' + text + '</span>',
        name + '-key' + (f.filter === name ? ' selected' : ''),
        name
      );
    const nav = (name, label, n) =>
      btn(
        name,
        label,
        label + (n == null ? '' : '<span class="badge">' + n + '</span>'),
        s.view === name ? 'selected' : ''
      );
    const more = posts.length - s.limit;
    const next = pending[0];
    const jump =
      linked || s.view === 'all'
        ? ''
        : next
          ? btn(
              'new',
              'Review @' + next.handle + ' · ' + pending.length + ' new',
              pending.length + ' new' + icon('next'),
              'incoming',
              next.id
            )
          : btn('next', 'Next flag in ' + (f.isList ? 'this List' : 'For You'), 'Next flag' + icon('down'), 'next-flag');
    const filters =
      s.view === 'matches'
        ? '<div class="legend">' +
          chip('creator', count + ' breakout' + (count === 1 ? '' : 's')) +
          (s.settings.paceEnabled ? chip('pace', speed + ' high pace') : '') +
          '</div>'
        : s.view === 'early'
          ? btn(
              'earlySettings',
              'Adjust Early filters',
              'Under ' +
                (s.settings.earlyMinutes === 30 ? '30m' : s.settings.earlyMinutes / 60 + 'h') +
                ' · up to ' +
                s.settings.earlyReplies +
                (s.settings.earlyReplies === 1 ? ' reply' : ' replies') +
                icon('settings'),
              'early-settings'
            )
          : '';
    return `<div class="sticky">
      ${linked ? '<div class="context">' + btn('return', 'Back to feed', icon('back') + 'Back to feed', 'text') + '<span class="muted">· Session snapshot</span></div>' : ''}
      <nav aria-label="Post ranking">${nav('matches', 'Flagged', flagged.length)}${nav('early', 'Early', early.length)}${nav('all', 'Top views')}</nav>
      ${filters ? '<div class="filter">' + filters + '<div aria-live="polite">' + jump + '</div></div>' : ''}
      </div>
      <main class="feed">
        ${
          posts.length
            ? posts
                .slice(0, s.limit)
                .map((p) => card(s, p))
                .join('')
            : waiting(s, r)
        }
        ${more > 0 ? btn('more', 'Show more posts', 'Show ' + Math.min(30, more) + ' more of ' + posts.length, 'outline wide') : ''}
        <footer class="session-end">${all.length === M.sessionLimit ? 'Latest 2,000 posts' : 'Cleared on pause or close'} · ${btn('explain', 'How flags work', 'How it works', 'text how')}</footer>
      </main>`;
  }
  function searchHits(posts) {
    return posts
      .map(
        (p) => `<button type="button" class="hit-row" data-id="${escape(p.id)}">
      <span class="hit-title">@${escape(p.handle)}<small>${p.flag ? ratio(M.strength(p)) + (p.flag === 'creator' ? ' usual' : ' pace') : p.savedAt ? 'Saved' : fmt(p.views) + ' views'}</small></span>
      <span dir="auto">${escape(p.text || 'No visible caption')}</span></button>`
      )
      .join('');
  }
  function insight(p, demo, imageMode, saved) {
    const header = `<div class="detail-title"><h2 id="insight-title">${imageMode ? 'Share this find' : p.flag ? 'Why this post?' : 'Post details'}</h2>${small('close', 'Close', 'cross')}</div>`;
    const link = demo ? '' : btn('copyLink', 'Copy post link', icon('link') + 'Copy post link', 'text wide');
    if (imageMode)
      return (
        header +
        `<canvas aria-label="Share card for @${escape(p.handle)}, ${ratio(M.strength(p))} ${p.flag === 'creator' ? 'usual views' : p.isList ? 'list pace' : 'feed pace'}"></canvas>
      <p class="note">${demo ? 'Fictional example.' : 'Includes the handle, excerpt and counts shown here.'} Nothing is posted to X.</p>
      ${btn('copyImage', 'Copy image', icon('share') + 'Copy image', 'primary wide')}
      ${btn('download', 'Save PNG', icon('download') + 'Save PNG', 'outline wide try')}${link}
      <div role="status" class="result"></div>`
      );
    function comparison(creator) {
      const value = creator ? p.views : p.rate;
      const base = creator ? p.median : p.reference;
      const n = creator ? p.score : p.pace;
      if (n == null || base == null) return '';
      const unit = creator ? '' : '/h';
      const bar = (
        label,
        amount,
        dim
      ) => `<div class="stat"><span>${label}</span><b>${exact(Math.round(amount * 10) / 10)}${unit}</b></div>
        <div class="scale"><i class="${dim ? 'dim' : ''}" style="width:${Math.max(0.5, (100 * amount) / Math.max(value, base))}%"></i></div>`;
      return `<div class="evidence ${creator ? 'green' : 'amber'}"><h3>${ratio(n)} ${creator ? 'usual views' : p.isList ? 'list pace' : 'feed pace'}</h3>
        ${bar('This post', value, false)}${bar(creator ? 'Creator median' : p.isList ? 'List median' : 'Feed median', base, true)}
        <p>${
          creator
            ? 'Compared with ' +
              p.count +
              ' other saved posts, aged 2–90 days. Younger posts have had less time to collect views.'
            : 'Average views per hour vs ' +
              p.peerCount +
              ' other recent posts when first compared. Posts under 30 minutes count as 30 minutes.'
        }</p>
        </div>`;
    }
    const creator = comparison(true),
      pace = comparison(false);
    return (
      header +
      `<div class="author">${avatar(p.handle)}<strong>@${escape(p.handle)}</strong><time>${elapsed(p.createdAt)}</time>${p.early ? '<span class="early-tag">Early</span>' : ''}</div>
    <p class="excerpt">${escape(p.text || 'No visible caption')}</p>
    <div class="metrics">${fmt(p.views)} views ${p.replies != null ? '· ' + fmt(p.replies) + ' replies' : ''}</div>
    <div class="detail-actions">
      ${btn('savePick', saved ? 'Remove from saved posts' : 'Save for later', icon('book') + (saved ? 'Saved' : 'Save for later'), 'outline' + (saved ? ' marked' : ''))}
      ${demo ? '' : btn('openPick', 'Open post in a new tab', 'Open post ' + icon('external'), 'outline')}
    </div>
    ${p.gain ? '<p class="observed">+' + exact(p.gain.delta) + ' views in ' + timeSpan(p.gain.ms) + ' between readings</p>' : ''}
    ${p.flag === 'pace' ? pace + creator : creator + pace}
    ${p.score == null && p.flag ? btn('learnPick', 'Compare @' + p.handle + ' with their usual views', icon('plus') + 'Compare @' + escape(p.handle), 'outline wide try') : ''}
    ${p.flag ? btn('snapshot', 'Create a share card', icon('share') + 'Create a share card', 'text wide try', p.id) : ''}${link}
    <div role="status" class="result"></div>`
    );
  }
  function profile(s) {
    const h = s.page.handle,
      list = M.mergeSamples(s.history.get(h) || [], s.samples);
    const { count, median } = M.baseline(list, null);
    const ready = !!median && !!s.samples.length;
    const source = s.sessions.get(s.helper?.source) || (s.demo ? s.sessions.get(null) : null);
    const target = source?.posts.get(source.selected);
    const b = M.baseline(list, target?.id);
    const comparison =
      target?.handle === h && target.views != null && b.median
        ? `<p class="comparison">Your pick · <b>${fmt(target.views)} views</b> · ${ratio(target.views / b.median)} typical<br>Compared with ${b.count} older posts</p>`
        : '';
    return `<main class="profile">
      ${s.returnId ? btn('return', 'Back to feed', icon('back') + 'Back to feed', 'text return') : ''}
      <div class="who">${avatar(h)}<h2>@${escape(h)}</h2></div>
      <div class="measure"><span>Typical views</span><strong>${fmt(median)}</strong>
      <progress max="5" value="${Math.min(5, count)}"></progress>
      <div>${count} eligible post${count === 1 ? '' : 's'} · ${count < 5 ? 5 - count + ' more needed' : !median ? 'Waiting for a positive median' : !s.samples.length ? 'Saved history' : 'Ready'}</div></div>
      ${comparison}<p>${!ready ? 'Scroll the Posts tab to find more eligible posts. ' : count >= 20 ? 'Full sample. ' : 'Ready to save. Scroll for up to 20 examples. '}We use the median views of posts from 2–90 days ago. Recognizable replies, reposts and pins are skipped.</p>
      <button class="primary wide" data-act="save" ${ready ? '' : 'disabled'}>${icon('book')}${s.returnId ? 'Save &amp; return to feed' : 'Save creator'}</button>
      <p class="note">Saves this handle, post IDs, dates and counts locally. ${s.returnId && !s.demo ? 'Returning closes this helper tab if untouched.' : 'Five other examples are needed for a score.'}</p>
      ${
        count
          ? '<h3>Sample views</h3>' +
            list
              .slice(0, 20)
              .map(
                (p) =>
                  '<div class="line"><span>' +
                  elapsed(p.createdAt) +
                  ' ago</span><strong>' +
                  exact(p.views) +
                  '</strong></div>'
              )
              .join('')
          : ''
      }
    </main>`;
  }
  function library(s) {
    const rows = [...s.history]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([h, list]) => {
        const b = M.baseline(list, null);
        return `<div class="creator">${avatar(h)}<div><strong>@${escape(h)}</strong><small>${b.median ? fmt(b.median) + ' typical' : 'Needs more posts'} · ${b.count} samples</small></div>
        ${small('learn', 'Update @' + h, 'refresh', h)}${small('forget', 'Forget @' + h, 'bin', h)}</div>`;
      });
    const isPosts = s.libraryTab === 'posts';
    const saved = [...s.saved.values()].reverse().map(
      (p) => `<article data-id="${escape(p.id)}">
      <div class="author">${avatar(p.handle)}<strong>@${escape(p.handle)}</strong><time>${elapsed(p.savedAt)}</time></div>
      <p dir="auto">${escape(p.text || 'Post by @' + p.handle)}</p>
      <div class="foot">${btn('post', 'Open saved post in a new tab', 'Open post ' + icon('external'), 'text', p.id)}
      <span class="grow"></span>${btn('unbookmark', 'Remove from saved posts', icon('book') + 'Saved', 'text marked', p.id)}</div>
      </article>`
    );
    return `<main><nav aria-label="Saved items">${btn('shelf', 'Saved posts', 'Posts · ' + saved.length, isPosts ? 'selected' : '', 'posts')}${btn('shelf', 'Saved creators', 'Creators · ' + rows.length, isPosts ? '' : 'selected', 'creators')}</nav>
    ${
      isPosts
        ? '<p>' +
          (saved.length
            ? s.demo
              ? 'Saved only in this demo.'
              : 'Saved on this device. Open a post for the latest counts.'
            : 'Use the bookmark on a card to save its link and excerpt here.') +
          '</p>' +
          saved.join('')
        : '<p>' +
          (rows.length
            ? 'Update a creator’s typical views from their profile. Samples expire after 90 days.'
            : 'No saved creators yet. Choose Compare on a post or visit a creator’s Posts tab.') +
          '</p>' +
          rows.join('')
    }</main>`;
  }
  function settings(s) {
    const { multiplier, minViews, badges, paceEnabled } = s.settings;
    return `<main><form id="settings">
      <label class="appearance">Appearance<select id="theme">${['dark', 'light', 'system'].map((t) => '<option value="' + t + '" ' + (t === s.settings.theme ? 'selected' : '') + '>' + { dark: 'Dark', light: 'Light', system: 'System' }[t] + '</option>').join('')}</select></label>
      <h2>Flagging rules</h2>
      <label class="check"><input id="badges" type="checkbox" ${badges ? 'checked' : ''}>Show flags directly on X</label>
      <label class="check"><input id="pace" type="checkbox" ${paceEnabled ? 'checked' : ''}>Flag high pace across the feed</label>
      <p class="note">Both minimums apply to each flag. Green compares views to the creator’s median. Amber compares views per hour to the feed median and must beat at least ${M.pacePercentile}% of the other posts.</p>
      <label for="multiplier">Minimum multiple</label>
      <div class="presets">${[2, 3, 5, 10].map((n) => btn('preset', n + '×', n + '×', multiplier === n ? 'selected' : '', n)).join('')}</div>
      <input id="multiplier" type="number" step="0.1" min="1" max="1000" required value="${multiplier}">
      <label for="minViews">Minimum views</label>
      <input id="minViews" type="number" min="0" max="1000000000" required value="${minViews}">
      <h3 id="early-rules">Early conversations</h3>
      <div class="early-form">
      <label>Post age<select id="earlyMinutes">${[30, 60, 120, 240, 360].map((m) => '<option value="' + m + '" ' + (m === s.settings.earlyMinutes ? 'selected' : '') + '>Under ' + (m === 30 ? '30m' : m / 60 + 'h') + '</option>').join('')}</select></label>
      <label>Max replies<input type="number" id="earlyReplies" min="0" max="10000" required value="${s.settings.earlyReplies}"></label>
      </div>
      <p class="note">Only flagged posts with a visible reply count can appear in Early.</p>
      <p class="note">Next flag jumps to a loaded match without hiding other posts.</p>
      <button class="primary wide">Save settings</button>
    </form>
    <section><h2>Session &amp; local data</h2>
    ${s.page.type === 'feed' ? btn('reset', 'Start a new session', icon('refresh') + 'Start a new session', 'outline wide try') : ''}
    <p>For You and each List have separate sessions. Up to 2,000 posts across the last 12 feeds in this tab stay in memory until you pause or close the panel. Saved post excerpts, creator stats and preferences persist locally. Samples expire after 90 days.</p>
    ${btn('clear', 'Clear saved creators', icon('bin') + 'Clear creators (' + s.count + ')', 'outline red wide')}
    ${s.savedCount ? btn('clearPosts', 'Clear saved posts', icon('bin') + 'Clear saved posts (' + s.savedCount + ')', 'outline red wide try') : ''}
    ${!s.demo && s.settings.enabled ? btn('pause', 'Pause Breakouts', icon('pause') + 'Pause Breakouts', 'text wide try') : ''}
    </section>
      <details><summary>Keyboard shortcuts</summary>
      <p>With the panel focused, press / to search, J or K to move between posts, F to find or open, S to save or remove and I for the comparison. Escape closes a dialog.</p></details>
      <details><summary>How scoring works</summary>
      <p>High pace uses views per hour at observation, with a 30-minute minimum age for the calculation. We compare with at least ${M.pacePeers} other posts seen within their first 24 hours. A high pace must beat at least ${M.pacePercentile}% of them. The benchmark stays fixed for that post. This measures average pace since publication.</p>
      <p>A creator’s score is current views divided by a creator’s median. A 6,000-view post against a 1,200-view median scores 5×. New posts may need time to reach that mark.</p>
      <p>Choose Compare, scroll the creator’s Posts tab, then save. We use up to 20 posts from 2–90 days ago. A post never counts toward its own comparison.</p>
      <p>To update a creator, choose the refresh arrow in Saved creators. Changing X accounts in the same Chrome profile keeps your saved creators.</p>
      </details><div class="version"><a href="privacy.html" target="_blank" rel="noopener noreferrer">Privacy policy</a><br>Breakouts ${escape(manifest?.version || '0.5.7')} · Independent of X</div></main>`;
  }
  function other(s) {
    const type = s.page.type;
    const [title, desc] = {
      waiting: [
        'Waiting for posts',
        'Stay on this tab while X loads. If your posts are already visible, choose For You or a List and click Refresh.',
      ],
      following: [
        'Switch to For You or a List',
        'Choose For You or a pinned List on Home, or open a List directly. Following stays unchanged.',
      ],
      otherTab: ['Choose Posts', 'Open the Posts tab on this profile to learn the creator’s typical views.'],
      other: [
        'Open For You or a List',
        'Rank posts in For You or an X List. Open a creator’s Posts tab to learn their typical views.',
      ],
      loading: ['Connecting…', 'Waiting for the current tab.'],
      offline: [
        'Open X to start',
        'Go to For You, an X List or a creator’s Posts tab. If X was already open when you installed Breakouts, reload that tab once.',
      ],
    }[type] || ['Open X', 'Switch to For You or a List to start.'];
    return `<main class="empty">${icon('views')}<h2>${title}</h2><p>${desc}</p>
    ${type === 'loading' ? '' : type === 'following' || type === 'otherTab' || type === 'waiting' ? btn('refresh', 'Refresh', 'Refresh', 'outline') : primary('home', 'Open X Home', 'external')}
    ${s.returnId ? btn('return', 'Back to feed', 'Back to feed', 'text wide try') : ''}</main>`;
  }
  function render(s, r) {
    return (
      header(s, r) +
      (s.screen === 'settings'
        ? settings(s)
        : s.screen === 'library'
          ? library(s)
          : !s.settings.enabled
            ? welcome(s)
            : s.feed
              ? feed(s, r)
              : s.page.type === 'profile'
                ? profile(s)
                : other(s))
    );
  }
  return { render, insight, searchHits };
})();
