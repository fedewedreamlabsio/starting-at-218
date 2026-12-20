import assert from 'node:assert/strict';
import test from 'node:test';
import { countWords, splitSentences, styleMetrics } from '../src/style-metrics.js';
import { renderSlides } from '../src/xray.js';

const article = [
  'Most people plan. You said you would start, i.e. on Monday, and you did not (nobody does).',
  'Why?',
  'I – The first claim',
  'A borrowed line that is not the author’s.',
  '',
  '– Someone Famous',
  'I tried it for 30 days. It worked! Did it work for you? We will see.',
  'Stop.',
].join('\n');

test('splits sentences without breaking on abbreviations', () => {
  assert.deepEqual(splitSentences('You said you would start, i.e. on Monday, and you did not. Why? “Because.” (Maybe.) It costs $3.50 today.'),
    ['You said you would start, i.e. on Monday, and you did not.', 'Why?', '“Because.”', '(Maybe.)', 'It costs $3.50 today.']);
  assert.equal(countWords('It’s a 1-2x thing at 11:00am.'), 6);
});

test('measures rhythm, pronouns and questions, leaving out headings and borrowed quotes', () => {
  const metrics = styleMetrics(article, { count: { mostPeople: /\bmost people\b/gi } });
  assert.equal(metrics.sections.length, 2);
  assert.equal(metrics.sentences, 8);
  assert.deepEqual(metrics.sentenceLengths.map(({ words }) => words), [3, 14, 1, 6, 2, 5, 3, 1]);
  assert.deepEqual(metrics.sentenceLengths.map(({ section }) => section), [0, 0, 0, 1, 1, 1, 1, 1]);
  assert.deepEqual(metrics.sentenceLengths.filter(({ question }) => question).map(({ words }) => words), [1, 5]);
  assert.equal(metrics.words, 35);
  assert.equal(metrics.questions, 2);
  assert.equal(metrics.parentheticals, 1);
  assert.equal(metrics.counts.mostPeople, 1);
  assert.equal(metrics.sections[0].counts.mostPeople, 1);
  assert.equal(metrics.sentenceWords.median, 3);
  assert.equal(metrics.sentenceWords.shortShare, 87.5);
  assert.equal(metrics.singleSentenceParagraphShare, 50);
  assert.ok(metrics.sections[0].per100.you > metrics.sections[1].per100.you);
  assert.equal(metrics.sections[1].per100.i, 5.9);
  assert.ok(!JSON.stringify(metrics).includes('borrowed'));
});

test('draws one numbered page per slide and says what is wrong with a deck', () => {
  const deck = { series: 'Style X-ray', subject: 'A <Writer>', source: 'Measured by hand & twice.', handle: '@me', lengths: [[4, 0, 0], [20, 0, 1], [2, 1, 0]],
    slides: [
      { tag: 'Rhythm', title: ['Short line', 'A much longer second line of the headline'], lede: 'A **strong** word.', steal: 'Copy the order.',
        blocks: [{ type: 'barcode', highlight: 'questions', marks: [{ at: 2, label: 'II' }], callouts: [{ at: 1, text: '20 words' }, { at: 0, text: 'to the left', side: 'left' }] },
          { type: 'stats', items: [{ value: 1325204, label: 'bookmarks' }] }, { type: 'skeleton', lines: ['Say [the claim]. Then <wait>.'] }] },
      { title: ['Second'], steal: 'Do it.', blocks: [{ type: 'notes', items: ['One & two.'] }, { type: 'ladder', steps: [{ label: '1', text: 'Step', aside: 'Sure.' }] }] },
    ] };
  const [first, second] = renderSlides(deck);
  assert.match(first, /^<!doctype html>/);
  for (const text of ['<b>01/02</b>Style X-ray: Rhythm', 'A &lt;Writer&gt;', '<b>strong</b>', '1,325,204', '<span class="slot">the claim</span>', '&lt;wait&gt;',
    'Measured by hand &amp; twice.', '@me', 'Steal this', '>II</text>', '>20 words</text>']) assert.ok(first.includes(text), `missing ${text}`);
  assert.match(first, /text-anchor="end"[^>]*>to the left</);
  assert.equal(first.match(/<rect /g).length, 3);
  assert.equal(first.match(/fill="#FFDD00"\/>/g).length, 1);
  assert.ok(Number(/<h1 style="font-size:(\d+)px"/.exec(first)[1]) < Number(/<h1 style="font-size:(\d+)px"/.exec(second)[1]));
  assert.ok(second.includes('<b>02/02</b>Style X-ray</span>') && second.includes('One &amp; two.'));
  assert.throws(() => renderSlides({ ...deck, slides: [{ ...deck.slides[1], steal: '' }] }), /Slide 1 needs a "steal" line/);
  assert.throws(() => renderSlides({ ...deck, slides: [{ ...deck.slides[1], blocks: [{ type: 'pie' }] }] }), /Slide 1 has a block of type "pie"\. Use one of: stats, barcode/);
  assert.throws(() => renderSlides({ ...deck, lengths: [], slides: [deck.slides[0]] }), /needs sentence lengths/);
  assert.throws(() => renderSlides({ ...deck, source: '' }), /Add "source" to the deck/);

  const own = renderSlides({ ...deck, lengths: undefined, slides: [{ title: ['Own series'], steal: 'Do it.',
    blocks: [{ type: 'barcode', values: [[100, 0, 0], [1, 0, 1]], highlight: 'flag', scale: 'sqrt', height: 100 }] }] })[0];
  assert.match(own, /height="100\.0" fill="#fff"/);
  assert.match(own, /height="10\.0" fill="#FFDD00"/);
  const cited = (block) => renderSlides({ ...deck, slides: [{ title: ['Cited'], steal: 'Do it.', blocks: [{ type: 'excerpt', ...block }] }] })[0];
  const filled = cited({ lines: ['First ==short== line.', 'Second <line>.'], where: 'section V', why: 'It is **short**.' });
  for (const text of ['<p>“First <mark>short</mark> line.</p>', '<p>Second &lt;line&gt;.”</p>', '<cite>A &lt;Writer&gt;, section V</cite>', 'It is <b>short</b>.']) assert.ok(filled.includes(text), `missing ${text}`);
  const empty = cited({ find: 'Section V, the one-word answer.', room: 3 });
  for (const text of ['Paste A &lt;Writer&gt;’s words here', 'Section V, the one-word answer.', 'min-height:237px', '<cite>A &lt;Writer&gt;</cite>']) assert.ok(empty.includes(text), `missing ${text}`);
});
