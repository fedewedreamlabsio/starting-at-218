// The chart reader only sees saved posts. A missing checkpoint stays missing.
const hour = 3_600_000;
const interval = 600_000;
const normal = text => text.replace(/(\s*https:\/\/t\.co\/\w+)+\s*$/i, '').trim().replace(/\s+/gu, ' ').toLowerCase();
const median = values => (values[Math.floor((values.length-1)/2)] + values[Math.floor(values.length/2)]) / 2;

export function resolveMatches(charts) {
  const grouped = new Map();
  for (const chart of charts) {
    const id = chart.result.id;
    if (!id) continue;
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id).push(chart);
  }
  for (const group of grouped.values()) {
    if (group.length < 2) continue;
    const pinned = group.filter(chart => chart.spec.postId);
    for (const chart of group) {
      if (pinned.length === 1 && chart === pinned[0]) continue;
      chart.result = { status: 'Shared match. Check postId.' };
    }
  }
}

// Use the last 30 observed peer posts at the same age. Later posts never
// change the target for an earlier chart.
export function chartResults(db, now = Date.now()) {
  const ready = db?.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name IN ('activity_samples','activity_posts')").get().n === 2;
  const posts = ready ? db.prepare("SELECT id, created, title FROM activity_posts WHERE kind='Post' ORDER BY created DESC").all() : [];
  const query = ready && db.prepare(`SELECT impressions, replies, bookmarks, reposts, quotes FROM activity_samples
    WHERE post=? AND sampled>=? AND sampled<? AND impressions IS NOT NULL ORDER BY sampled LIMIT 1`);
  const cache = new Map();
  function sample(post, hours) {
    const key = post.id + '/' + hours;
    if (!cache.has(key)) {
      const t = Date.parse(post.created) + hours * hour;
      cache.set(key, query.get(post.id, t, Math.min(t+interval, now+1)) ?? null);
    }
    return cache.get(key);
  }
  function baseline(hours, before) {
    const views = [];
    for (const post of posts) {
      if (before && post.created >= before) continue;
      const reading = sample(post, hours);
      if (reading) views.push(reading.impressions);
      if (views.length === 30) break;
    }
    views.sort((a,b) => a-b);
    if (views.length < 10) return { count: views.length, median: null, target:null };
    const typical = median(views);
    const target = hours === 3 ? views[Math.ceil(views.length * 0.9) - 1] : Math.ceil(typical * 2);
    return { count: views.length, median: typical, target: Math.max(1, target) };
  }
  const current = [3,24].map(h => baseline(h));
  function match(spec) {
    if (spec.sample) return { status:'Sample' };
    const caption = normal(spec.caption || spec.shell+' '+spec.blank);
    const matches = posts.filter(p => spec.postId ? p.id === spec.postId : normal(p.title) === caption);
    if (matches.length > 1) return {status:'Multiple matches. Set postId.'};
    if (!matches.length) return {status:spec.postId ? 'ID not tracked' : 'Awaiting post'};
    const [post] = matches;
    const checkpoints = [3,24].map(h => {
      const own = sample(post, h);
      const due = Date.parse(post.created) + h * hour;
      return { own, baseline: baseline(h, post.created), gap: !own && now >= due + interval };
    });
    const [early, day] = checkpoints;
    const above = p => p.own && p.baseline.target !== null && p.own.impressions >= p.baseline.target;
    let status = 'Collecting';
    if (day.own) {
      const m = day.own;
      const shared = m.bookmarks > 0 || m.reposts > 0 || m.quotes > 0;
      const unknown = [m.bookmarks, m.reposts, m.quotes, m.replies].some(n => n == null);
      if (day.baseline.target === null) status = 'Too few peers';
      else if (!above(day)) status = 'Test next topic';
      else if (shared || m.replies >= 3) status = 'Expand';
      else status = unknown ? 'Incomplete counts' : 'Reach only';
    } else if (day.gap) status = 'Missed 24h';
    else if (above(early)) status = 'Read replies';
    return {id:post.id, status, checkpoints};
  }
  return { current, match };
}
