import assert from 'node:assert/strict';
import test from 'node:test';
import { growthDeck, growthFacts } from '../src/growth.js';
import { renderSlides } from '../src/xray.js';

const hour = 3_600_000;
const start = Date.parse('2026-11-01T00:00:00Z');

function account() {
  const posts = Array.from({ length: 60 }, (_, index) => ({
    id: String(index), publishedAt: start + index * 2.4 * hour, observedAt: start + 30 * 24 * hour,
    text: index % 3 === 0 ? `How cooked are your ${index}s https://t.co/x` : `Plain note number ${index} with a few more words`,
    attachments: index % 3 === 0 ? ['image'] : [], hashtags: [], impressions: index % 3 === 0 ? 150 : 100, likes: 4, replies: 1, reposts: 0, quotes: 0, bookmarks: 1,
  }));
  Object.assign(posts[12], { impressions: 50_000, likes: 50, bookmarks: 80 });
  Object.assign(posts[15], { impressions: 3_000, likes: 30, replies: 20 });
  Object.assign(posts[40], { impressions: 2_000, likes: 100, text: 'My first payout: $900 from X' });
  posts.push({ ...posts[0], id: 'odd', publishedAt: start + hour, impressions: 500_000, likes: 10 }, { ...posts[0], id: 'unmeasured', impressions: null });
  return { username: 'ann', name: 'Ann Lee', followers: 5_000, posts };
}

test('finds the hits, the repeated opener and what readers did with each hit', () => {
  const facts = growthFacts([account()]);
  assert.equal(facts.posts.length, 60);
  assert.deepEqual(facts.odd, { count: 1, views: 500_000, likes: 10 });
  assert.equal(facts.total, 39 * 100 + 18 * 150 + 55_000);
  assert.equal(facts.hits.length, 3);
  const [ann] = facts.accounts;
  assert.equal(ann.name, 'Ann');
  assert.equal(ann.median, 100);
  assert.equal(ann.perDay, 10);
  assert.deepEqual(ann.kinds, { saved: 1, liked: 1, answered: 1 });
  assert.equal(ann.openers[0].key, 'how cooked');
  assert.equal(ann.openers[0].label, 'How cooked');
  assert.equal(ann.openers[0].count, 20);
  assert.equal(ann.receipts.count, 1);
  assert.equal(facts.series.account, 'Ann');
  assert.equal(facts.series.jackpotTry, 5);
  assert.equal(facts.series.hits, 2);
  assert.equal(facts.series.sibling.hours, 7);
  assert.equal(facts.series.sibling.views, 3_000);
  assert.equal(facts.clock, null);
});

test('writes a deck that renders, and leaves out slides the data cannot support', () => {
  const deck = growthDeck(growthFacts([account()]), { handle: '@me' });
  const tags = deck.slides.map(({ tag }) => tag);
  assert.deepEqual(tags, ['The skyline', 'The lottery', 'The machine', 'The shell', 'The draw', 'Kinds of hit', 'The recipe']);
  assert.equal(deck.subject, '1 account, 60 posts');
  assert.match(deck.source, /60 posts by @ann, read from X on 1 Dec 2026\. Replies are not included\. 1 post with 500,000 views and 10 likes is left out\./);
  assert.deepEqual(deck.slides[0].title, ['61,600 views.', '3 posts did the work.']);
  assert.equal(deck.slides[0].blocks[0].values.length, 60);
  assert.equal(renderSlides(deck).length, 7);
});

test('says what to do when an account has too few posts', () => {
  assert.throws(() => growthFacts([{ ...account(), posts: account().posts.slice(0, 6) }]), /@ann has 6 measured posts\. Audit it deeper on the Reverse Engineer tab first\./);
  assert.throws(() => growthFacts([]), /Name at least one audited account\./);
});
