import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { saveChartCopy } from '../src/chart-review.js';
import { chartResults, resolveMatches } from '../src/chart-results.js';
import { newMap, renderMap, validateMap } from '../src/chart-map.js';

const hour = 3600000;
const start = Date.UTC(2026, 11, 12);
function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE activity_posts(id TEXT PRIMARY KEY, title TEXT, kind TEXT, created TEXT);
    CREATE TABLE activity_samples(post TEXT, sampled INTEGER, impressions INTEGER, replies INTEGER, bookmarks INTEGER, reposts INTEGER, quotes INTEGER);`);
  function post(i, title, kind = 'Post') {
    db.prepare('INSERT INTO activity_posts VALUES (?,?,?,?)').run(String(i),title,kind,new Date(start+i*hour).toISOString());
  }
  function snap(i,h,views,replies=0,bookmarks=0,offset=0) {
    db.prepare('INSERT INTO activity_samples VALUES (?,?,?,?,?,?,?)').run(String(i),start+(i+h)*hour+offset,views,replies,bookmarks,0,0);
  }
  for (let i=0; i<36; i++) {
    post(i,'Peer '+i);
    snap(i,3,i+1);
    snap(i,24,100);
  }
  post(36,'Article','Article'); snap(36,24,9999);
  post(37,'How cooked is   your launch? https://t.co/Ab123');
  snap(37,3,33);
  for (let i=38; i<80; i++) {post(i,'Later');snap(i,24,9999);}
  return {db,snap,post,read:() => chartResults(db,start+120*hour)};
}

test('match saved captions, use only older posts at the same age and keep missing samples missing', t => {
  const {db,snap,read,post} = fixture(t);
  const spec = {caption:'how cooked is your launch?'};
  snap(37,24,9000,60,8,-1);
  snap(37,24,9000,60,8,600000);
  const r = read().match(spec);
  assert.equal(r.id,'37');
  assert.equal(r.status,'Missed 24h');
  assert.equal(r.checkpoints[0].baseline.target,33);
  assert.equal(r.checkpoints[1].baseline.target,200);
  assert.equal(r.checkpoints[1].baseline.count,30);
  assert.equal(r.checkpoints[1].own,null);
  assert.equal(chartResults(db,start+41*hour).match(spec).status,'Read replies');
  post(81,'HOW COOKED IS YOUR LAUNCH?');
  assert.match(read().match(spec).status,/Multiple/);
  assert.equal(read().match({...spec,postId:'37'}).id,'37');
  assert.equal(read().match({...spec,sample:true}).status,'Sample');
  assert.equal(read().match({postId:'999'}).status,'ID not tracked');
});

test('a sequel needs both reach and a reader action', t => {
  const {db,snap,read} = fixture(t);
  snap(37,24,250);
  const status = () => read().match({postId:'37'}).status;
  assert.equal(status(),'Reach only');
  db.exec("UPDATE activity_samples SET replies=3 WHERE post='37'");
  assert.equal(status(),'Expand');
  db.exec("UPDATE activity_samples SET replies=0, bookmarks=1 WHERE post='37'");
  assert.equal(status(),'Expand');
  db.exec("UPDATE activity_samples SET impressions=199 WHERE post='37'");
  assert.equal(status(),'Test next topic');
  db.exec("DELETE FROM activity_samples WHERE CAST(post AS INTEGER)<30");
  assert.equal(status(),'Too few peers');
});

test('one activity post cannot count as two successful editions', () => {
  const card = postId => ({spec: {postId},result: {id:'123',status:'Expand'}});
  const drafts = [card(),card()];
  resolveMatches(drafts);
  assert.ok(drafts.every(c => !c.result.id));
  const pinned = [card('123'),card()];
  resolveMatches(pinned);
  assert.equal(pinned[0].result.id,'123');
  assert.equal(pinned[1].result.id,undefined);
});

test('local copies can only create a new, valid map in the chart directory', t => {
  const dir = mkdtempSync(join(tmpdir(),'chart-save-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const dest = pathToFileURL(dir+'/');
  const spec = newMap('your launch?');
  const save = name => saveChartCopy({name,spec},dest);
  assert.throws(() => save('../escape'),/filename/);
  assert.throws(() => save('a.js'),/filename/);
  const saved = save('new-edition');
  assert.deepEqual(saved,JSON.parse(readFileSync(join(dir,'new-edition.json'),'utf8')));
  assert.throws(() => save('new-edition'),/taken/);
  spec.items = [];
  assert.throws(() => save('invalid'),/8 to 40/);
});

test('the starter renders and chart pictures are embedded and local', () => {
  const spec = JSON.parse(readFileSync(new URL('../charts/starter.json', import.meta.url)));
  assert.match(renderMap(spec), /<\/svg>$/);
  const image = 'data:image/png;base64,' + readFileSync(new URL('../extension/icons/16.png', import.meta.url)).toString('base64');
  spec.items[0].picture = image;
  assert.ok(renderMap(spec).includes(image));
  for (const bad of ['https://example.com/image.jpg','data:image/svg+xml;base64,QQ==']) {
    spec.items[0].picture = bad;
    assert.throws(() => validateMap(spec), /embedded/);
  }
});
