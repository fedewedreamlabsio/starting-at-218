export const hour = 3_600_000;
export const day = 24 * hour;
export const dayOneMin = day;
export const dayOneMax = 30 * hour;
export const breakoutLift = 5;
export const breakoutImpressions = 2_000;
const minBaseline = 5;
const minPatternPosts = 10;

const patterns = [
  ['before-after', 'Before and after', 'I went from [starting point] to [result]', /\b(?:went|grew|dropped|scaled|increased) from .{1,100} to\b|\bbefore:.{1,140}\bafter:/i, 'The contrast makes progress visible. Give the starting point, the result, and the change that connects them.'],
  ['firsthand-test', 'Firsthand experiment', 'I tried [specific thing]. Here’s what happened.', /^(?:so[, ]+)?(?:i|we)\s+(?:(?:just|finally|recently)\s+)?(?:tested|tried|compared|benchmarked|ran|experimented with|spent|asked|gave)\b/i, 'The opening offers firsthand evidence. Name the test and let a concrete result pay off the opening.'],
  ['shipping', 'I built it', 'I built [specific thing] for [specific use]', /^(?:i|we)\s+(?:(?:just|finally|recently)\s+)?(?:built|shipped|launched|made|released|created|open[- ]sourced)\b/i, 'The reader gets to see a finished thing. Anchor the demo in a job they recognize.'],
  ['just-dropped', 'Just released', '[Company or person] just released [thing]', /^(?!(?:i|we)\b)[^.!?\n]{2,65}\b(?:just (?:dropped|released|shipped|launched|announced|published)|(?:released|launched|announced) today)\b/i, 'The opening promises timely news. Add the detail that makes the release matter to this audience.'],
  ['surprise', 'Surprised reaction', '[This thing] is wild', /^(?:holy (?:shit|crap|cow|hell)\b|(?:wait[.!,:]?\s+)?this is (?:actually |genuinely )?(?:wild|insane|crazy|huge)\b)|\bis (?:absolutely |actually )?(?:insane|wild)\b/i, 'The reaction sets an expectation of a surprising payoff. Show the unusual result early.'],
  ['direct-action', 'A direct instruction', '[Do this one thing] to get [a result]', /^(?:i['’]m begging you|stop (?:trying|using|doing|buying|writing|building)|don['’]t (?:use|do|buy|ship|build|start)|please (?:stop|start|try)|you need to)\b/i, 'The opening gives the reader a clear choice. Explain when the advice applies and show a useful example.'],
  ['contrarian', 'Challenge a belief', '[Common belief] is wrong because [reason]', /^(?:unpopular opinion|hot take|everyone (?:thinks|says)|you['’]re wrong about|i don['’]t think)\b|\bis (?:dead|cooked|overrated|a myth)\b/i, 'The claim creates tension with something the audience already believes. Back it up with a specific observation.'],
  ['diagnostic', 'A quick diagnostic', 'Here’s a test to tell if [condition]', /^(?:here['’]s (?:a|one|the) (?:quick |simple )?(?:test|check|way) (?:to|for)|(?:a )?(?:quick|simple) (?:test|check) (?:to|for))\b/i, 'Give the reader a small test they can run. Explain what each result tells them.'],
  ['contrast', 'A sharp contrast', 'Same [starting point]. Different [result].', /^(?:same|different)\b[^.!?]{2,50}[.!?]\s+(?:same|different|shared)\b|^(?:cheap|expensive)\b[^.!?]{2,90}\b(?:expensive|cheap)\b/i, 'The contrast exposes a distinction readers might miss. Show a concrete example on each side.'],
  ['turning-point', 'A personal turning point', 'I’m moving on from [something that mattered]', /^(?:i['’]m|we['’]re)\s+(?:stepping away from|shutting down|switching from|leaving|closing|pausing)\b/i, 'A change of direction raises a natural question about what happened. Give the reason and what you plan to do next.'],
  ['simple-playbook', 'A simple playbook', '[Outcome] comes down to [specific steps]', /\b(?:all (?:you|i|we) (?:have|need) to do is|the trick is to)\b/i, 'The opening promises to make a task easier. Name the practical steps and any conditions that matter.'],
  ['numbered', 'Numbered breakdown', '[Number] [things] for [specific outcome]', /^(?:here are\s+)?\d{1,2}\s+(?:ways|things|lessons|mistakes|tools|prompts|examples|rules|reasons|tips|steps|ideas|takeaways)\b/i, 'A count makes the payoff concrete. Keep each item distinct and worth the promise.'],
  ['how-to', 'How I did it', 'How [I did a specific thing]', /^(?:here['’]s )?how\s+(?:i|we|to)\b/i, 'The reader expects a method they can follow. Show the steps and the constraints that shaped them.'],
  ['numbers', 'A result in numbers', '[Specific result] in [time or under a constraint]', /^(?:i|we|my|our)\b.{0,100}\b(?:made|hit|earned|reached|grew|saved|cut|got|added)\s+(?:\$\s*)?\d|(?:^|\s)\$\s?\d[\d,.]*(?:[kmb]\b|\/m\b|\s+(?:mrr|arr)\b)/i, 'A concrete number sets the stakes. Add the timeframe and what you actually measured.'],
  ['question', 'Open question', '[Specific question readers can answer]?', /^[^\n?]{8,180}\?(?=\s|$)/, 'The question gives the reader an immediate way in. Ask something specific enough to invite firsthand answers.'],
].map(([id, name, template, match, breakdown]) => ({ id, name, template, match, breakdown }));

export function hookOpening(text) {
  const entities = { '&amp;': '&', '&lt;': '<', '&gt;': '>' };
  const clean = text.replace(/https?:\/\/t\.co\/\S+/g, '').replace(/&(?:amp|lt|gt);/g, (entity) => entities[entity]);
  return clean.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 2).join('\n').slice(0, 300);
}

export function hookPattern(text) {
  const opening = hookOpening(text).replace(/\s+/gu, ' ');
  return patterns.find(({ match }) => match.test(opening)) ?? null;
}

export function hookPatternById(id) {
  return patterns.find((pattern) => pattern.id === id);
}

function median(values) {
  const ordered = values.toSorted((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

function lowerBreakoutRate(wins, total) {
  const rate = wins / total;
  const z = 1.96;
  const variance = z ** 2 / total;
  return (rate + variance / 2 - z * Math.sqrt((rate * (1 - rate) + variance / 4) / total)) / (1 + variance);
}

export function analyzeHooks(posts, now) {
  const byAuthorFormat = new Map();
  const current = [];
  for (const post of posts.toSorted((a, b) => a.publishedAt - b.publishedAt)) {
    const formatKey = `${post.authorId}:${post.format}`;
    const history = byAuthorFormat.get(formatKey) ?? [];
    const comparable = post.dayOne ? history.filter((previous) => previous.publishedAt < post.publishedAt
      && previous.publishedAt >= post.publishedAt - 60 * day && previous.dayOne.observedAt <= post.dayOne.observedAt).slice(-20) : [];
    const baseline = comparable.length >= minBaseline ? median(comparable.map((previous) => previous.dayOne.impressions)) : 0;
    const lift = baseline > 0 ? post.dayOne.impressions / baseline : null;
    if (post.dayOne) {
      history.push(post);
      byAuthorFormat.set(formatKey, history);
    }
    if (post.publishedAt < now - 7 * day || !post.latest) continue;
    current.push({ ...post, lift, baseline: baseline || null, baselineCount: comparable.length,
      breakout: lift >= breakoutLift && post.dayOne.impressions >= breakoutImpressions });
  }

  const groups = new Map();
  for (const post of current) {
    const pattern = hookPattern(post.text);
    if (!pattern) continue;
    if (!groups.has(pattern.id)) groups.set(pattern.id, { pattern, matches: [] });
    groups.get(pattern.id).matches.push(post);
  }
  const summaries = [...groups.values()].map(({ pattern, matches }) => {
    const scored = matches.filter(({ lift }) => lift !== null);
    const breakouts = scored.filter((post) => post.breakout);
    const authors = new Set(matches.map(({ authorId }) => authorId)).size;
    const scoredAuthors = new Set(scored.map(({ authorId }) => authorId)).size;
    const breakoutAuthors = new Set(breakouts.map(({ authorId }) => authorId)).size;
    const ranked = scored.length >= minPatternPosts && scoredAuthors >= 3 && breakoutAuthors >= 2;
    const formats = Object.entries(Object.groupBy(matches, ({ format }) => format))
      .map(([format, rows]) => ({ format, count: rows.length })).sort((a, b) => b.count - a.count);
    const best = matches.toSorted((a, b) => Number(b.breakout) - Number(a.breakout)
      || (b.lift ?? 0) - (a.lift ?? 0) || b.latest.impressions - a.latest.impressions);
    const examples = new Map();
    for (const post of best) {
      if (!examples.has(post.authorId)) examples.set(post.authorId, post);
      if (examples.size === 3) break;
    }
    return { pattern, count: matches.length, authors, scored: scored.length, breakouts: breakouts.length, breakoutAuthors,
      medianLift: scored.length ? median(scored.map(({ lift }) => lift)) : null,
      ranked, score: ranked ? lowerBreakoutRate(breakouts.length, scored.length) : 0, formats, examples: [...examples.values()] };
  });
  return {
    posts: current.length,
    authors: new Set(current.map(({ authorId }) => authorId)).size,
    measured: current.filter(({ dayOne }) => dayOne).length,
    scored: current.filter(({ lift }) => lift !== null).length,
    ranked: summaries.filter(({ ranked }) => ranked).sort((a, b) => b.score - a.score || b.medianLift - a.medianLift),
    early: summaries.filter(({ ranked }) => !ranked).sort((a, b) => b.authors - a.authors || b.count - a.count),
    top: current.toSorted((a, b) => b.latest.impressions - a.latest.impressions).slice(0, 10),
  };
}
