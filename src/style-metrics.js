// Measures how a piece of writing is built: sentence rhythm, who it talks about, where it asks questions.
// Input is plain text with one paragraph per line. Output is numbers only, never the text itself.

const abbreviations = /\b(?:i\.e|e\.g|etc|vs|mr|mrs|dr|st)\.(?=\s)/gi;
const attribution = /^[–—-]\s*\S/;
const defaultHeading = /^(?:[IVXLC]+\s+[–—-]\s|Part\s+\d+\))/;
const pronouns = {
  you: /\b(?:you|your|yours|yourself|you['’](?:re|ve|ll|d))\b/gi,
  i: /\b(?:I|me|my|mine|myself|I['’](?:m|ve|ll|d))\b/g,
  we: /\b(?:we|us|our|ours|ourselves|we['’](?:re|ve|ll|d)|let['’]s)\b/gi,
  they: /\b(?:they|them|their|theirs|themselves|people|someone|somebody|everyone)\b/gi,
};

export const countWords = (text) => (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.:-]*/gu) ?? []).length;
const matches = (text, pattern) => (text.match(pattern) ?? []).length;

export function splitSentences(paragraph) {
  const shielded = paragraph.replace(abbreviations, (match) => match.replace(/\./g, '\u0001'));
  return shielded.split(/(?<=[.?!]["”’)]*)\s+(?=["“‘(]*[\p{Lu}\p{N}])/u)
    .map((sentence) => sentence.replaceAll('\u0001', '.').trim()).filter((sentence) => countWords(sentence));
}

function median(values) {
  if (!values.length) return 0;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const share = (count, total) => total ? Math.round(count / total * 1000) / 10 : 0;

// `count` maps a label to a global RegExp to tally, in total and per section.
export function styleMetrics(text, { heading = defaultHeading, count = {}, short = 6, long = 30 } = {}) {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const sections = [{ heading: false, paragraphs: [] }];
  for (const [index, line] of lines.entries()) {
    if (!line || attribution.test(line)) continue;
    // A paragraph followed by "– Name" is a borrowed quote, not the author's own sentence.
    if (attribution.test(lines.slice(index + 1).find(Boolean) ?? '')) continue;
    if (heading.test(line)) sections.push({ heading: true, paragraphs: [] });
    else sections.at(-1).paragraphs.push(line);
  }
  const kept = sections.filter(({ paragraphs }) => paragraphs.length);
  const sentenceLengths = [];
  const starters = new Map();
  let paragraphs = 0;
  let singles = 0;
  const perSection = kept.map(({ paragraphs: body }, sectionIndex) => {
    const joined = body.join('\n');
    const words = countWords(joined);
    let sentences = 0;
    for (const paragraph of body) {
      const parts = splitSentences(paragraph);
      paragraphs += 1;
      if (parts.length === 1) singles += 1;
      sentences += parts.length;
      for (const sentence of parts) {
        sentenceLengths.push({ words: countWords(sentence), section: sectionIndex, question: /\?["”’)]*$/.test(sentence) });
        const starter = sentence.replace(/^["“‘(]+/, '').split(/\s+/)[0].replace(/[,.:;!?]+$/, '').toLowerCase();
        starters.set(starter, (starters.get(starter) ?? 0) + 1);
      }
    }
    const per100 = (pattern) => words ? Math.round(matches(joined, pattern) / words * 1000) / 10 : 0;
    return { words, sentences, paragraphs: body.length, questions: matches(joined, /\?/g), parentheticals: matches(joined, /\([^)]*\)/g),
      per100: Object.fromEntries(Object.entries(pronouns).map(([name, pattern]) => [name, per100(pattern)])),
      counts: Object.fromEntries(Object.entries(count).map(([name, pattern]) => [name, matches(joined, pattern)])) };
  });
  const all = kept.flatMap(({ paragraphs: body }) => body).join('\n');
  const lengths = sentenceLengths.map(({ words }) => words);
  const words = countWords(all);
  return {
    words, paragraphs, sentences: lengths.length,
    sentenceWords: { median: median(lengths), mean: Math.round(words / (lengths.length || 1) * 10) / 10, longest: Math.max(0, ...lengths),
      shortShare: share(lengths.filter((value) => value <= short).length, lengths.length),
      longShare: share(lengths.filter((value) => value >= long).length, lengths.length),
      wordsInLongShare: share(lengths.filter((value) => value >= long).reduce((sum, value) => sum + value, 0), words) },
    singleSentenceParagraphShare: share(singles, paragraphs),
    questions: matches(all, /\?/g), parentheticals: matches(all, /\([^)]*\)/g),
    per100: Object.fromEntries(Object.entries(pronouns).map(([name, pattern]) => [name, Math.round(matches(all, pattern) / (words || 1) * 1000) / 10])),
    counts: Object.fromEntries(Object.entries(count).map(([name, pattern]) => [name, matches(all, pattern)])),
    starters: [...starters].sort((a, b) => b[1] - a[1]).slice(0, 12),
    sections: perSection, sentenceLengths,
  };
}
