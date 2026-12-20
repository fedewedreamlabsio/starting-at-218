(() => {
  const day = 86_400_000;
  const minSamples = 5;
  // Pace has a much wider spread than a single creator's own history.
  const pacePeers = 12;
  const pacePercentile = 85;
  const targetSamples = 20;
  const handlePattern = /^[a-z0-9_]{1,15}$/i;
  const defaults = {
    enabled: false,
    theme: 'dark',
    multiplier: 5,
    minViews: 400,
    paceEnabled: true,
    badges: true,
    earlyMinutes: 120,
    earlyReplies: 25,
  };

  function parseCount(value, lang) {
    const match = value?.trim().match(/^([0-9][0-9.,\s\u2019']*?)(?:\s*(k|m|b|mila|mln|mld))?$/i);
    if (!match) return null;
    const [, digits, suffix] = match;
    const units = { k: 1e3, mila: 1e3, m: 1e6, mln: 1e6, b: 1e9, mld: 1e9 };
    const cleaned = digits.replace(/[\s\u2019']/g, '');
    const decimalComma = /^it\b/i.test(lang);
    const numeric = suffix
      ? decimalComma
        ? cleaned.replaceAll('.', '').replace(',', '.')
        : cleaned.replaceAll(',', '')
      : cleaned.replace(/[,.]/g, '');
    const count = Math.round(Number(numeric) * (suffix ? units[suffix.toLowerCase()] : 1));
    return Number.isSafeInteger(count) ? count : null;
  }

  function parseViewLabel(label, lang) {
    const count = label?.match(
      /(?:^|[,;]\s*)([0-9][0-9.,\s\u2019']*?(?:\s*(?:mila|mln|mld|[kmb]))?)\s+(?:views?\b|visualizzazion[ei]\b)/i
    )?.[1];
    return parseCount(count, lang);
  }

  function parseReplies(label, lang) {
    const n = label?.match(
      /(?:^|[,;]\s*)([0-9][0-9.,\s\u2019']*?(?:\s*(?:mila|mln|mld|[kmb]))?)\s+(?:repl(?:y|ies)|rispost[ae])\b/i
    )?.[1];
    return parseCount(n, lang);
  }
  function bookmark(p, savedAt = Date.now()) {
    if (
      !p ||
      typeof p.id !== 'string' ||
      !/^\d{1,20}$/.test(p.id) ||
      typeof p.handle !== 'string' ||
      !handlePattern.test(p.handle) ||
      !Number.isSafeInteger(savedAt)
    )
      return null;
    return {
      id: p.id,
      handle: p.handle,
      text: typeof p.text === 'string' ? p.text.slice(0, 150) : '',
      savedAt,
    };
  }
  function multiple(n) {
    // Round large signals for scanning. Score comparisons always use the raw number.
    return n >= 5 ? Math.round(n) : Math.floor(n * 10) / 10;
  }

  function isEligible(sample, now) {
    return (
      typeof sample?.id === 'string' &&
      /^\d{1,24}$/.test(sample.id) &&
      Number.isSafeInteger(sample.views) &&
      sample.views >= 0 &&
      Number.isFinite(sample.createdAt) &&
      sample.createdAt <= now - 2 * day &&
      sample.createdAt >= now - 90 * day
    );
  }

  function mergeSamples(previous, observed, now = Date.now()) {
    const byId = new Map();
    for (const sample of [...previous, ...observed]) {
      if (!isEligible(sample, now)) continue;
      const prior = byId.get(sample.id);
      if (prior && (prior.seenAt ?? 0) > (sample.seenAt ?? 0)) continue;
      const { id, createdAt, views, seenAt } = sample;
      byId.set(id, { id, createdAt, views, seenAt: Number.isFinite(seenAt) ? Math.min(seenAt, now) : 0 });
    }
    return [...byId.values()]
      .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id))
      .slice(0, targetSamples + 1);
  }

  function baseline(samples, excludeId, now = Date.now()) {
    const views = samples
      .filter((sample) => sample.id !== excludeId && isEligible(sample, now))
      .slice(0, targetSamples)
      .map((sample) => sample.views)
      .sort((a, b) => a - b);
    const count = views.length;
    const middle = Math.floor(count / 2);
    const median = count % 2 ? views[middle] : (views[middle - 1] + views[middle]) / 2;
    return { count, median: count >= minSamples && median > 0 ? median : null };
  }

  function evaluate(post, samples, settings, now = Date.now()) {
    const { count, median } = baseline(samples, post?.id, now);
    if (post?.views == null || median == null) {
      return { count, median, score: null, show: false };
    }
    const score = post.views / median;
    return { count, median, score, show: score >= settings.multiplier && post.views >= settings.minViews };
  }

  function cleanSettings(input = {}) {
    if (!input || typeof input !== 'object') input = {};
    const { enabled, multiplier, minViews } = input;
    return {
      enabled: enabled === true,
      theme: ['light', 'dark', 'system'].includes(input.theme) ? input.theme : defaults.theme,
      paceEnabled: input.paceEnabled !== false,
      badges: input.badges !== false,
      earlyMinutes: [30, 60, 120, 240, 360].includes(input.earlyMinutes)
        ? input.earlyMinutes
        : defaults.earlyMinutes,
      earlyReplies:
        Number.isInteger(input.earlyReplies) && input.earlyReplies >= 0 && input.earlyReplies <= 10000
          ? input.earlyReplies
          : defaults.earlyReplies,
      multiplier:
        Number.isFinite(multiplier) && multiplier >= 1 && multiplier <= 1000
          ? multiplier
          : defaults.multiplier,
      minViews:
        Number.isSafeInteger(minViews) && minViews >= 0 && minViews <= 1e9 ? minViews : defaults.minViews,
    };
  }

  function rank(posts, history, settings, now = Date.now()) {
    const byId = new Map(posts.map((p) => [p.id, p]));
    const all = [...byId.values()]
      .map((post) => {
        const result = evaluate(post, history.get(post.handle) || [], settings, now);
        return { ...post, ...result, match: result.score !== null && result.show };
      })
      .sort((a, b) => (b.views ?? -1) - (a.views ?? -1));
    const matches = all.filter((p) => p.match).sort((a, b) => b.score - a.score);
    return { all, matches, scored: all.filter((p) => p.score !== null).length };
  }

  // Sessions belong to an open panel, one per timeline per tab. Never serialize them.
  const sessionLimit = 2000;
  const hour = 3600000;
  function createSession() {
    return {
      posts: new Map(),
      batch: 0,
      announced: new Set(),
      pending: new Set(),
      spark: new Set(),
      ready: false,
      selected: null,
      held: null,
      scroll: 0,
      filter: '',
      limit: 30,
    };
  }

  function paceOf(post) {
    const age = post.measuredAt - post.createdAt;
    if (post.views == null || post.views <= 0 || !Number.isFinite(age) || age < 0 || age > day) return null;
    // A one-minute-old post is especially noisy. Treat it as at least half an hour old.
    return post.views / Math.max(0.5, age / hour);
  }

  function record(session, posts, now = Date.now()) {
    const batch = ++session.batch;
    for (const p of posts) {
      const old = session.posts.get(p.id);
      if (old) session.posts.delete(p.id);
      const views = p.views ?? old?.views ?? null;
      // Only count an increase observed on X. A missing counter or a correction
      // starts a fresh interval. Unrelated DOM changes never advance this clock.
      let base = old?.base,
        gain = old?.gain;
      if (p.views != null) {
        if (!base || p.views < old.views || now < base.at) {
          base = { views: p.views, at: now };
          gain = null;
        } else if (p.views > old.views && now > base.at) {
          const ms = now - base.at;
          gain = { delta: p.views - base.views, ms };
          if (ms >= 60000) base = { views: p.views, at: now };
        }
      }
      const item = {
        ...p,
        views,
        base,
        gain,
        lastSeen: p.views != null ? now : (old?.lastSeen ?? now),
        replies: p.replies ?? old?.replies ?? null,
        peerCount: old?.peerCount,
        paceCutoff: old?.paceCutoff,
        text: p.text || old?.text || '',
        measuredAt: views === old?.views ? old.measuredAt : now,
        batch: old?.batch ?? batch,
        reference: old?.reference ?? null,
      };
      session.posts.set(p.id, item);
    }
    while (session.posts.size > sessionLimit) session.posts.delete(session.posts.keys().next().value);

    // Keep the comparison from when the post was encountered. Later scrolls must
    // not make an earlier flag disappear simply because the feed mix changed.
    const recent = [...session.posts.values()]
      .map((item) => ({ item, rate: paceOf(item) }))
      .filter((x) => x.rate !== null)
      .sort((a, b) => a.rate - b.rate);
    if (recent.length <= pacePeers) return;
    const peers = recent.length - 1;
    const mid = Math.floor(peers / 2);
    const cutoff = Math.ceil((peers * pacePercentile) / 100) - 1;
    recent.forEach(({ item }, index) => {
      if (item.reference != null) return;
      const other = (i) => recent[i + (i >= index ? 1 : 0)].rate;
      // Both references exclude this post and remain fixed together. A tie at
      // the cutoff is not faster than the peer at that rank.
      item.paceCutoff = other(cutoff);
      item.peerCount = peers;
      item.reference = peers % 2 ? other(mid) : (other(mid - 1) + other(mid)) / 2;
    });
  }

  // A small conversation is a discovery filter, never a forecast of exposure.
  function isEarly(p, now = Date.now(), settings = defaults) {
    const age = now - p.createdAt;
    return (
      !!p.flag &&
      age >= 0 &&
      age < (settings.earlyMinutes ?? 120) * 60000 &&
      Number.isSafeInteger(p.replies) &&
      p.replies >= 0 &&
      p.replies <= (settings.earlyReplies ?? 25)
    );
  }
  function inView(p, view, filter) {
    if (view === 'all') return true;
    if (view === 'early') return p.early;
    return !!p.flag && (!filter || p.flag === filter);
  }
  // Match the visible order and filter. Reviewing one item never clears its neighbours.
  function pendingFor(session, ranked, view) {
    if (view === 'all' || !session.pending.size) return [];
    return ranked.flagged.filter((p) => session.pending.has(p.id) && inView(p, view, session.filter));
  }
  function strength(p) {
    return p.flag === 'creator' ? p.score : p.pace;
  }
  function sessionRank(session, loaded, history, settings, now = Date.now()) {
    const live = new Set(loaded.map((p) => p.id));
    const { all, scored } = rank([...session.posts.values()], history, settings, now);
    const flagged = [];
    for (const p of all) {
      p.live = live.has(p.id);
      const rate = paceOf(p);
      p.pace = p.reference && rate != null ? rate / p.reference : null;
      p.fast =
        settings.paceEnabled &&
        p.pace != null &&
        rate > p.paceCutoff &&
        p.pace >= settings.multiplier &&
        p.views >= settings.minViews;
      if (p.match) p.flag = 'creator';
      else if (p.fast) p.flag = 'pace';
      p.early = isEarly(p, now, settings);
      p.rate = rate;
      if (p.flag) flagged.push(p);
    }
    flagged.sort((a, b) => Number(b.live) - Number(a.live) || b.batch - a.batch || strength(b) - strength(a));
    const active = flagged.filter((p) => p.live);
    return { all, scored, flagged, active, loaded: live.size };
  }

  // First render establishes the list. Later arrivals stay reviewable until
  // acknowledged. A recycled row or a changing multiple is not a new post.
  function arrivals(session, order, quiet = false) {
    const ids = new Set(order.flagged.map((p) => p.id));
    const fresh = [];
    for (const id of session.announced) if (!session.posts.has(id)) session.announced.delete(id);
    for (const set of [session.pending, session.spark])
      for (const id of set) if (!ids.has(id)) set.delete(id);
    for (const id of ids) {
      if (session.ready && !quiet && !session.announced.has(id)) {
        fresh.push(id);
        session.pending.add(id);
        session.spark.add(id);
      }
      session.announced.add(id);
    }
    if (order.all.length) session.ready = true;
    return fresh;
  }

  globalThis.BreakoutsModel = {
    arrivals,
    isEarly,
    inView,
    pendingFor,
    strength,
    parseReplies,
    bookmark,
    multiple,
    createSession,
    record,
    sessionRank,
    sessionLimit,
    cleanSettings,
    rank,
    day,
    handlePattern,
    defaults,
    minSamples,
    pacePeers,
    pacePercentile,
    targetSamples,
    parseCount,
    parseViewLabel,
    isEligible,
    mergeSamples,
    baseline,
    evaluate,
  };
})();
