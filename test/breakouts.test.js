import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../extension/model.js';
import { breakoutPage } from '../src/tools-page.js';

const model = globalThis.BreakoutsModel;

test('Breakouts links to Chrome and includes the Lists and Early package', () => {
  const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)));
  assert.equal(manifest.version, '0.5.7');
  assert.match(breakoutPage(), /chromewebstore\.google\.com\/detail\/breakouts-for-x\/ngogebkjlpplflajpbmcfknkpanjpjja/);
  assert.equal(model.defaults.enabled, false);
  const now = 120 * 60_000;
  const post = { flag: 'creator', createdAt: 1, replies: 25 };
  assert.equal(model.isEarly(post, now), true);
  assert.equal(model.isEarly({ ...post, createdAt: 0 }, now), false);
  assert.equal(model.isEarly({ ...post, replies: 26 }, now), false);
  assert.equal(model.isEarly({ ...post, flag: null }, now), false);
});

test('Breakouts compares with five other eligible posts and excludes the observed post', () => {
  const now = Date.now();
  const samples = [500, 800, 900, 1100, 1300, 4500].map((views, i) => ({
    id: String(i), createdAt: now - 7 * model.day, views
  }));
  const post = samples.at(-1);
  assert.equal(model.evaluate(post, samples.slice(1), model.defaults, now).score, null);
  const scored = model.evaluate(post, samples, model.defaults, now);
  assert.equal(scored.median, 900);
  assert.equal(scored.score, 5);
  assert.equal(scored.show, true);
});
