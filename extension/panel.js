(() => {
  const M = BreakoutsModel;
  const native = !!globalThis.chrome?.runtime?.id;
  const root = document.querySelector('#app');
  const dialog = document.querySelector('#confirm');
  const toast = document.querySelector('#toast');
  const finder = document.querySelector('#finder');
  const query = finder.querySelector('#query');
  const results = finder.querySelector('.hits');
  function search() {
    const words = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = new Map();
    for (const group of [
      currentOrder?.flagged || [],
      currentOrder?.all || [],
      [...s.saved.values()].reverse(),
    ]) {
      for (const p of group) if (!all.has(p.id)) all.set(p.id, p);
    }
    const matches = [...all.values()].filter((p) => {
      const source = ('@' + p.handle + ' ' + (p.text || '')).toLowerCase();
      return words.every((w) => source.includes(w));
    });
    const label = matches.length === 1 ? '1 match' : matches.length + ' matches';
    finder.querySelector('.found').textContent = matches.length
      ? (matches.length > 50 ? 'First 50 of ' + label : label) + ' · Session and saved posts'
      : 'No matches. Try a word or handle.';
    results.innerHTML = UI.searchHits(matches.slice(0, 50));
    results.scrollTop = 0;
  }
  finder.querySelector('.square').onclick = () => finder.close();
  query.addEventListener('input', search);
  finder.addEventListener('close', () => {
    if (finder.open) return;
    query.value = '';
    results.replaceChildren();
  });
  finder.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === query) {
      e.preventDefault();
      results.firstElementChild?.click();
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const direction = e.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling';
      if (e.target === query) results.firstElementChild?.focus();
      else if (e.target.closest('.hit-row')) (e.target.closest('.hit-row')[direction] || query).focus();
    }
  });
  results.addEventListener('click', (e) => {
    const id = e.target.closest('button')?.dataset.id;
    if (!id) return;
    const p = currentOrder?.all.find((p) => p.id === id);
    finder.close();
    if (p && s.feed) {
      s.screen = 'main';
      s.feed.pending.delete(id);
      if (!M.inView(p, s.view, s.feed.filter)) {
        s.view = p.flag ? 'matches' : 'all';
        s.feed.filter = '';
      }
      const list = s.view === 'all' ? currentOrder.all : currentOrder.flagged;
      s.limit = Math.max(30, list.indexOf(p) + 1);
      hold(id);
      draw(true);
      reveal(id);
      root.querySelector('article.chosen button')?.focus({ preventScroll: true });
    } else if (s.saved.has(id)) {
      s.libraryTab = 'posts';
      show('library');
      const el = root.querySelector('article[data-id="' + id + '"]');
      el?.classList.add('chosen');
      el?.scrollIntoView({ block: 'center' });
    } else notify('This post is no longer available.');
  });
  const insight = document.querySelector('#insight');
  let picked;
  function showInsight(post, imageMode = false) {
    picked = { ...post, isList: !!s.feed?.isList };
    insight.innerHTML = UI.insight(picked, s.demo, imageMode, s.saved.has(post.id));
    if (imageMode) Snapshot.paint(insight.querySelector('canvas'), picked, s.demo);
    if (!insight.open) insight.showModal();
    insight.scrollTop = 0;
    insight.querySelector('[data-act=close]').focus({ preventScroll: true });
  }
  insight.addEventListener('close', () => {
    // A close event can arrive after another post has already opened.
    if (insight.open) return;
    picked = null;
    insight.replaceChildren();
  });
  insight.addEventListener('click', async (e) => {
    const command = e.target.closest('button')?.dataset.act;
    if (!command || !picked) return;
    const output = insight.querySelector('.result');
    const canvas = insight.querySelector('canvas');
    try {
      if (command === 'close') insight.close();
      else if (command === 'savePick') {
        const button = e.target.closest('button');
        const post = picked;
        await run(async () => {
          await act(s.saved.has(post.id) ? 'unbookmark' : 'bookmark', post.id);
          if (picked !== post) return;
          const saved = s.saved.has(post.id);
          button.lastChild.textContent = saved ? 'Saved' : 'Save for later';
          button.classList.toggle('marked', saved);
          button.title = saved ? 'Remove from saved posts' : 'Save for later';
          button.setAttribute('aria-label', button.title);
        });
      } else if (command === 'learnPick') {
        const { id, handle } = picked;
        hold(id);
        insight.close();
        await run(() => learn(handle));
      } else if (command === 'openPick') {
        const id = picked.id;
        insight.close();
        await run(() => act('post', id));
      } else if (command === 'snapshot') showInsight(picked, true);
      else if (command === 'download') {
        const name = 'breakouts-' + picked.handle + '-' + picked.id + '.png';
        Snapshot.download(await Snapshot.png(canvas), name);
        output.textContent = 'PNG ready';
      } else if (command === 'copyImage') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': Snapshot.png(canvas) })]);
        output.textContent = 'Image copied';
      } else if (command === 'copyLink' && !s.demo) {
        const address = 'https://x.com/' + picked.handle + '/status/' + picked.id;
        try {
          await navigator.clipboard.writeText(address);
          output.textContent = 'Post link copied';
        } catch {
          const input = document.createElement('input');
          input.readOnly = true;
          input.value = address;
          output.replaceChildren(input);
          input.select();
        }
      }
    } catch {
      const message =
        command === 'download'
          ? 'Couldn’t save the PNG. Try Copy image.'
          : 'Couldn’t copy here. Use Save PNG instead.';
      if (output) output.textContent = message;
      else notify('Couldn’t complete that action. Try again.');
    }
  });
  const empty = () => ({ type: 'offline', posts: [] });
  function initial() {
    return {
      settings: { ...M.defaults },
      history: new Map(),
      saved: new Map(),
      savedCount: 0,
      libraryTab: 'posts',
      count: 0,
      demo: false,
      paused: false,
      page: empty(),
      screen: 'main',
      view: 'matches',
      sessions: new Map(),
      limit: 30,
      feed: null,
      helper: null,
      samples: [],
      returnId: null,
    };
  }
  let s = initial(),
    sample,
    port,
    tabId,
    windowId,
    timer,
    toastTimer,
    timeout,
    storedTimer;
  let pageToken = 0,
    helpers = new Map(),
    pendingReturn,
    request = 0,
    currentOrder,
    stateVersion = 0,
    busy = false,
    rendered;
  function notify(message) {
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 3200);
  }
  function send(message) {
    try {
      port?.postMessage(message);
    } catch {
      disconnect();
    }
  }
  function sessionKey(page = s.page) {
    return page.listId ? tabId + ':list:' + page.listId : tabId;
  }
  function session(page = s.page) {
    const key = sessionKey(page);
    if (!s.sessions.has(key)) s.sessions.set(key, { ...M.createSession(), tab: tabId, isList: !!page.listId });
    return s.sessions.get(key);
  }
  function recordPage(page) {
    const f = session(page);
    M.record(f, page.posts, page.seenAt);
    // Keep the existing per-tab budget across For You and all its Lists.
    // Evict the least recently visited feed first, leaving each baseline intact.
    const key = sessionKey(page);
    s.sessions.delete(key);
    s.sessions.set(key, f);
    const feeds = [...s.sessions].filter(([, value]) => value.tab === tabId);
    let size = feeds.reduce((sum, [, value]) => sum + value.posts.size, 0);
    while (feeds.length > 12 || size > M.sessionLimit) {
      const [old, value] = feeds.shift();
      s.sessions.delete(old);
      size -= value.posts.size;
    }
    return f;
  }
  function remember() {
    if (s.screen === 'main' && s.feed) {
      s.feed.scroll = window.scrollY;
      s.feed.limit = s.limit;
      s.feed.view = s.view;
    }
  }
  function hold(id) {
    if (!s.feed || !currentOrder) return;
    if (id) s.feed.selected = id;
    s.feed.held = currentOrder.flagged.map((p) => p.id);
  }
  let aheadId = null,
    jumpTargets = '',
    jumpVersion = 0;
  function paintNext() {
    const button = root.querySelector('[data-act=next]');
    if (button) button.disabled = s.demo ? !nextMatches().length : !aheadId;
  }
  function updateFeed(quiet = false) {
    const live = s.page.type === 'feed';
    const linked = s.page.type === 'post' && s.helper?.post === s.page.id;
    s.feed = live ? session() : linked ? s.sessions.get(s.helper.source) : null;
    if (!s.feed) {
      currentOrder = null;
      return;
    }
    const f = s.feed;
    if (f.filter === 'pace' && !s.settings.paceEnabled) f.filter = '';
    currentOrder = M.sessionRank(f, live ? s.page.posts : [], s.history, s.settings);
    if (live) {
      M.arrivals(f, currentOrder, quiet);
      // One filtered set drives both the marks on X and the jump targets.
      const matches = nextMatches();
      const flags = s.settings.badges
        ? matches.map((p) => ({
            id: p.id,
            kind: p.flag,
            earlyReplies: p.early ? p.replies : null,
            value: p.flag === 'creator' ? p.score : p.pace,
            fresh: f.spark.has(p.id) && s.view !== 'all',
          }))
        : [];
      const ids = s.view === 'all' ? [] : matches.map((p) => p.id);
      const key = ids.join(',');
      if (key !== jumpTargets) {
        jumpTargets = key;
        jumpVersion++;
        aheadId = null;
      }
      send({ kind: 'flags', flags, revision: s.page.revision, ids, jumpVersion });
    }
    if (f.held) {
      const pos = new Map(f.held.map((id, i) => [id, i]));
      currentOrder.flagged.sort((a, b) => (pos.get(a.id) ?? Infinity) - (pos.get(b.id) ?? Infinity));
    }
  }
  function reveal(id) {
    const row = root.querySelector('article[data-id="' + id + '"]');
    if (!row) return;
    const edge = (root.querySelector('.sticky')?.getBoundingClientRect().bottom || 0) + 8;
    const r = row.getBoundingClientRect();
    if (r.top < edge || r.bottom > innerHeight) window.scrollBy(0, r.top - edge);
  }
  let pressing = false,
    deferred = false;
  const light = matchMedia('(prefers-color-scheme: light)');
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme === 'system' ? (light.matches ? 'light' : 'dark') : theme;
  }
  light.addEventListener('change', () => applyTheme(root.querySelector('#theme')?.value || s.settings.theme));
  function draw(scroll = false, quiet = false) {
    if (pressing && !scroll) {
      deferred = true;
      return;
    }
    applyTheme(s.settings.theme);
    updateFeed(quiet);
    const anchor =
      !scroll && s.feed?.selected ? root.querySelector('article[data-id="' + s.feed.selected + '"]') : null;
    const anchorTop = anchor?.getBoundingClientRect().top;
    const before = document.activeElement;
    const parent = before?.closest('[data-id]')?.dataset.id;
    const top = window.scrollY;
    const markup = UI.render(s, currentOrder);
    // Keep focus and text selection intact when a page mutation did not change the ranking.
    if (!scroll && s.screen === 'main' && rendered === markup) return;
    rendered = markup;
    root.innerHTML = markup;
    paintNext();
    if (scroll) window.scrollTo(0, 0);
    else {
      window.scrollTo(0, top);
      if (anchor && anchorTop >= 0 && anchorTop < innerHeight) {
        const next = root.querySelector('article[data-id="' + s.feed.selected + '"]');
        if (next) window.scrollBy(0, next.getBoundingClientRect().top - anchorTop);
      }
      if (before?.dataset.act) {
        const match = [...root.querySelectorAll('[data-act]')].find(
          (el) =>
            el.dataset.act === before.dataset.act &&
            el.dataset.value === before.dataset.value &&
            el.closest('[data-id]')?.dataset.id === parent
        );
        match?.focus({ preventScroll: true });
      }
    }
    if (!native && s.demo && s.feed && window.top !== window) {
      // A local preview can mirror fictional posts. No live tab data crosses this boundary.
      document.dispatchEvent(
        new CustomEvent('breakouts-sample', {
          detail: {
            rows: currentOrder.all,
            selected: s.feed.selected,
            saved: [...s.saved.keys()],
          },
        })
      );
    }
  }
  function receive(page) {
    const changed = page.type !== s.page.type || page.handle !== s.page.handle || page.listId !== s.page.listId;
    if (changed) {
      aheadId = null;
      jumpTargets = '';
      jumpVersion++;
      if (insight.open) insight.close();
      if (finder.open) finder.close();
      remember();
      s.samples = [];
    }
    if (page.type === 'profile') {
      s.samples = M.mergeSamples(
        s.samples,
        page.posts.map((p) => ({ ...p, seenAt: page.seenAt }))
      );
    }
    if (
      page.type === 'feed' &&
      !changed &&
      s.screen === 'main' &&
      s.view !== 'all' &&
      s.feed &&
      !s.feed.held &&
      (window.scrollY > 80 || root.querySelector('article:hover,article:focus-within'))
    ) hold();
    const f = page.type === 'feed' ? recordPage(page)
      : page.type === 'post' ? s.sessions.get(s.helper?.source) : null;
    if (changed && f) {
      s.view = f.view || 'matches';
      s.limit = f.limit;
    }
    s.page = page;
    if (s.screen === 'main') {
      draw(changed);
      if (changed && f) {
        window.scrollTo(0, f.scroll);
        if (f.selected) reveal(f.selected);
      }
    } else updateFeed();
  }
  function incoming(msg) {
    const f = s.feed;
    if (msg.kind === 'page') {
      clearTimeout(timeout);
      if (s.page.type === 'loading' && s.helper && !s.helper.keep) send({ kind: 'watchReturn' });
      receive(msg);
    } else if (msg.kind === 'ahead') {
      if (f && msg.jumpVersion === jumpVersion) {
        aheadId = msg.id;
        paintNext();
      }
    } else if (msg.kind === 'returnCheck' && pendingReturn?.request === msg.request)
      pendingReturn.resolve(msg.safe);
    else if (msg.kind === 'inspect' && f && !dialog.open) {
      if (finder.open) finder.close();
      const p = currentOrder?.active.find((p) => p.id === msg.id);
      if (!p || s.screen !== 'main' || s.page.type !== 'feed') return;
      f.pending.delete(p.id);
      // Inspecting a post outside the filter should leave the list untouched.
      if (M.inView(p, s.view, f.filter)) {
        hold(p.id);
        s.limit = Math.max(
          s.limit,
          (s.view === 'all' ? currentOrder.all : currentOrder.flagged).indexOf(p) + 1
        );
        draw();
        reveal(p.id);
      } else draw();
      showInsight(p);
    } else if (msg.kind === 'sparked') f?.spark.delete(msg.id);
    else if (msg.kind === 'miss')
      notify(
        msg.next
          ? 'No more flags ahead yet. Scroll to load more.'
          : 'X unloaded this post. Choose Open to see it.'
      );
    else if (msg.kind === 'found' && f) {
      hold(msg.id);
      f.pending.delete(msg.id);
      if (msg.next) s.limit = Math.max(s.limit, currentOrder.flagged.findIndex((p) => p.id === msg.id) + 1);
      draw();
      reveal(msg.id);
    }
  }
  function disconnect() {
    aheadId = null;
    jumpTargets = '';
    jumpVersion++;
    if (insight.open) insight.close();
    if (finder.open) finder.close();
    remember();
    s.feed = null;
    if (s.helper && s.page.type !== 'loading') s.helper.keep = true;
    s.helper = null;
    pageToken++;
    clearTimeout(timeout);
    if (port) {
      const old = port;
      port = null;
      old.disconnect();
    }
    tabId = null;
    currentOrder = null;
    s.page = empty();
    s.samples = [];
    s.returnId = null;
  }
  async function attach(force = false, attempt = 0) {
    if (!native || s.demo || !s.settings.enabled || document.hidden) return;
    const token = pageToken;
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    if (token !== pageToken || s.demo || !s.settings.enabled) return;
    if (tab?.id === tabId && port && !force) return;
    disconnect();
    if (!tab?.id) {
      draw();
      return;
    }
    tabId = tab.id;
    s.helper = helpers.get(tabId);
    s.returnId = s.helper?.feed ?? null;
    s.page = { type: 'loading', posts: [] };
    const conn = chrome.tabs.connect(tabId, { name: 'breakouts-panel', frameId: 0 });
    port = conn;
    timeout = setTimeout(() => {
      if (port === conn && s.page.type === 'loading') {
        disconnect();
        draw();
      }
    }, 3500);
    conn.onMessage.addListener((page) => {
      if (conn === port) incoming(page);
    });
    conn.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (port !== conn) return;
      const beforeFirstScan = s.page.type === 'loading';
      port = null;
      disconnect();
      // A new tab may activate before Chrome injects the document_idle script.
      if (beforeFirstScan && attempt < 2) {
        const revision = pageToken;
        s.page = { type: 'loading', posts: [] };
        timeout = setTimeout(
          () => {
            if (revision === pageToken)
              attach(false, attempt + 1).catch(() => notify('Unable to connect to the tab.'));
          },
          200 * (attempt + 1)
        );
      }
      if (s.screen === 'main') draw(true);
    });
    if (s.screen === 'main') draw();
  }
  function scheduleAttach() {
    clearTimeout(timer);
    timer = setTimeout(() => attach().catch(() => notify('Try reopening this panel.')), 90);
  }
  function apply(state) {
    const wasEnabled = s.settings.enabled;
    s.settings = M.cleanSettings(state.settings);
    s.history = new Map(state.history);
    s.saved = new Map(state.saved);
    s.savedCount = state.savedCount;
    s.count = state.count;
    s.paused = !state.settings.enabled && state.paused;
    if (!s.settings.enabled) {
      disconnect();
      helpers.clear();
      s.sessions.clear();
      if (s.screen === 'library') s.screen = 'main';
    } else if (!wasEnabled) scheduleAttach();
  }
  async function load() {
    const version = ++stateVersion;
    const result = await BreakoutsStore('read');
    if (version !== stateVersion || s.demo) return;
    const was = s.settings.enabled;
    apply(result);
    if (s.screen !== 'settings' || was !== s.settings.enabled) draw();
    else {
      const clearButton = root.querySelector('[data-act=clear]');
      if (clearButton?.lastChild) clearButton.lastChild.textContent = 'Clear creators (' + s.count + ')';
      updateFeed();
    }
    if (s.settings.enabled && !port)
      await attach().catch(() => {
        disconnect();
        draw();
        notify('Couldn’t connect to this tab. Try opening X again.');
      });
  }
  async function mutate(action, fields = {}) {
    if (s.demo) {
      if (action === 'save') s.history.set(fields.handle, fields.samples);
      if (action === 'preferences') Object.assign(s.settings, fields.patch);
      if (action === 'forget') s.history.delete(fields.handle);
      if (action === 'clear') s.history.clear();
      if (action === 'bookmark') s.saved.set(fields.post.id, M.bookmark(fields.post));
      if (action === 'unbookmark') s.saved.delete(fields.id);
      if (action === 'clearPosts') s.saved.clear();
      s.savedCount = s.saved.size;
      s.count = s.history.size;
    } else {
      ++stateVersion;
      const result = await BreakoutsStore(action, fields);
      if (!s.demo) apply(result);
    }
  }
  function demo() {
    toast.hidden = true;
    disconnect();
    sample = createSample();
    const theme = s.settings.theme;
    s = initial();
    s.settings.theme = theme;
    s.demo = true;
    s.history = sample.history;
    s.count = s.history.size;
    s.settings.enabled = true;
    receive(sample.feed);
  }
  function show(screen, quiet = false) {
    remember();
    s.screen = screen;
    draw(true, quiet);
    if (screen === 'main' && s.feed) window.scrollTo(0, s.feed.scroll);
  }

  // Keep the original feed tab and its reading position. Only an untouched
  // tab we created, still on the same path, may close on an explicit return.
  async function visit(path, fields = {}) {
    remember();
    const feed = s.returnId ?? (s.page.type === 'feed' ? tabId : null);
    const link = { feed, path, source: s.helper?.source ?? sessionKey(), ...fields };
    s.screen = 'main';
    const options = { windowId, active: true, url: 'https://x.com' + path };
    if (feed) options.openerTabId = feed;
    const created = await chrome.tabs.create(options);
    if (feed) {
      helpers.set(created.id, link);
      if (tabId === created.id) {
        s.helper = link;
        s.returnId = feed;
        send({ kind: 'watchReturn' });
        draw();
      }
    }
    scheduleAttach();
  }
  async function backToFeed() {
    if (s.demo) {
      s.returnId = null;
      receive(sample.feed);
      return;
    }
    const id = s.returnId,
      child = tabId,
      link = s.helper;
    try {
      const original = await chrome.tabs.get(id);
      if (original.windowId !== windowId || child !== tabId || !link) throw Error();
      const helperTab = await chrome.tabs.get(child);
      if (!helperTab.active || helperTab.windowId !== windowId || child !== tabId) return;
      const close =
        !link.keep &&
        !helperTab.pinned &&
        (await new Promise((resolve) => {
          pendingReturn = { request: ++request, resolve };
          send({ kind: 'checkReturn', path: link.path, request });
          setTimeout(() => resolve(false), 400);
        }));
      pendingReturn = null;
      if (tabId !== child || helpers.get(child) !== link) return;
      s.screen = 'main';
      await chrome.tabs.update(id, { active: true });
      if (close && helpers.get(child) === link) await chrome.tabs.remove(child).catch(() => {});
      await attach();
    } catch {
      notify('The original tab moved or closed. Open For You or a List to continue.');
    }
  }
  async function learn(handle) {
    if (!M.handlePattern.test(handle)) return;
    if (s.demo) {
      s.screen = 'main';
      s.returnId = 1;
      receive(sample.profile(handle));
      return;
    }
    await visit('/' + handle, { handle });
  }
  function confirmRemoval(handle, reset = false, posts = false) {
    document.getElementById('question').textContent = posts
      ? 'Remove all saved posts?'
      : reset
        ? 'Start a new session?'
        : handle
          ? 'Forget @' + handle + '?'
          : 'Clear all creator history?';
    dialog.querySelector('[value="ok"]').textContent = reset ? 'Start fresh' : 'Remove';
    document.getElementById('details').textContent = posts
      ? 'Saved links and excerpts will be removed from this device. Creator comparisons will stay.'
      : reset
        ? 'Forget earlier posts in this feed and start with the posts X has loaded now. Saved creators stay.'
        : 'Saved counts and post IDs will be removed. Your preferences will stay the same.';
    dialog.returnValue = 'cancel';
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
      dialog.showModal();
    });
  }
  function nextMatches() {
    const filter = s.feed?.filter;
    return currentOrder.active.filter((p) => M.inView(p, s.view, filter));
  }
  async function act(action, value) {
    switch (action) {
      case 'demo':
        demo();
        break;
      case 'exit':
        toast.hidden = true;
        if (native) {
          s = initial();
          sample = null;
          await load();
        } else {
          s = initial();
          draw(true);
        }
        break;
      case 'enable':
        if (!native) {
          demo();
          notify('Preview uses sample data only.');
          break;
        }
        await mutate('preferences', { patch: { enabled: true } });
        show('main');
        await attach();
        break;
      case 'pause':
        disconnect();
        s.history.clear();
        s.sessions.clear();
        s.settings.enabled = false;
        s.paused = true;
        show('main');
        await mutate('preferences', { patch: { enabled: false } });
        draw();
        break;
      case 'search':
        search();
        finder.showModal();
        query.focus();
        break;
      case 'snapshot':
      case 'breakdown': {
        const post = currentOrder?.all.find((p) => p.id === value);
        if (post && (action !== 'snapshot' || post.flag)) {
          s.feed.pending.delete(value);
          draw();
          showInsight(post, action === 'snapshot');
        }
        break;
      }
      case 'all':
      case 'early':
      case 'matches':
      case 'signal': {
        const f = s.feed;
        if (!f) return;
        f.filter = action === 'signal' && f.filter !== value ? value : '';
        f.selected = null;
        f.held = null;
        s.view = ['all', 'early'].includes(action) ? action : 'matches';
        s.limit = 30;
        draw(true);
        break;
      }
      case 'new': {
        const f = s.feed;
        if (!f || !currentOrder) return;
        const p = M.pendingFor(f, currentOrder, s.view).find((p) => p.id === value);
        if (!p) return;
        hold(p.id);
        f.pending.delete(p.id);
        s.limit = Math.max(s.limit, currentOrder.flagged.indexOf(p) + 1);
        draw();
        reveal(p.id);
        if (p.live && !s.demo) send({ kind: 'find', id: p.id });
        else if (!p.live) notify('X unloaded this post. Choose Open to see it.');
        break;
      }
      case 'next':
        if (s.demo) {
          const list = nextMatches();
          if (!list.length) {
            notify('No more flags ahead.');
            return;
          }
          incoming({
            kind: 'found',
            id: list[(list.findIndex((p) => p.id === s.feed.selected) + 1) % list.length].id,
            next: true,
          });
          if (native || window.top === window) notify('On X, this jumps to the next loaded flag.');
        } else if (aheadId) send({ kind: 'next' });
        break;
      case 'simulate':
        if (s.demo && s.page.type === 'feed') {
          sample.add();
          receive(sample.feed);
        }
        break;
      case 'bookmark':
      case 'unbookmark': {
        const post = currentOrder?.all.find((p) => p.id === value);
        const remove = action === 'unbookmark';
        if (!remove && !post) return;
        await mutate(action, remove ? { id: value } : { post: M.bookmark(post) });
        draw();
        notify(remove ? 'Removed from saved posts' : s.demo ? 'Saved in this demo' : 'Saved on this device');
        break;
      }
      case 'clearPosts':
        if (await confirmRemoval(null, false, true)) {
          await mutate('clearPosts');
          draw();
          notify('Saved posts removed');
        }
        break;
      case 'shelf':
        s.libraryTab = value;
        draw(true);
        break;
      case 'explain': {
        document.getElementById('question').textContent = 'Reading the flags';
        document.getElementById('details').textContent =
          `Green compares views with a saved creator’s median. Amber needs at least ${M.pacePeers} other recent posts. Views per hour must beat at least ${M.pacePercentile}% of them and meet your minimums. Early and signal filters apply on X too. Find jumps to a loaded post. Open brings back an earlier one.`;
        const ok = dialog.querySelector('[value=ok]');
        const cancel = dialog.querySelector('[value=cancel]');
        ok.hidden = true;
        cancel.textContent = 'Got it';
        dialog.addEventListener(
          'close',
          () => {
            ok.hidden = false;
            cancel.textContent = 'Cancel';
          },
          { once: true }
        );
        dialog.showModal();
        break;
      }
      case 'more':
        s.limit += 30;
        draw();
        break;
      case 'reset': {
        const original = session();
        if (
          !(await confirmRemoval(null, true)) ||
          s.page.type !== 'feed' ||
          s.sessions.get(sessionKey()) !== original
        )
          return;
        s.sessions.delete(sessionKey());
        s.limit = 30;
        s.view = 'matches';
        s.screen = 'main';
        M.record(session(), s.page.posts);
        draw(true);
        notify('New session started');
        break;
      }
      case 'back':
        show('main');
        break;
      case 'library':
        s.libraryTab = s.saved.size ? 'posts' : 'creators';
        show(action);
        break;
      case 'earlySettings':
        show('settings');
        document.getElementById('early-rules').scrollIntoView({ block: 'center' });
        document.getElementById('earlyMinutes').focus({ preventScroll: true });
        break;
      case 'settings':
        show(action);
        break;
      case 'preset':
        document.getElementById('multiplier').value = value;
        updatePresets();
        break;
      case 'home':
        if (native && !s.demo) await chrome.tabs.create({ windowId, url: 'https://x.com/home' });
        break;
      case 'refresh':
        if (s.demo) receive(sample.feed);
        else if (port) send({ kind: 'refresh' });
        else await attach(true);
        notify('Refreshed');
        break;
      case 'learn':
        await learn(value);
        break;
      case 'return':
        await backToFeed();
        break;
      case 'save': {
        if (s.page.type !== 'profile') return;
        const handle = s.page.handle;
        const originalTab = tabId;
        await mutate('save', { handle, samples: s.samples });
        notify('Saved @' + handle + (s.demo ? ' in this demo' : ' on this device'));
        if (s.returnId && originalTab === tabId) await backToFeed();
        else draw();
        break;
      }
      case 'clear':
      case 'forget': {
        if (!(await confirmRemoval(value))) return;
        await mutate(action, { handle: value });
        s.samples = [];
        if (action === 'clear') {
          s.sessions.clear();
          if (s.page.type === 'feed') M.record(session(), s.page.posts);
        }
        draw(false, true);
        notify(value ? 'Removed @' + value : 'History cleared');
        break;
      }
      case 'post':
      case 'find': {
        const post = currentOrder?.all.find((p) => p.id === value) || s.saved.get(value);
        if (!post) return;
        if (s.demo) {
          if (action === 'find') incoming({ kind: 'found', id: value });
          if (action === 'post') showInsight(post);
          else if (native || window.top === window) notify('On X, this scrolls to the post.');
          return;
        }
        if (action === 'find') {
          if (post.live) send({ kind: 'find', id: value });
          else notify('X unloaded this post. Choose Open to see it.');
        } else {
          if (s.screen === 'main') hold(value);
          s.feed?.pending.delete(value);
          await visit('/' + post.handle + '/status/' + post.id, { post: value });
        }
        break;
      }
      case 'retry':
        location.reload();
        break;
    }
  }
  function updatePresets() {
    root.querySelectorAll('[data-act="preset"]').forEach((el) => {
      const selected = Number(el.dataset.value) === document.getElementById('multiplier').valueAsNumber;
      el.classList.toggle('selected', selected);
      el.setAttribute('aria-pressed', String(selected));
    });
  }
  async function run(fn) {
    if (busy) return;
    busy = true;
    root.setAttribute('aria-busy', 'true');
    try {
      await fn();
    } catch {
      notify('Couldn’t finish that change. Please try again.');
    } finally {
      busy = false;
      root.removeAttribute('aria-busy');
    }
  }
  root.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button')) pressing = true;
  });
  const release = () => {
    pressing = false;
    setTimeout(() => {
      if (deferred && !pressing) {
        deferred = false;
        draw();
      }
    }, 0);
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);
  root.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-act]');
    if (button && !button.disabled) {
      const row = button.closest('article[data-id]');
      if (row && s.screen === 'main') hold(row.dataset.id);
      run(() => act(button.dataset.act, button.dataset.value || ''));
    }
  });
  root.addEventListener('input', (event) => {
    if (event.target.id === 'multiplier') updatePresets();
    if (event.target.id === 'theme') applyTheme(event.target.value);
  });
  root.addEventListener('submit', (event) => {
    event.preventDefault();
    const patch = {
      theme: document.getElementById('theme').value,
      earlyMinutes: Number(document.getElementById('earlyMinutes').value),
      earlyReplies: document.getElementById('earlyReplies').valueAsNumber,
      multiplier: document.getElementById('multiplier').valueAsNumber,
      minViews: document.getElementById('minViews').valueAsNumber,
      badges: document.getElementById('badges').checked,
      paceEnabled: document.getElementById('pace').checked,
    };
    run(async () => {
      await mutate('preferences', { patch });
      show('main', true);
      notify('Settings saved');
    });
  });
  document.addEventListener('keydown', (e) => {
    if (dialog.open || insight.open || finder.open || e.altKey || e.metaKey || e.ctrlKey || e.isComposing)
      return;
    if (e.key === 'Escape' && s.screen !== 'main') show('main');
    if (e.key === '/' && s.screen === 'main' && (s.feed || s.saved.size)) {
      e.preventDefault();
      run(() => act('search'));
      return;
    }
    if (s.screen !== 'main' || !s.feed || e.target.closest('input,textarea,select,[contenteditable]')) return;
    const rows = [...root.querySelectorAll('article[data-id]')];
    if (!rows.length) return;
    const at = rows.findIndex((row) => row.dataset.id === s.feed.selected);
    if (e.key === 'j' || e.key === 'k') {
      e.preventDefault();
      const index = at < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, at + (e.key === 'j' ? 1 : -1)));
      const id = rows[index].dataset.id;
      hold(id);
      draw();
      reveal(id);
      root.querySelector('article.chosen button')?.focus({ preventScroll: true });
    } else if (at >= 0 && !e.repeat) {
      const selector = { s: '.save-post', f: '[data-act=find], [data-act=post]', i: '[data-act=breakdown]' }[
        e.key
      ];
      if (selector) {
        e.preventDefault();
        rows[at].querySelector(selector)?.click();
      }
    }
  });
  // Update age labels and the Early window without requesting anything from X.
  setInterval(() => {
    if (!document.hidden && s.screen === 'main' && s.feed && !insight.open && !dialog.open && !finder.open)
      draw();
  }, 30000);
  async function start() {
    if (!native) {
      demo();
      return;
    }
    windowId = (await chrome.windows.getCurrent()).id;
    chrome.tabs.onRemoved.addListener((id) => {
      for (const [key, f] of s.sessions) if (f.tab === id) s.sessions.delete(key);
      helpers.delete(id);
      for (const [child, link] of helpers) {
        if (link.feed !== id) continue;
        helpers.delete(child);
        if (tabId === child) {
          s.returnId = null;
          s.helper = null;
          draw();
        }
      }
    });
    chrome.tabs.onActivated.addListener((info) => {
      if (info.windowId !== windowId || s.demo || !s.settings.enabled) return;
      if (info.tabId !== tabId) disconnect();
      scheduleAttach();
    });
    chrome.tabs.onUpdated.addListener((id, change, tab) => {
      if (tab.windowId === windowId && tab.active && change.status === 'complete') scheduleAttach();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || s.demo) return;
      clearTimeout(storedTimer);
      storedTimer = setTimeout(() => {
        if (!s.demo) load().catch(() => notify('Could not refresh preferences.'));
      }, 100);
    });
    document.addEventListener('visibilitychange', () => {
      if (s.demo || !s.settings.enabled) return;
      if (document.hidden) {
        disconnect();
        if (s.screen === 'main') draw();
      } else scheduleAttach();
    });
    window.addEventListener('pagehide', () => {
      disconnect();
      s.sessions.clear();
    });
    await load();
  }
  start().catch((error) => {
    clearTimeout(timer);
    clearTimeout(storedTimer);
    disconnect();
    s = initial();
    const storage = error?.message === 'Local data unavailable';
    const title = storage ? 'Can’t read saved data' : 'Breakouts couldn’t start';
    const hint = storage
      ? 'Try again, then restart Chrome if needed. Keep the extension installed to preserve your saves.'
      : 'Try again or reload Breakouts in Chrome’s Extensions menu. Then reopen the panel.';
    root.innerHTML = `<main class="empty" role="alert"><h2>${title}</h2><p>${hint}</p>
      <button class="outline" data-act="retry">Try again</button></main>`;
  });
})();
