import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { dbPath } from './config.js';
import { growthDeck, growthFacts } from './growth.js';
import { savePng } from './png.js';
import { openReverseStore, recentReverseAudits, reverseAudit, reversePosts } from './reverse-scout.js';
import { openStore } from './store.js';
import { styleMetrics } from './style-metrics.js';
import { renderSlides, slideSize } from './xray.js';

const usage = 'Use npm run xray -- measure article.txt, npm run xray -- render carousels/deck.json, or npm run xray -- growth [username ...] [--handle @you] [--name file-name].';

// Builds a first-draft Growth X-ray deck from accounts already audited on the Account audit page. Reads nothing from X.
function growth(args) {
  const flag = (name) => { const at = args.indexOf(name); return at < 0 ? undefined : args.splice(at, 2)[1]; };
  const handle = flag('--handle') ?? process.env.X_HANDLE;
  const name = flag('--name');
  const wanted = args.map((username) => username.replace(/^@/, '').toLowerCase());
  const db = openStore(dbPath);
  openReverseStore(db);
  const audits = recentReverseAudits(db).filter((audit) => !audit.include_replies).map(({ id }) => reverseAudit(db, id)).sort((a, b) => a.id - b.id);
  if (!audits.length) throw new Error('No account has been audited yet. Open the Account audit page (npm run review) and audit one first.');
  const known = audits.map(({ username }) => `@${username}`).join(', ');
  const missing = wanted.filter((username) => !audits.some((audit) => audit.username.toLowerCase() === username));
  if (missing.length) throw new Error(`No audit found for ${missing.map((username) => `@${username}`).join(', ')}. Audited so far: ${known}.`);
  const chosen = wanted.length ? wanted.map((username) => audits.find((audit) => audit.username.toLowerCase() === username)) : audits;
  const facts = growthFacts(chosen.map((audit) => {
    const profile = JSON.parse(audit.profile);
    return { username: audit.username, name: profile.name, followers: profile.public_metrics?.followers_count, posts: reversePosts(db, audit.id) };
  }));
  const deck = growthDeck(facts, { handle });
  const slug = name ?? (chosen.length <= 3 ? chosen.map(({ username }) => username.toLowerCase()).join('-') : `${chosen.length}-accounts`);
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) throw new Error('--name may use letters, numbers, hyphens and underscores.');
  const path = join('carousels', `growth-xray-${slug}.json`);
  if (existsSync(path)) throw new Error(`${path} already exists and may hold your edits. Delete it, or pick another name with --name.`);
  mkdirSync('carousels', { recursive: true });
  writeFileSync(path, `${JSON.stringify(deck, null, 1).replace(/\[\n\s+(-?[\d.]+),\n\s+(\d+),\n\s+(\d+)\n\s+\]/g, '[$1,$2,$3]')}\n`);
  console.log(`Wrote ${path}: ${deck.slides.length} slides from ${facts.posts.length} stored posts${handle ? '' : ' (no handle: pass --handle @you or set X_HANDLE)'}. `
    + `It is a first draft. Edit the words, then run: npm run xray -- render ${path}`);
}

async function main() {
  const [command, file, ...rest] = process.argv.slice(2);
  if (command === 'growth') return growth([file, ...rest].filter((value) => value !== undefined));
  if (!['measure', 'render'].includes(command) || !file) throw new Error(usage);
  if (command === 'measure') {
    const { sentenceLengths, ...metrics } = styleMetrics(readFileSync(file, 'utf8'));
    console.log(JSON.stringify({ ...metrics, lengths: sentenceLengths.map(({ words, section, question }) => [words, section, question ? 1 : 0]) }));
    return;
  }
  const slides = renderSlides(JSON.parse(readFileSync(file, 'utf8')));
  const out = join('carousels', 'out', basename(file, '.json'));
  mkdirSync(out, { recursive: true });
  let pngs = 0;
  for (const [index, html] of slides.entries()) {
    const name = String(index + 1).padStart(2, '0');
    const htmlPath = join(out, `${name}.html`);
    writeFileSync(htmlPath, html);
    if (await savePng(htmlPath, join(out, `${name}.png`), slideSize.width, slideSize.height)) pngs += 1;
  }
  console.log(pngs === slides.length ? `${slides.length} images in ${out}. An image with a red banner has too much text on it.`
    : `${slides.length} pages in ${out}. Set CHROME_PATH to a Chrome or Chromium binary to also get PNGs for X.`);
}

await main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
