import { day, hookOpening, hookPattern } from './hook-patterns.js';

const ageBands = [2, 8, 31, 91, 366];

function median(values) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function weekStart(time) {
  const date = new Date(time);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

function dailyCadence(posts, cutoff) {
  if (!posts.length) return [];
  const byDay = Object.groupBy(posts, post => new Date(post.publishedAt).toISOString().slice(0, 10));
  const oldest = posts.at(-1).publishedAt;
  const rows = [];
  for (let timestamp = Math.floor(cutoff / day) * day; timestamp + day > oldest; timestamp -= day) {
    const date = new Date(timestamp).toISOString().slice(0, 10);
    const entries = byDay[date] ?? [];
    const measured = entries.filter(post => Number.isSafeInteger(post.impressions));
    rows.push({
      date, posts: entries.length, originals: entries.filter(post => post.kind === 'Original').length,
      quotes: entries.filter(post => post.kind === 'Quote').length, replies: entries.filter(post => post.kind === 'Reply').length,
      impressions: entries.length && !measured.length ? null : measured.reduce((sum, post) => sum + post.impressions, 0),
      measured: measured.length, partial: timestamp < oldest || timestamp + day > cutoff,
    });
  }
  return rows;
}

function summarizeGroups(groups) {
  return Object.entries(groups).map(([label, posts]) => ({
    label, count: posts.length, median: median(posts.flatMap((post) => post.impressions === null ? [] : [post.impressions])),
    example: posts.reduce((best, post) => (post.impressions ?? -1) > (best.impressions ?? -1) ? post : best),
  })).sort((a, b) => b.count - a.count);
}

function relativeReach(measured) {
  const groups = Object.groupBy(measured, (post) => {
    const age = Math.max(0, (post.observedAt - post.publishedAt) / day);
    const band = ageBands.findIndex((limit) => age < limit);
    return `${post.kind}:${post.format}:${band}`;
  });
  const scored = [];
  for (const posts of Object.values(groups)) {
    if (posts.length < 6) continue;
    const sorted = posts.toSorted((a, b) => a.impressions - b.impressions);
    const peerCount = sorted.length - 1;
    const middle = Math.floor(peerCount / 2);
    for (const [rank, post] of sorted.entries()) {
      const peerAt = (index) => sorted[index + Number(index >= rank)].impressions;
      const baseline = peerCount % 2 ? peerAt(middle) : (peerAt(middle) + peerAt(middle - 1)) / 2;
      if (baseline > 0) scored.push({ ...post, baseline, peerCount, multiple: post.impressions / baseline });
    }
  }
  return scored.filter((post) => post.impressions >= 500 && post.multiple > 1)
    .sort((a, b) => b.multiple - a.multiple || b.impressions - a.impressions).slice(0, 10);
}

export function analyzeReverseAudit(audit, posts) {
  const profile = JSON.parse(audit.profile);
  const measured = posts.filter((post) => post.impressions !== null);
  const opens = posts.map((post) => ({ ...post, opening: hookOpening(post.text), pattern: hookPattern(post.text) }));
  const buckets = Object.groupBy(posts, (post) => weekStart(post.publishedAt));
  const lastWeek = weekStart(Date.parse(audit.end_time));
  const recentWeeks = Array.from({ length: 10 }, (_, index) => {
    const week = new Date(Date.parse(lastWeek) - index * 7 * day).toISOString().slice(0, 10);
    return { week, posts: buckets[week]?.length ?? 0 };
  });
  const tags = new Map();
  for (const post of posts) {
    for (const tag of new Set(post.hashtags.filter((tag) => typeof tag === 'string').map((tag) => tag.toLowerCase()))) {
      tags.set(tag, (tags.get(tag) ?? 0) + 1);
    }
  }
  return {
    profile, count: posts.length, measured: measured.length,
    oldest: posts.at(-1)?.publishedAt ?? null, newest: posts[0]?.publishedAt ?? null,
    medianImpressions: median(measured.map(({ impressions }) => impressions)),
    days: dailyCadence(posts, Date.parse(audit.end_time)),
    weeks: recentWeeks.filter(({ week }) => posts.length && week >= weekStart(posts.at(-1).publishedAt)).reverse(),
    formats: summarizeGroups(Object.groupBy(posts, ({ kind, format }) => `${kind} · ${format}`)),
    patterns: summarizeGroups(Object.groupBy(opens.filter(({ pattern }) => pattern), ({ pattern }) => pattern.name)),
    hashtags: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 10),
    top: measured.toSorted((a, b) => b.impressions - a.impressions).slice(0, 10),
    outliers: relativeReach(measured),
  };
}

export function reverseEvidence(audit, posts, report) {
  return {
    source: 'X API v2 user timeline and public profile lookup',
    method: 'REA evidence workflow adapted to public X account analysis',
    profileObservedAt: new Date(audit.profile_at).toISOString(),
    coverage: { includeReplies: Boolean(audit.include_replies), selectedReadLimit: audit.target, reservedOrUsedReads: audit.reads,
      status: audit.status, note: audit.note, timelineExhausted: Boolean(audit.exhausted), latestAllowedPostTime: audit.end_time },
    observations: report,
    posts,
    unknowns: [
      'Follower change before this profile observation.',
      'The causal contribution of the hook, media, timing, distribution, or paid reach.',
      'Posts outside the returned timeline, protected or deleted posts, and private performance metrics.',
    ],
  };
}
