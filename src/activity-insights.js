import { bucket, interval } from './activity.js';

export function hourlyBins(deltas, end) {
  return Array.from({ length: 48 }, (_, index) => bucket(deltas, end - (47 - index) * 6, 6));
}

// Require observed activity, a full quiet hour, and a sustained pickup. Gaps cannot trigger the flag.
export function secondWave(bins, deltas) {
  const latest = bins.at(-1), quiet = bins.at(-2);
  if (latest.count !== 6 || quiet.count !== 6 || latest.sum < 12 || latest.sum < 3 * quiet.sum) return false;
  const prior = bins.slice(0, -2);
  let contiguousPeak = 0;
  for (const hour of prior) {
    contiguousPeak = hour.count === 6 ? Math.max(contiguousPeak, hour.sum) : 0;
  }
  let risingIntervals = 0;
  for (let slot = latest.end - 5; slot <= latest.end; slot++) if (deltas.get(slot) > 0) risingIntervals++;
  return contiguousPeak >= Math.max(12, quiet.sum * 3) && risingIntervals >= 3;
}

export const milestones = [1, 6, 24, 48];
export function ageComparisons(db, post, now) {
  const checkpoint = db.prepare(`SELECT impressions, likes, replies, bookmarks, sampled FROM activity_samples
    WHERE post=? AND sampled>=? AND sampled<? ORDER BY sampled LIMIT 1`);
  const peers = db.prepare(`SELECT id, created FROM activity_posts WHERE kind=? AND created<? ORDER BY created DESC`)
    .all(post.kind, post.created);
  function observe(item, hours) {
    const target = Date.parse(item.created) + hours * 3_600_000;
    return target <= now ? checkpoint.get(item.id, target, Math.min(now + 1, target + interval)) : undefined;
  }
  return milestones.map(hours => {
    const own = observe(post, hours);
    const previous = [];
    for (const peer of peers) {
      const sample = observe(peer, hours);
      if (sample) previous.push(sample);
      if (previous.length === 10) break;
    }
    return {hours, own, previous, due: Date.parse(post.created) + hours * 3_600_000 <= now};
  });
}

export function comparison(values, own) {
  const sorted = values.filter(Number.isFinite).sort((a,b) => a-b);
  function quantile(fraction) {
    const index = (sorted.length - 1) * fraction;
    const low = sorted[Math.floor(index)], high = sorted[Math.ceil(index)];
    return Math.round(low + (high - low) * (index % 1));
  }
  return { n: sorted.length, ahead: Number.isFinite(own) ? sorted.filter(v => own > v).length : null,
    range: sorted.length >= 5 ? [quantile(.25), quantile(.75)] : null };
}

// April Wang's test for a post that travels: more people save it than like it.
// Returns null until X has reported a bookmark count; a missing like count is read as zero.
export function savesAgainstLikes(sample) {
  if (!Number.isFinite(sample?.bookmarks)) return null;
  const likes = Number.isFinite(sample.likes) ? sample.likes : 0;
  return { bookmarks: sample.bookmarks, likes, perLike: sample.bookmarks / Math.max(1, likes), ahead: sample.bookmarks > likes };
}
