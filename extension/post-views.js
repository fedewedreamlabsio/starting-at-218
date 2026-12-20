// Runs in the page world. No Chrome APIs, network hooks, timers or cache.
// The isolated script asks about a mounted article or the selected Home tab.
(() => {
  function currentFiber(element) {
    const key = Object.keys(element).find((name) => name.startsWith('__reactFiber$'));
    if (!key) return;
    // The DOM node can point at React's previous tree after a render. Only use
    // the committed branch. Never search arbitrary children or quoted posts.
    let node = element[key];
    if (node?.alternate) {
      let root = node;
      for (let i = 0; i < 160 && root.return; i++) root = root.return;
      if (root.alternate && root.stateNode?.current === root.alternate) node = node.alternate;
    }
    return node;
  }

  // Pinned Lists are buttons on /home, with no permalink in the markup.
  // Accept only an explicit list value from the selected tab component.
  document.addEventListener('xbr:read-list', ({ target }) => {
    if (location.pathname.replace(/\/$/, '') !== '/home' ||
        !target?.matches?.('[role="tab"][aria-selected="true"]') || target.closest('article')) return;
    try {
      let node = currentFiber(target);
      for (let i = 0; node && i < 5; i++, node = node.return) {
        if (node.stateNode?.getAttribute?.('role') === 'tablist') break;
        const value = node.memoizedProps?.value;
        if (typeof value !== 'string') continue;
        const id = /^list:([1-9]\d{0,19})$/.exec(value)?.[1];
        if (id) target.dispatchEvent(new CustomEvent('xbr:list', { detail: id }));
        return;
      }
    } catch {
      // Unknown timeline types stay inactive.
    }
  }, true);

  function validCount(raw) {
    if (typeof raw !== 'number' && !(typeof raw === 'string' && /^\d{1,16}$/.test(raw))) return;
    const n = Number(raw);
    if (Number.isSafeInteger(n) && n >= 0) return n;
  }

  // X's newer action bar receives a Relay fragment reference. Its own
  // snapshot can still include the count when X omits the Views button.
  // Match both the public permalink and the fragment's record identity.
  function actionCount(row, id) {
    let node = currentFiber(row);
    for (let i = 0; node && i < 16; i++, node = node.return) {
      if (node.stateNode?.localName === 'article') break;
      const tweet = node.memoizedProps?.tweet;
      if (tweet?.permalink?.restId !== id || typeof tweet.__id !== 'string' || !tweet.__id) continue;
      let hook = node.memoizedState;
      for (let j = 0; hook && j < 32; j++, hook = hook.next) {
        const data = hook.memoizedState?.snapshot?.data;
        if (data?.__id !== tweet.__id) continue;
        const count = validCount(data.views?.count);
        if (count != null) return count;
      }
    }
  }

  function countFor(article, id) {
    for (const marker of article.querySelectorAll('[data-engagement-action="reply"], [role="group"][id$="-counts"]')) {
      if (marker.closest('article') !== article || marker.closest('[data-testid="quoteTweet"]')) continue;
      const row = marker.hasAttribute('data-engagement-action') ? marker.parentElement : marker;
      if (row !== marker && row.matches('[role="group"][id$="-counts"]')) continue;
      const count = actionCount(row, id);
      if (count != null) return count;
    }
    // Older layouts provide the complete tweet as an article prop.
    let node = currentFiber(article);
    for (let i = 0; node && i < 40; i++, node = node.return) {
      const item = node.memoizedProps?.tweet;
      const post = item?.retweeted_status || item;
      if (!post || (post.id_str ?? post.rest_id) !== id) continue;
      const count = validCount(post.views?.count);
      if (count != null) return count;
    }
  }

  document.addEventListener('xbr:read-views', (event) => {
    const { target, detail: id } = event;
    if (target?.localName !== 'article' || typeof id !== 'string' || !/^\d{1,20}$/.test(id)) return;
    try {
      const count = countFor(target, id);
      if (count != null) {
        target.dispatchEvent(new CustomEvent('xbr:views', { detail: id + '/' + count }));
      }
    } catch {
      // Page internals can change. In that case leave views unknown.
    }
  }, true);
})();
