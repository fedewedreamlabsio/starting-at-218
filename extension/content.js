(() => {
  const model = BreakoutsModel;
  const postSelector = 'article';
  const focus = 'data-xbr-focus';
  const reserved =
    /^(home|explore|search|messages|notifications|settings|i|intent|compose|jobs|premium|bookmarks|communities|login|logout|signup|tos|privacy|about)$/i;

  function tabMatches(el, pattern) {
    // X renders two copies of some tab labels to reserve space for bold type.
    return [el?.getAttribute('aria-label'), el?.innerText, el?.textContent].some(
      (text) => text && pattern.test(text.trim().replace(/\s+/g, ' '))
    );
  }

  const listPath = /^\/i\/lists\/([1-9]\d{0,19})\/?$/;
  function pinnedList(tab, timeline) {
    const explicit = listPath.exec(tab.pathname)?.[1] ||
      /^list:([1-9]\d{0,19})$/.exec(timeline)?.[1];
    if (explicit) return explicit;
    if (timeline && timeline !== 'list') return;
    let id;
    const accept = ({ detail }) => {
      if (typeof detail === 'string' && /^[1-9]\d{0,19}$/.test(detail)) id = detail;
    };
    tab.addEventListener('xbr:list', accept);
    try {
      tab.dispatchEvent(new CustomEvent('xbr:read-list'));
    } finally {
      tab.removeEventListener('xbr:list', accept);
    }
    return id;
  }

  function listFeed(listId, label) {
    const listName = label?.innerText?.trim().replace(/\s+/g, ' ').slice(0, 80) || 'X List';
    return { type: 'feed', listId, listName };
  }

  function route(column) {
    const path = location.pathname.replace(/\/$/, '');
    const status = path.match(/^\/[a-z0-9_]{1,15}\/status\/(\d{1,20})$/i);
    if (status) return { type: 'post', id: status[1] };
    const direct = listPath.exec(location.pathname);
    if (!column) return { type: path === '/home' || direct ? 'waiting' : 'other' };
    if (direct) {
      return listFeed(direct[1], column.querySelector('section h1, [role="region"] h1') ||
        column.querySelector('h1, h2'));
    }
    const tabs = [...column.querySelectorAll('[role="tab"]')].filter((tab) => !tab.closest('article'));
    const selected = (el) => el.getAttribute('aria-selected') === 'true';
    if (path === '/home') {
      const current = tabs.find(selected);
      if (!current) return { type: 'waiting' };
      const timeline = current.getAttribute('data-pinned-timeline');
      const listId = pinnedList(current, timeline);
      if (listId) return listFeed(listId, current);
      const isForYou = timeline
        ? timeline === 'for-you'
        : tabMatches(current, /^(for you|per te)(?:\s*\1)?$/i);
      return { type: isForYou ? 'feed' : 'following' };
    }
    const handle = path.slice(1).toLowerCase();
    if (!model.handlePattern.test(handle) || reserved.test(handle)) return { type: 'other' };
    const posts =
      tabs.find((a) => a.pathname?.toLowerCase().replace(/\/$/, '') === path.toLowerCase()) ||
      tabs.find((tab) => tabMatches(tab, /^(posts|post)(?:\s*\1)?$/i));
    if (!posts) return { type: 'other' };
    return { type: selected(posts) ? 'profile' : 'otherTab', handle };
  }

  function ownedBy(article, element) {
    return element.closest(postSelector) === article;
  }

  // Only accept a numeric reply for this specific request. No page messages
  // are forwarded to the service worker or allowed to trigger an action.
  function loadedViews(article, id) {
    let result = null;
    const accept = ({ detail }) => {
      if (typeof detail !== 'string' || detail.length > 37 || !detail.startsWith(id + '/')) return;
      const digits = detail.slice(id.length + 1);
      if (/^\d{1,16}$/.test(digits) && Number.isSafeInteger(Number(digits))) result = Number(digits);
    };
    article.addEventListener('xbr:views', accept);
    try {
      article.dispatchEvent(new CustomEvent('xbr:read-views', { detail: id }));
    } finally {
      article.removeEventListener('xbr:views', accept);
    }
    return result;
  }

  function getViews(article, id) {
    const lang = document.documentElement.lang;
    const counters = [...article.querySelectorAll('a[href*="/analytics"]')].filter(
      (link) => ownedBy(article, link) && !link.closest('[data-testid="quoteTweet"]') &&
        link.pathname.endsWith(`/status/${id}/analytics`)
    );
    const button = [
      ...article.querySelectorAll('[data-testid="analyticsButton"], [data-testid="impressions"]'),
    ].find((element) => ownedBy(article, element) && !element.closest('[data-testid="quoteTweet"]'));
    if (button) counters.push(button);

    const groups = [...article.querySelectorAll('[role="group"]')].filter(
      (g) => ownedBy(article, g) && !g.closest('[data-testid="quoteTweet"]')
    );
    let views = null;
    for (const el of [...counters, ...groups]) {
      views = model.parseViewLabel(el.getAttribute('aria-label'), lang);
      if (views != null) break;
    }
    let displayed = false;
    for (const el of counters) {
      const count = model.parseCount(el.textContent, lang);
      views ??= count;
      if (count != null && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
        displayed = true;
    }
    if (displayed) return { views };
    views ??= loadedViews(article, id);
    if (views == null) return { views };
    // At zero engagement X can omit both the counts ID and group role.
    const reply = [...article.querySelectorAll('[data-engagement-action="reply"]')].find(
      (el) => ownedBy(article, el) && !el.closest('[data-testid="quoteTweet"]') &&
        el.parentElement.querySelector(':scope > [data-engagement-action="like"]')
    );
    const row = reply?.parentElement || groups.find((g) =>
      g.matches('[id$="-counts"]') ||
      g.querySelector('[data-testid="reply"], [data-testid="like"], [data-testid="unlike"]') ||
      (model.parseReplies(g.getAttribute('aria-label'), lang) != null && g.querySelector('button'))
    );
    return { views, row };
  }

  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const exact = new Intl.NumberFormat('en');
  function placeCount(row, views) {
    const host = document.createElement('span');
    host.setAttribute('data-xbr-views', '');
    host.setAttribute('role', 'img');
    const shadow = host.attachShadow({ mode: 'closed' });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    const bars = document.createElementNS(svg.namespaceURI, 'path');
    bars.setAttribute('stroke', 'currentColor');
    bars.setAttribute('stroke-width', '2');
    bars.setAttribute('d', 'M4 20V11 M9 20V4 M14 20V9 M19 20V6');
    svg.append(bars);
    shadow.append(svg, document.createTextNode(compact.format(views)));
    const label = exact.format(views) + (views === 1 ? ' view' : ' views');
    host.setAttribute('aria-label', label);
    host.title = label + ' · Breakouts';
    const actions = [...row.children];
    const like = actions.find((el) => el.matches('[data-engagement-action="like"],[data-testid="like"],[data-testid="unlike"]') ||
      el.querySelector('[data-testid="like"],[data-testid="unlike"]'));
    const after = like || actions[2];
    const color = row.querySelector('button,[role="button"]');
    if (color) host.style.color = getComputedStyle(color).color;
    row.insertBefore(host, after ? after.nextSibling : null);
    return host;
  }

  function postExcerpt(article, id) {
    // Prefer the post body. Translated timelines can expose it as a language-tagged
    // block without the tweetText id. Never substitute a quote or the author line.
    const valid = (node) => {
      if (!ownedBy(article, node) || (!node.textContent.trim() && !node.querySelector('img[alt]')))
        return false;
      const wrapper = node.closest(
        'a,button,[role="button"],[role="link"],[data-testid="quoteTweet"],[data-testid="User-Name"],[hidden],[aria-hidden="true"]'
      );
      return !wrapper || !article.contains(wrapper);
    };
    const primary = [...article.querySelectorAll('[data-testid="tweetText"]')].find(valid);
    const excerpt =
      primary || [...article.querySelectorAll('div[lang][dir],span[lang][dir],p[lang]')].find(valid);
    // X often uses inline images for emoji, including emoji-only captions.
    // Read only the visible post body. Never take alt text from a photo or avatar.
    let raw = excerpt?.textContent || '';
    if (excerpt?.querySelector('img[alt]')) {
      const parts = [];
      const walk = (node) => {
        if (node.nodeType === Node.TEXT_NODE) parts.push(node.data);
        else if (node.nodeName === 'BR') parts.push(' ');
        else if (node.nodeName === 'IMG') {
          if (node.alt && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(node.alt))
            parts.push(node.alt);
        } else node.childNodes.forEach(walk);
      };
      walk(excerpt);
      raw = parts.join('');
    }
    raw = raw.trim().replace(/\s+/g, ' ');
    if (!/[\p{L}\p{N}]/u.test(raw)) {
      const own = (selector) =>
        [...article.querySelectorAll(selector)].some(
          (node) =>
            ownedBy(article, node) && !node.closest('[data-testid="quoteTweet"],[data-testid="User-Name"]')
        );
      const media = own('video,[data-testid="videoPlayer"],a[href*="/status/' + id + '/video/"]')
        ? 'Video'
        : own(
              '[data-testid="tweetPhoto"],img[src*="pbs.twimg.com/media/"],a[href*="/status/' +
                id +
                '/photo/"]'
            )
          ? 'Photo'
          : own('[data-testid="card.wrapper"]')
            ? 'Link'
            : article.querySelector('[data-testid="quoteTweet"],article')
              ? 'Quote post'
              : '';
      if (media) raw = raw ? media + ' · ' + raw : media;
    }
    const chars = Array.from(raw);
    return chars.length > 150 ? chars.slice(0, 149).join('').trimEnd() + '…' : raw;
  }

  function getReplies(article) {
    for (const n of article.querySelectorAll(
      '[data-testid="reply"],button[aria-label],[role="button"][aria-label],[role="group"][aria-label]'
    )) {
      if (!ownedBy(article, n) || n.closest('[data-testid="quoteTweet"]')) continue;
      const lang = document.documentElement.lang;
      const value = model.parseReplies(n.getAttribute('aria-label'), lang);
      if (value != null) return value;
      if (n.dataset.testid === 'reply') {
        const count = model.parseCount(n.textContent, lang);
        if (count != null) return count;
      }
    }
    return null;
  }

  function readPost(article) {
    const pathPattern = /^\/([a-z0-9_]{1,15})\/status\/(\d{1,20})\/?$/i;
    const own = (el) => ownedBy(article, el) && !el.closest('[data-testid="quoteTweet"]');
    const card = article.closest('[role="article"][data-href]');
    const time = [...article.querySelectorAll('time[datetime]')].find(own);
    const status =
      card?.getAttribute('data-href')?.match(pathPattern) ||
      time?.closest('a')?.pathname?.match(pathPattern) ||
      [...article.querySelectorAll('a[href*="/status/"]')]
        .filter(own)
        .map((link) => link.pathname?.match(pathPattern))
        .find(Boolean);
    if (!status) return null;
    const [, handle, id] = status;
    let createdAt = Date.parse(time?.dateTime);
    if (!Number.isFinite(createdAt)) {
      // Newer X pages omit <time>. Decode the timestamp in the displayed post's Snowflake ID.
      // https://github.com/twitter-archive/snowflake/blob/snowflake-2010/src/main/scala/com/twitter/service/snowflake/IdWorker.scala
      if (id.length < 16) return null;
      createdAt = Number(BigInt(id) >> 22n) + 1288834974657;
      if (createdAt > Date.now() + 300000) return null;
    }
    return { handle: handle.toLowerCase(), id, createdAt };
  }

  function isProfileSample(article, post, handle, now) {
    if (post?.handle !== handle || !model.isEligible(post, now)) return false;
    if (article.querySelector('[data-testid="socialContext"], [data-testid="replyContext"]')) return false;
    const card = article.closest('[role="article"][data-href]');
    if (card?.querySelector('[id$="-social"]:not(:empty), [id$="-promoted"]:not(:empty)')) return false;
    if (
      [...article.querySelectorAll('span')].some(
        (el) =>
          !el.closest('[lang], [data-testid="tweetText"]') &&
          /^(Pinned|In evidenza|Replying to|In risposta a)$/i.test(el.textContent.trim())
      )
    )
      return false;
    // X can show self-replies inside a thread on the main Posts tab.
    return ![...article.querySelectorAll('div[dir="ltr"], span[dir="ltr"]')].some(
      (element) =>
        !element.closest('[data-testid="tweetText"]') &&
        /^(Replying to|In risposta a)\s+@/i.test(element.textContent.trim())
    );
  }

  // Dormant until the enabled side panel connects to this active tab.
  let stopPrevious;
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'breakouts-panel' || port.sender?.id !== chrome.runtime.id) return;
    stopPrevious?.();
    let closed = false,
      timer,
      spotlight,
      signature = '',
      revision = 0;
    let feed = new Map(),
      current = { type: 'other' };
    const restore = (attr) =>
      document.querySelectorAll('[' + attr + ']').forEach((x) => x.removeAttribute(attr));
    // Keep the score out of X's text, link, and view-count selectors.
    const marks = new Map();
    const counts = new Map();
    function syncCounts(wanted) {
      for (const [article, old] of counts) {
        const entry = wanted.get(article);
        if (entry && entry.id === old.id && entry.views === old.views &&
            old.host.parentElement === entry.row) continue;
        old.host.remove();
        counts.delete(article);
      }
      for (const [article, { id, views, row }] of wanted) {
        if (!counts.has(article)) counts.set(article, { id, views, host: placeCount(row, views) });
      }
    }
    let targets = new Set(),
      jumpVersion,
      reported,
      frame = 0;
    // Keep the arrival below X's sticky tabs, live banner and new-posts pill.
    function forwardTarget() {
      const scroller = document.scrollingElement;
      if (
        !targets.size ||
        !scroller ||
        scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 8
      )
        return null;
      const landing = Math.min(184, innerHeight * 0.28);
      for (const [el, id] of feed) {
        if (!targets.has(id) || !el.isConnected) continue;
        const box = el.getBoundingClientRect();
        if (box.height && box.top > landing + 8) return id;
      }
      return null;
    }
    function reportAhead() {
      frame = 0;
      if (closed || current.type !== 'feed') return;
      const id = forwardTarget();
      if (id === reported) return;
      reported = id;
      send({ kind: 'ahead', id, jumpVersion });
    }
    function checkPosition() {
      if (!frame && targets.size) frame = requestAnimationFrame(reportAhead);
    }
    // The local input guard never reads the contents of a field.
    let watchReturn = false,
      edited = false;
    const markEdited = () => {
      edited = true;
    };
    const flashed = new Set();
    const observerInView = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || closed) continue;
          const host = entry.target;
          const record = marks.get(host.parentElement);
          observerInView.unobserve(host);
          if (!record || record.host !== host || !record.fresh || flashed.has(record.id)) continue;
          flashed.add(record.id);
          send({ kind: 'sparked', id: record.id });
          if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            host.animate([{ opacity: 0.66 }, { opacity: 1 }], { duration: 680, easing: 'ease-out' });
            record.star.animate(
              [
                { transform: 'scale(.4) rotate(-35deg)' },
                { transform: 'scale(1.3) rotate(10deg)', offset: 0.4 },
                { transform: 'scale(1)' },
              ],
              { duration: 720 }
            );
          }
          setTimeout(() => {
            record.star.textContent = '↗';
          }, 3300);
        }
      },
      { rootMargin: '-65px 0px 0px 0px' }
    );
    function unmark(article) {
      const current = marks.get(article);
      if (current) {
        observerInView.unobserve(current.host);
        current.host.remove();
        marks.delete(article);
      }
    }
    function mark(article, flag, night) {
      if (!flag) {
        unmark(article);
        return;
      }
      const creator = flag.kind === 'creator';
      const ratio = model.multiple(flag.value);
      const label = ratio + (creator ? '× usual views' : current.listId ? '× list pace' : '× feed pace');
      let record = marks.get(article);
      if (record?.host.parentNode !== article || record.id !== flag.id) {
        unmark(article);
        const host = document.createElement('span');
        const shadow = host.attachShadow({ mode: 'closed' });
        const star = document.createElement('span');
        star.textContent = '↗';
        star.style.cssText = 'display:inline-block;width:14px;flex:none;text-align:center;margin-right:4px;';
        const badge = document.createElement('span');
        host.setAttribute('role', 'button');
        host.tabIndex = 0;
        const inspect = (event) => {
          if (
            !event.isTrusted ||
            closed ||
            feed.get(article) !== flag.id ||
            readPost(article)?.id !== flag.id
          )
            return;
          event.stopPropagation();
          event.preventDefault();
          send({ kind: 'inspect', id: flag.id });
        };
        host.addEventListener('click', inspect);
        host.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') inspect(e);
        });
        shadow.append(star, badge);
        record = { host, badge, star, id: flag.id };
        marks.set(article, record);
        article.prepend(host);
      }
      const { host, badge, star } = record;
      host.setAttribute('data-xbr-flag', flag.kind);
      host.toggleAttribute('data-xbr-night', night);
      const caption =
        label +
        (flag.earlyReplies != null
          ? '  ·  ' + flag.earlyReplies + (flag.earlyReplies === 1 ? ' reply' : ' replies')
          : '');
      badge.textContent = caption;
      host.setAttribute(
        'aria-label',
        (creator ? 'Breakout · ' : 'High pace · ') + caption + '. See why in Breakouts'
      );
      badge.title = creator
        ? 'Compared with the median views of this creator’s saved posts.'
        : current.listId
          ? 'Average views per hour compared with other recent posts in this List.'
          : 'Average views per hour compared with other recent posts in this session.';
      record.fresh = flag.fresh && !flashed.has(flag.id);
      if (record.fresh) {
        star.textContent = '✦';
        observerInView.observe(host);
      } else if (!flashed.has(flag.id)) {
        observerInView.unobserve(host);
        star.textContent = '↗';
      }
    }
    function removeOrphans() {
      // Recycled or cloned cards can contain a previous copy without its shadow root.
      for (const badge of document.querySelectorAll('article > span[data-xbr-flag]')) {
        if (marks.get(badge.parentElement)?.host !== badge) badge.remove();
      }
      for (const count of document.querySelectorAll('article span[data-xbr-views]')) {
        if (counts.get(count.closest('article'))?.host !== count) count.remove();
      }
    }
    function send(value) {
      try {
        port.postMessage(value);
      } catch {
        stop();
      }
    }
    // X may select a tab before replacing the articles from the previous feed.
    // Do not seed a new List with the old timeline during that transition.
    const owners = new WeakMap();
    function scan(force = false) {
      if (closed) return;
      removeOrphans();
      const column =
        document.querySelector('[data-testid="primaryColumn"]') ||
        document.querySelector('main, [role="main"]');
      const context = route(column);
      const source = context.type === 'feed' ? context.listId || 'home' : context.type;
      if (context.listId !== current.listId || context.type !== current.type) {
        flashed.clear();
        targets.clear();
        reported = undefined;
      }
      const posts = [],
        now = Date.now(),
        wanted = new Map(),
        next = new Map();
      if (context.type === 'profile' || context.type === 'feed') {
        for (const article of column.querySelectorAll(postSelector)) {
          if (article.parentElement.closest(postSelector) ||
              article.closest('[hidden], [aria-hidden="true"], [inert], [role="dialog"], aside')) continue;
          const post = readPost(article);
          if (!post || post.id.length > 24) continue;
          const previous = owners.get(article);
          if (previous?.id === post.id && previous.source !== source &&
              previous.section === article.closest('section, [role="region"]')) continue;
          if (previous?.id !== post.id || previous.source !== source)
            owners.set(article, { id: post.id, source, section: article.closest('section, [role="region"]') });
          const { views, row } = getViews(article, post.id);
          post.views = views;
          if (row) wanted.set(article, { id: post.id, views, row });
          if (context.type === 'profile') {
            if (isProfileSample(article, post, context.handle, now)) {
              posts.push({ id: post.id, createdAt: post.createdAt, views: post.views });
            }
          } else {
            post.text = postExcerpt(article, post.id);
            post.replies = getReplies(article);
            posts.push(post);
            next.set(article, post.id);
          }
          if (posts.length >= 150) break;
        }
      }
      syncCounts(wanted);
      const payload = JSON.stringify([context, posts]);
      if (
        !force &&
        signature === payload &&
        next.size === feed.size &&
        [...next].every(([el, id]) => feed.get(el) === id) &&
        [...marks].every(([el, mark]) => mark.host.parentNode === el)
      )
        return;
      signature = payload;
      for (const [el, id] of feed) {
        if (next.get(el) !== id) {
          el.removeAttribute(focus);
          unmark(el);
        }
      }
      current = context;
      feed = next;
      send({ kind: 'page', ...context, posts, revision: ++revision, seenAt: now });
    }
    function schedule() {
      if (timer || closed) return;
      timer = setTimeout(() => {
        timer = null;
        scan();
      }, 75);
    }
    function message(cmd) {
      if (closed) return;
      if (cmd.kind === 'refresh') {
        scan(true);
        return;
      }
      if (cmd.kind === 'watchReturn') {
        watchReturn = true;
        document.addEventListener('input', markEdited, { capture: true, once: true });
        return;
      }
      if (cmd.kind === 'checkReturn') {
        const safe =
          watchReturn &&
          !edited &&
          location.pathname === cmd.path &&
          !location.search &&
          !location.hash &&
          !document.querySelector('[role=dialog],form textarea,[contenteditable=true]:focus');
        send({ kind: 'returnCheck', safe, request: cmd.request });
        return;
      }
      if (cmd.kind === 'flags') {
        if (current.type !== 'feed' || cmd.revision !== revision) return;
        const flags = new Map(cmd.flags.map((f) => [f.id, f]));
        const live = new Set(feed.values());
        for (const id of flashed) if (!live.has(id)) flashed.delete(id);
        // X's Lights out and Dim can differ from the browser's color scheme.
        const bg = flags.size && getComputedStyle(document.body).backgroundColor;
        const channels = bg && bg.match(/[\d.]+/g)?.map(Number);
        const night =
          channels && channels[3] !== 0
            ? channels[0] + channels[1] + channels[2] < 384
            : matchMedia('(prefers-color-scheme: dark)').matches;
        for (const [el, id] of feed) {
          if (marks.has(el) && !flags.has(id)) el.removeAttribute(focus);
          mark(el, flags.get(id), night);
        }
        targets = new Set(cmd.ids);
        if (jumpVersion !== cmd.jumpVersion) reported = undefined;
        jumpVersion = cmd.jumpVersion;
        if (frame) cancelAnimationFrame(frame);
        reportAhead();
        return;
      }
      if (cmd.kind !== 'next' && cmd.kind !== 'find') return;
      // X recycles articles. Resolve by current ID, even after a new revision.
      scan();
      const next = cmd.kind === 'next';
      const target = next ? forwardTarget() : cmd.id;
      for (const [el, id] of feed) {
        if (id !== target || !el.isConnected || readPost(el)?.id !== id || !el.getBoundingClientRect().height)
          continue;
        restore(focus);
        el.setAttribute(focus, '');
        el.scrollIntoView({
          block: 'start',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        });
        clearTimeout(spotlight);
        spotlight = setTimeout(() => el.removeAttribute(focus), 2000);
        send({ kind: 'found', id, next });
        return;
      }
      scan(true);
      send({ kind: 'miss', next });
    }
    // Adding our own counters and flags must not rescan the entire timeline.
    // Still handle removals and replacements when X recycles a post.
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === 'attributes' && change.target.hasAttribute('data-xbr-flag')) continue;
        if (change.type === 'childList' && !change.removedNodes.length &&
            [...change.addedNodes].every((element) => {
              const article = element.closest?.('article');
              return element === counts.get(article)?.host || element === marks.get(article)?.host;
            })) continue;
        schedule();
        return;
      }
    });
    function stop() {
      if (closed) return;
      closed = true;
      observer.disconnect();
      window.removeEventListener('scroll', checkPosition);
      window.removeEventListener('resize', checkPosition);
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(spotlight);
      window.removeEventListener('popstate', schedule);
      window.removeEventListener('pagehide', stop);
      window.navigation?.removeEventListener('currententrychange', schedule);
      observerInView.disconnect();
      document.removeEventListener('input', markEdited, true);
      restore(focus);
      for (const el of marks.keys()) unmark(el);
      syncCounts(new Map());
      removeOrphans();
      port.onMessage.removeListener(message);
      port.disconnect();
      if (stopPrevious === stop) stopPrevious = null;
    }
    stopPrevious = stop;
    port.onDisconnect.addListener(stop);
    port.onMessage.addListener(message);
    window.addEventListener('scroll', checkPosition, { passive: true });
    window.addEventListener('resize', checkPosition);
    window.addEventListener('popstate', schedule);
    window.addEventListener('pagehide', stop);
    window.navigation?.addEventListener('currententrychange', schedule);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        'aria-selected',
        'aria-hidden',
        'hidden',
        'inert',
        'aria-label',
        'href',
        'datetime',
        'data-testid',
        'data-href',
        'data-engagement-action',
        'data-pinned-timeline',
        'role',
        'alt',
      ],
    });
    scan();
  });
})();
