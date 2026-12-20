// "Growth X-ray": what carried the views of accounts audited on the Reverse Engineer tab.
// growthFacts measures the stored posts. growthDeck turns the measurements into a first draft
// of a carousel deck for src/xray.js. The words in the deck are meant to be edited afterwards.

import { day, hour } from './hook-patterns.js';

const hitMultiple = 10;
const minPosts = 10;
const minOpener = 5;

const sum = (values) => values.reduce((total, value) => total + value, 0);
const views = (posts) => sum(posts.map(({ impressions }) => impressions));
const perThousand = (posts, key) => views(posts) ? sum(posts.map((post) => post[key])) / views(posts) * 1000 : 0;
const utcDay = (time) => new Date(time).toISOString().slice(0, 10);

function median(values) {
  if (!values.length) return 0;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const usual = (posts) => median(posts.map(({ impressions }) => impressions));
const bare = (text) => text.replace(/https?:\/\/\S+/g, '').replace(/[^\p{L}\p{N}\s$]/gu, '').trim();
const countWords = (text) => bare(text).split(/\s+/).filter(Boolean).length;
// Huge reach with almost no likes is not ordinary feed reach, and would drown everything else.
const isOdd = (post) => post.impressions >= 100_000 && post.likes * 5000 < post.impressions;
const showsNumbers = (post) => /payout|\$\d[\d,.]*\s*(from|in|earned)|\b\d[\d,.]*k?\+?\s*(new )?followers|\d[\d.]*M\+? impressions|→\s*\d/i.test(post.text);
const hitKind = (post) => post.bookmarks >= post.likes ? 'saved' : post.replies >= 0.4 * post.likes ? 'answered' : 'liked';

function openers(posts, total, middle) {
  const groups = Object.groupBy(posts, ({ text }) => {
    const first = bare(text).split(/\s+/).slice(0, 2);
    return first.length === 2 ? first.join(' ').toLowerCase() : '';
  });
  return Object.entries(groups).filter(([key, group]) => key && group.length >= minOpener).map(([key, group]) => {
    const spellings = Object.entries(Object.groupBy(group, ({ text }) => bare(text).split(/\s+/).slice(0, 2).join(' ')));
    const label = spellings.sort((a, b) => b[1].length - a[1].length)[0][0];
    return { key, label: label[0].toUpperCase() + label.slice(1), posts: group, count: group.length, share: views(group) / total,
      median: usual(group), multiple: middle ? usual(group) / middle : 0 };
  }).sort((a, b) => b.share - a.share);
}

function measureAccount({ username, name, followers, posts }) {
  const measured = posts.filter(({ impressions }) => Number.isFinite(impressions)).toSorted((a, b) => a.publishedAt - b.publishedAt);
  const kept = measured.filter((post) => !isOdd(post));
  if (kept.length < minPosts) throw new Error(`@${username} has ${kept.length} measured posts. Audit it deeper on the Reverse Engineer tab first.`);
  const total = views(kept);
  const middle = usual(kept);
  const hits = kept.filter(({ impressions }) => impressions >= hitMultiple * middle);
  const rest = kept.filter(({ impressions }) => impressions < hitMultiple * middle);
  const ranked = kept.map(({ impressions }) => impressions).sort((a, b) => b - a);
  const numbers = kept.filter(showsNumbers);
  const others = kept.filter((post) => !showsNumbers(post));
  const perLike = (group) => sum(group.map(({ likes }) => likes)) ? sum(group.map(({ bookmarks }) => bookmarks)) / sum(group.map(({ likes }) => likes)) : 0;
  const kinds = { saved: 0, liked: 0, answered: 0 };
  for (const post of hits) kinds[hitKind(post)] += 1;
  return {
    username, name: /^\p{L}+/u.exec(name ?? '')?.[0] ?? username, followers: followers ?? null, posts: kept, odd: measured.filter(isOdd),
    total, median: middle, best: ranked[0], hits, hitShare: views(hits) / total, kinds,
    topTenth: sum(ranked.slice(0, Math.ceil(ranked.length / 10))) / total,
    perDay: Math.round(median(Object.values(Object.groupBy(kept, ({ publishedAt }) => utcDay(publishedAt))).map((group) => group.length))),
    days: Math.max(1, Math.round((kept.at(-1).publishedAt - kept[0].publishedAt) / day)),
    words: Math.round(median(kept.map(({ text }) => countWords(text)))),
    imageShare: kept.filter(({ attachments }) => attachments?.length).length / kept.length,
    hashtags: kept.filter(({ hashtags }) => hashtags?.length).length,
    likes: perThousand(kept, 'likes'), replies: perThousand(kept, 'replies'),
    savesOnHits: perLike(hits), savesOnRest: perLike(rest),
    openers: openers(kept, total, middle),
    receipts: { count: numbers.length, postShare: numbers.length / kept.length, viewShare: views(numbers) / total,
      hits: numbers.filter((post) => hits.includes(post)).length, replies: perThousand(numbers, 'replies'), otherReplies: perThousand(others, 'replies') },
  };
}

// The most-used opener that carried the largest share of an account's views, as a run of tries.
function bestSeries(accounts) {
  const candidates = accounts.flatMap((account) => account.openers.filter(({ count }) => count >= 10).map((opener) => ({ account, opener })));
  if (!candidates.length) return null;
  const { account, opener } = candidates.sort((a, b) => b.opener.share - a.opener.share)[0];
  const limit = hitMultiple * account.median;
  const tries = opener.posts;
  const jackpot = tries.reduce((best, post) => post.impressions > best.impressions ? post : best);
  const soon = tries.filter((post) => post.publishedAt > jackpot.publishedAt && post.publishedAt - jackpot.publishedAt <= day && post.impressions >= limit);
  const sibling = soon.reduce((best, post) => !best || post.impressions > best.impressions ? post : best, null);
  const later = tries.filter((post) => post.publishedAt - jackpot.publishedAt > day);
  return {
    account: account.name, label: opener.label, count: opener.count, share: opener.share, multiple: opener.multiple,
    values: tries.map((post) => [post.impressions, 0, post.impressions >= limit ? 1 : 0]),
    hits: tries.filter(({ impressions }) => impressions >= limit).length, accountHitRate: account.hits.length / account.posts.length,
    jackpotTry: tries.indexOf(jackpot) + 1, jackpotViews: jackpot.impressions,
    sibling: sibling && { at: tries.indexOf(sibling), hours: Math.round((sibling.publishedAt - jackpot.publishedAt) / hour), views: sibling.impressions },
    later: { count: later.length, best: Math.max(0, ...later.map(({ impressions }) => impressions)), hits: later.filter(({ impressions }) => impressions >= limit).length },
  };
}

// An account that posts around the clock is a fair test of whether the hour matters.
function clockTest(accounts) {
  const fair = accounts.map((account) => ({ account, blocks: Array.from({ length: 8 }, (_, index) => account.posts.filter(({ publishedAt }) => Math.floor(new Date(publishedAt).getUTCHours() / 3) === index)) }))
    .filter(({ blocks }) => blocks.every((block) => block.length >= 15)).sort((a, b) => b.account.posts.length - a.account.posts.length)[0];
  if (!fair) return null;
  const blocks = fair.blocks.map((block, index) => ({ from: index * 3, median: usual(block), count: block.length }));
  const ranked = fair.account.openers.toSorted((a, b) => b.median - a.median);
  return { account: fair.account.name, posts: fair.account.posts.length, days: fair.account.days, blocks,
    spread: Math.max(...blocks.map((block) => block.median)) / Math.min(...blocks.map((block) => block.median)),
    openers: ranked.length >= 2 && ranked.at(-1).median ? { best: ranked[0], weakest: ranked.at(-1), spread: ranked[0].median / ranked.at(-1).median } : null };
}

// A much-used opener whose usual views fell week after week.
function fadedFormat(accounts) {
  const found = accounts.flatMap((account) => account.openers.filter(({ count }) => count >= 20).map((opener) => {
    const week = ({ publishedAt }) => Math.floor((publishedAt - account.posts[0].publishedAt) / (7 * day));
    const weeks = Object.entries(Object.groupBy(opener.posts, week)).filter(([, group]) => group.length >= 5)
      .map(([index, group]) => ({ week: Number(index) + 1, count: group.length, median: usual(group) }));
    if (weeks.length < 2 || !weeks[0].median) return null;
    const others = account.posts.filter((post) => !opener.posts.includes(post));
    const otherWeek = (index) => usual(others.filter((post) => week(post) === index - 1));
    return { account: account.name, label: opener.label, count: opener.count, postShare: opener.count / account.posts.length, weeks,
      drop: 1 - weeks.at(-1).median / weeks[0].median, likes: perThousand(opener.posts, 'likes'), otherLikes: perThousand(others, 'likes'),
      otherChange: otherWeek(weeks[0].week) ? otherWeek(weeks.at(-1).week) / otherWeek(weeks[0].week) - 1 : 0,
      wholeLastWeek: account.posts.at(-1).publishedAt - account.posts[0].publishedAt >= weeks.at(-1).week * 7 * day };
  })).filter((format) => format && format.drop >= 0.3).sort((a, b) => b.drop - a.drop);
  return found[0] ?? null;
}

export function growthFacts(input) {
  if (!Array.isArray(input) || !input.length) throw new Error('Name at least one audited account.');
  const accounts = input.map(measureAccount);
  const posts = accounts.flatMap((account) => account.posts);
  const hits = accounts.flatMap((account) => account.hits);
  const odd = accounts.flatMap((account) => account.odd);
  const total = views(posts);
  const scoreboard = accounts.filter(({ receipts }) => receipts.count >= 10 && receipts.viewShare > receipts.postShare).sort((a, b) => b.receipts.viewShare - a.receipts.viewShare)[0] ?? null;
  return {
    accounts, posts, hits, total, hitShare: views(hits) / total,
    odd: { count: odd.length, views: views(odd), likes: sum(odd.map(({ likes }) => likes)) },
    readOn: Math.max(...posts.map(({ observedAt }) => observedAt ?? 0)),
    series: bestSeries(accounts), clock: clockTest(accounts), faded: fadedFormat(accounts), scoreboard: scoreboard?.name ?? null,
  };
}

const whole = (value) => Math.round(value).toLocaleString('en-US');
const percent = (value) => `${Math.round(value * 100)}%`;
const millions = (value, digits = 1) => String(Number((value / 1e6).toFixed(digits)));
const short = (value) => value >= 1e6 ? `${millions(value)}M` : value >= 1e4 ? `${Math.round(value / 1e3)}k` : whole(value);
const times = (value) => `${value.toFixed(1)}×`;
const plural = (count, word) => `${whole(count)} ${word}${count === 1 ? '' : 's'}`;
const list = (items) => items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const clockLabel = (from) => `${String(from).padStart(2, '0')}:00 to ${String(from + 3).padStart(2, '0')}:00`;

export function growthDeck(facts, { handle } = {}) {
  const { accounts, posts, hits, series, clock, faded } = facts;
  const hitIds = new Set(hits);
  const starts = accounts.map((account, index) => ({ at: sum(accounts.slice(0, index).map(({ posts: own }) => own.length)), label: account.name }));
  const biggest = accounts.toSorted((a, b) => b.best / b.median - a.best / a.median)[0];
  const followed = accounts.filter(({ followers }) => followers).toSorted((a, b) => b.followers - a.followers);
  const board = accounts.find(({ name }) => name === facts.scoreboard);
  const shells = accounts.flatMap((account) => account.openers.filter(({ multiple }) => multiple >= 1.2).map((opener) => ({ ...opener, account: account.name })))
    .sort((a, b) => b.multiple - a.multiple).slice(0, 5);
  const kinds = { saved: sum(accounts.map((account) => account.kinds.saved)), liked: sum(accounts.map((account) => account.kinds.liked)), answered: sum(accounts.map((account) => account.kinds.answered)) };
  const answered = accounts.toSorted((a, b) => b.kinds.answered - a.kinds.answered)[0];
  const leading = (account) => Object.entries(account.kinds).sort((a, b) => b[1] - a[1])[0];
  const date = new Date(facts.readOn).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const slides = [];

  slides.push({ tag: 'The skyline', title: [`${facts.total >= 1e6 ? `${millions(facts.total)} million` : whole(facts.total)} views.`, `${plural(hits.length, 'post')} did the work.`],
    lede: `Every bar is one post from ${plural(accounts.length, 'account')}. Taller means more views. A yellow bar is a hit: at least ten times that account’s usual post.`,
    blocks: [
      { type: 'barcode', values: posts.map((post) => [post.impressions, 0, hitIds.has(post) ? 1 : 0]), scale: 'sqrt', highlight: 'flag', height: 300,
        marks: accounts.length > 1 ? starts : [], caption: 'In the order they were posted. Heights are compressed so the small posts stay visible.' },
      { type: 'stats', items: [{ value: posts.length, label: 'posts measured' }, { value: percent(hits.length / posts.length), label: 'of them were hits' }, { value: percent(facts.hitShare), label: 'of all views came from those hits' }] } ],
    steal: `Stop studying the best post. Study the ${whole(posts.length)} around it.` });

  slides.push({ tag: 'The lottery', title: ['The usual post', 'barely counts.'],
    lede: 'How much of each account’s views came from its best tenth of posts.',
    blocks: [
      { type: 'bars', max: 100, rows: accounts.map((account, index) => ({ label: account.name, value: Math.round(account.topTenth * 100), show: percent(account.topTenth), strong: index === 0 })) },
      { type: 'stats', items: [{ value: `${whole(biggest.best / biggest.median)}×`, label: `${biggest.name}’s best post against the usual one` },
        ...(followed.length ? [{ value: `${(followed[0].median / followed[0].followers * 100).toFixed(1)}%`, label: `${followed[0].name}’s usual views, as a share of followers` }] : []) ] },
      { type: 'notes', heading: 'Why it matters', items: [
        ...(followed.length ? [`**A big account does not carry a post.** ${followed[0].name} has ${whole(followed[0].followers)} followers and the usual post gets ${whole(followed[0].median)} views.`] : []),
        `**So the hit is the whole game.** The growth is ${plural(hits.length, 'post')}. The other ${whole(posts.length - hits.length)} are the price of finding them.`,
        `**How often it happens.** About ${list(accounts.filter(({ hits: own }) => own.length).map((account) => `one post in ${Math.round(account.posts.length / account.hits.length)} for ${account.name}`))}.` ] } ],
    steal: 'Count posts as lottery tickets. Judge a format by its best one in ten.' });

  const paces = accounts.map((account) => `${account.perDay} a day.`);
  slides.push({ tag: accounts.length === 1 ? 'The machine' : 'The machines', title: paces.length > 2 ? [paces.slice(0, 2).join(' '), paces.slice(2).join(' ')] : [paces.join(' '), 'Every day.'],
    lede: 'How each account posts, and what its hits look like.',
    blocks: [
      { type: 'swap', from: 'How they post', to: 'What their hits look like', rows: accounts.map((account) => ({ word: account.name,
        from: `${account.perDay} posts a day. ${account.imageShare >= 0.5 ? 'Mostly with an image' : 'Mostly text'}, about ${account.words} words.`,
        to: account.hits.length ? `${leading(account)[1]} of ${plural(account.hits.length, 'hit')} were mostly ${leading(account)[0]}.` : 'No hit in this window.' })) },
      { type: 'pairbars', first: 'likes per 1,000 views', second: 'replies per 1,000 views', rows: accounts.map((account) => ({ label: account.name, a: account.likes.toFixed(1), b: account.replies.toFixed(1) })) },
      { type: 'notes', heading: 'Why it matters', items: ['**Each machine is dull to run.** It is the same move every day. That is what makes it possible to keep up.'] } ],
    steal: 'Pick the one machine you can run every day.' });

  if (shells.length) {
    const lead = series ?? shells.toSorted((a, b) => b.share - a.share)[0];
    slides.push({ tag: 'The shell', title: ['One opener.', `${plural(lead.count, 'post')}. ${percent(lead.share)} of views.`],
      lede: `${lead.account} opened ${plural(lead.count, 'post')} with “${lead.label}”. They made ${percent(lead.share)} of that account’s views.`,
      blocks: [
        { type: 'bars', max: Math.max(...shells.map(({ multiple }) => multiple)) * 1.08, rows: shells.map((shell, index) => ({ label: `“${shell.label}”`, value: shell.multiple, show: times(shell.multiple), note: `${plural(shell.count, 'post')}, ${shell.account}`, strong: index === 0 })),
          caption: 'Usual views for posts with that opener, against the account’s usual post.' },
        { type: 'notes', heading: 'Why it works', items: [
          `**The shell is fixed and one slot changes.** That makes a post cheap enough to write ${whole(lead.count)} times.`,
          '**Look at what fills the slot.** Read the best five side by side. What changes between them is the part to make your own.' ] } ],
      steal: 'Write one first line with one blank. Change only the blank.' });
  }

  if (series) {
    const callouts = [{ at: series.jackpotTry - 1, text: `try ${series.jackpotTry}: ${short(series.jackpotViews)} views`, row: 0, side: series.jackpotTry > series.count * 0.6 ? 'left' : 'right' }];
    if (series.sibling) callouts.push({ at: series.sibling.at, text: `${series.sibling.hours} hours later: ${short(series.sibling.views)}`, row: 1, side: series.sibling.at > series.count * 0.6 ? 'left' : 'right' });
    slides.push({ tag: 'The draw', title: [`${plural(series.count, 'try').replace('trys', 'tries')}.`, `${plural(series.hits, 'hit')}. 1 jackpot.`],
      lede: `${series.account}’s “${series.label}” posts in the order they went out. Yellow bars are hits.`,
      blocks: [
        { type: 'barcode', values: series.values, scale: 'sqrt', highlight: 'flag', height: 270, callouts, caption: 'Heights are compressed so the small posts stay visible.' },
        { type: 'stats', items: [{ value: percent(series.hits / series.count), label: `hit rate inside the series. The account’s overall rate is ${percent(series.accountHitRate)}` },
          { value: series.later.count, label: `more tries after the first day. Best one: ${whole(series.later.best)} views` }] },
        { type: 'notes', heading: 'What it shows', items: [
          '**A shell makes each post cheap,** so the account can draw far more often. Compare the two hit rates above before believing it improves the odds.',
          ...(series.sibling ? [`**The hit was fed at once.** Another version went out ${series.sibling.hours} hours later and reached ${whole(series.sibling.views)} views.`] : []),
          ...(series.later.count >= 5 && !series.later.hits ? [`**Then it ran dry.** ${plural(series.later.count, 'later try').replace('trys', 'tries')} and no hit among them.`] : []) ] } ],
      steal: 'A format buys more draws, not better odds. When one lands, post its sibling the same day.' });
  }

  if (board) {
    const compared = accounts.filter(({ receipts }) => receipts.count >= 5);
    const more = compared.filter(({ receipts }) => receipts.replies > receipts.otherReplies).map(({ name }) => name);
    const fewer = compared.filter(({ receipts }) => receipts.replies <= receipts.otherReplies).map(({ name }) => name);
    slides.push({ tag: 'The scoreboard', title: ['The topic that works:', 'your own numbers.'],
      lede: 'Posts that show a payout, a follower count or a view count.',
      blocks: [
        { type: 'stats', items: [{ value: percent(board.receipts.postShare), label: `of ${board.name}’s posts show the account’s numbers` }, { value: percent(board.receipts.viewShare), label: 'of its views come from them' },
          { value: `${board.receipts.hits} of ${board.hits.length}`, label: 'of its hits are among them' }] },
        { type: 'pairbars', first: 'replies per 1,000 views on number posts', second: 'on other posts', rows: compared.map((account) => ({ label: account.name, a: account.receipts.replies.toFixed(1), b: account.receipts.otherReplies.toFixed(1) })) },
        { type: 'notes', heading: 'Why it works', items: [
          `**A number is a claim people can check, envy or ask about.** ${more.length ? `Number posts drew more replies per view for ${list(more)}${fewer.length ? `, and fewer for ${list(fewer)}` : ''}.` : 'Here they drew reach, not more replies per view.'}`,
          `**It gets repeated.** ${board.name} showed numbers in ${plural(board.receipts.count, 'post')} over ${plural(board.days, 'day')}.` ] } ],
      steal: 'Post your numbers every week, small ones included.' });
  }

  if (hits.length) {
    slides.push({ tag: 'Kinds of hit', title: ['A hit gets saved,', 'liked or answered.'],
      lede: `The ${plural(hits.length, 'hit')}, sorted by what readers did most.`,
      blocks: [
        { type: 'bars', max: Math.max(...Object.values(kinds)) * 1.3, rows: [{ label: 'Saved', value: kinds.saved, note: 'bookmarks beat likes', strong: true }, { label: 'Liked', value: kinds.liked, note: 'likes lead' }, { label: 'Answered', value: kinds.answered, note: 'replies reach 40% of likes' }] },
        { type: 'pairbars', first: 'bookmarks per like on hits', second: 'on the other posts', rows: accounts.filter(({ hits: own }) => own.length).map((account) => ({ label: account.name, a: account.savesOnHits.toFixed(2), b: account.savesOnRest.toFixed(2) })) },
        { type: 'notes', heading: 'What it shows', items: [
          ...(accounts.every((account) => !account.hits.length || account.savesOnHits > account.savesOnRest) ? ['**Hits are kept.** A hit collects more bookmarks per like than a normal post.'] : []),
          ...(answered.kinds.answered >= 3 ? [`**${answered.name} got answered.** ${answered.kinds.answered} of ${plural(answered.hits.length, 'hit')} were posts people replied to${answered.followers ? `, at ${whole(answered.followers)} followers` : ''}.`] : []),
          '**Decide the action first.** A chart to keep, an opinion to like, a question to answer. Each is a different post.' ] } ],
      steal: 'Decide what the reader should do with the post before you write it.' });
  }

  if (clock) {
    const best = Math.max(...clock.blocks.map(({ median: value }) => value));
    slides.push({ tag: 'The clock', title: ['Posted at every hour', `for ${plural(clock.days, 'day')}.`],
      lede: `${clock.account}’s ${whole(clock.posts)} posts went out at all hours of the day. That makes a fair test of timing.`,
      blocks: [
        { type: 'bars', rows: clock.blocks.map((block) => ({ label: clockLabel(block.from), value: Math.round(block.median), strong: block.median === best })), caption: 'Usual views by time of posting (UTC).' },
        { type: 'stats', items: [{ value: times(clock.spread), label: 'best three hours against the worst' }, ...(clock.openers ? [{ value: times(clock.openers.spread), label: 'best opener against the weakest' }] : [])] },
        { type: 'notes', heading: 'What it shows', items: [
          `**The clock moved the usual result by ${times(clock.spread)},** with at least ${Math.min(...clock.blocks.map(({ count }) => count))} posts in every three-hour block.`,
          ...(clock.openers ? [`**The first line moved it by ${times(clock.openers.spread)}.** “${clock.openers.best.label}” posts usually got ${whole(clock.openers.best.median)} views. “${clock.openers.weakest.label}” posts got ${whole(clock.openers.weakest.median)}.`] : []),
          '**One caveat.** This is one account.' ] } ],
      steal: clock.openers && clock.openers.spread > clock.spread ? 'Stop tuning the hour. Tune the first line.' : 'Test the hour on your own posts before trusting anyone’s best time.' });
  }

  if (faded) {
    slides.push({ tag: 'The fade', title: ['One format faded:', `down ${percent(faded.drop)}.`],
      lede: `${faded.account} opened ${plural(faded.count, 'post')} with “${faded.label}”.`,
      blocks: [
        { type: 'bars', rows: faded.weeks.map((week, index) => ({ label: `Week ${week.week}`, value: Math.round(week.median), note: plural(week.count, 'post'), strong: index === 0 })), caption: 'Usual views of those posts, week by week.' },
        { type: 'stats', items: [{ value: faded.likes.toFixed(1), label: 'likes per 1,000 views on those posts' }, { value: faded.otherLikes.toFixed(1), label: 'on everything else from the account' }, { value: percent(faded.postShare), label: 'of all its posts used it' }] },
        { type: 'notes', heading: 'What it shows', items: [
          `**It faded.** Usual views fell by ${percent(faded.drop)} between week ${faded.weeks[0].week} and week ${faded.weeks.at(-1).week}${faded.otherChange > 0.1 ? `, while the account’s other posts rose by ${percent(faded.otherChange)}` : ''}.`,
          ...(faded.likes < faded.otherLikes / 2 ? ['**It was hollow.** These posts earned under half the likes per view of the account’s other posts.'] : []),
          ...(faded.wholeLastWeek && faded.weeks.at(-1).count < faded.weeks[0].count / 2 ? [`**And it got cut,** from ${plural(faded.weeks[0].count, 'post')} in the first week to ${faded.weeks.at(-1).count} in the last.`] : []) ] } ],
      steal: 'Watch likes per view, not views. Drop a format when it fades.' });
  }

  const steps = ['**Choose** one way of posting and run it daily.',
    ...(shells.length ? ['**Write** one first line with one blank.', '**Change** only the blank from post to post.'] : []),
    '**Post** it many times. Most will do nothing.',
    ...(series?.sibling ? ['**Feed** a hit with its sibling the same day.'] : []),
    ...(board ? ['**Show** your numbers every week.'] : []),
    ...(answered.kinds.answered >= 3 ? ['**Ask** for replies. Some hits were mostly answered.'] : []),
    ...(accounts.every(({ hashtags }) => !hashtags) ? [`**Skip** hashtags. There are none in ${whole(posts.length)} posts.`] : []),
    ...(faded ? ['**Cut** a format when likes per view fall.'] : [])];
  const spans = accounts.map(({ days }) => days);
  slides.push({ tag: 'The recipe', title: ['The whole machine', `in ${plural(steps.length, 'line')}.`],
    lede: 'None of this needs their topics. It needs their habits.',
    blocks: [
      { type: 'ladder', steps: steps.map((text, index) => ({ label: String(index + 1), text })) },
      { type: 'notes', heading: 'What not to copy', items: [
        ...(Math.max(...accounts.map(({ perDay }) => perDay)) >= 30 ? [`**The volume.** ${Math.max(...accounts.map(({ perDay }) => perDay))} posts a day is one person’s week, not a plan.`] : []),
        `**The certainty.** ${accounts.length === 1 ? 'This is one account' : `These are ${accounts.length} accounts`} that worked, watched for ${Math.min(...spans) === Math.max(...spans) ? plural(spans[0], 'day') : `${Math.min(...spans)} to ${Math.max(...spans)} days`}. Accounts that did the same and stalled are not in the data.` ] } ],
    steal: 'Copy the machine, not the posts.' });

  return {
    series: 'Growth X-ray', subject: `${plural(accounts.length, 'account')}, ${plural(posts.length, 'post')}`, ...(handle ? { handle } : {}),
    source: `${plural(posts.length, 'post')} by ${list(accounts.map(({ username }) => `@${username}`))}, read from X on ${date}. Replies are not included.`
      + (facts.odd.count ? ` ${plural(facts.odd.count, 'post')} with ${facts.odd.views >= 1e6 ? `${millions(facts.odd.views, 2)}M` : whole(facts.odd.views)} views and ${plural(facts.odd.likes, 'like')} ${facts.odd.count === 1 ? 'is' : 'are'} left out.` : ''),
    slides,
  };
}
