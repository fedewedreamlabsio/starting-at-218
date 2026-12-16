import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { activityDeltas, bucket, interval, openActivityStore, sampleActivity } from '../src/activity.js';
import { activityPage } from '../src/activity-page.js';

test('rolling membership survives failed polls and restarts, retaining article history and escaped titles', async () => {
  const db = new DatabaseSync(':memory:');
  openActivityStore(db);
  const post = { id: '1', text: 'sample', created_at: '2026-12-07T08:00:00Z', public_metrics: { impression_count: 7 } };
  const article = { ...post, id: '2', article: { title: '<title>' } };
  await sampleActivity(db, async () => [post, article], 20 * interval);
  let requested = false;
  await sampleActivity(db, async () => { requested = true; return []; }, 20 * interval);
  assert.equal(requested, false);
  await sampleActivity(db, async () => { throw new Error('unavailable'); }, 21 * interval);
  assert.equal(db.prepare('SELECT count(*) AS n FROM activity_posts WHERE active').get().n, 2);
  await sampleActivity(db, async () => [post], 22 * interval, async () => []);
  assert.equal(db.prepare("SELECT active FROM activity_posts WHERE id='2'").get().active, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM activity_samples WHERE post='2'").get().n, 1);
  assert.match(activityPage(db, new URLSearchParams('kind=articles&view=archive'), null, 22*interval), /&lt;title&gt;/);
  assert.match(activityPage(db, new URLSearchParams(), '2', 22*interval), /History ends at the last snapshot/);
  db.close();
});

test('impression changes distinguish true zero, missing samples, counter corrections and partial hours', () => {
  const samples = [[1,10],[2,13],[3,13],[5,30],[6,29],[7,null],[8,60],[9,62]].map(([slot,impressions]) =>
    ({slot, sampled:slot*interval, impressions}));
  const deltas = activityDeltas(samples);
  assert.deepEqual([...deltas], [[2,3],[3,0],[9,2]]);
  assert.deepEqual(bucket(deltas, 6, 6), {sum:3,count:2,size:6,end:6});
  assert.equal(bucket(deltas, 8, 1).count, 0);
});

test('polling uses the first measurement as its ten-minute clock even across wall-clock boundaries', async () => {
  const db = new DatabaseSync(':memory:');
  openActivityStore(db);
  const first = 27 * 60_000;
  let calls = 0;
  const load = async () => { calls++; return []; };
  for (const ms of [first, first + 4*60_000, first + interval, first + interval + 1]) await sampleActivity(db, load, ms);
  assert.equal(calls, 2);
  assert.deepEqual(db.prepare('SELECT sampled FROM activity_runs ORDER BY slot').all().map(row => row.sampled), [first, first + interval]);
  db.close();
});

test('a displaced post remains measured through its 48-hour deadline; a lookup outage preserves timeline data', async () => {
  const db = new DatabaseSync(':memory:');
  openActivityStore(db);
  const post = {id:'7', text:'one', created_at:'2026-01-01T00:00:00Z', public_metrics:{impression_count:5}};
  const next = {...post,id:'8'};
  await sampleActivity(db,async()=>[post],0);
  await sampleActivity(db,async()=>[next],interval,async()=>{throw new Error('offline');});
  assert.equal(db.prepare("SELECT count(*) AS n FROM activity_samples WHERE post='8'").get().n,1);
  assert.match(db.prepare('SELECT error FROM activity_runs WHERE slot=1').get().error,/offline/);
  const lookup = async ids => {assert.deepEqual(ids,['7']);return [{...post,public_metrics:{impression_count:12}}];};
  await sampleActivity(db,async()=>[next],2*interval,lookup);
  assert.match(activityPage(db,new URLSearchParams('view=retained'),null,2*interval),/href="\/activity\/7/);
  await sampleActivity(db,async()=>[next],288*interval,lookup);
  let asked=false;
  await sampleActivity(db,async()=>[next],289*interval,async()=>{asked=true;return [];});
  assert.equal(asked,false);
  assert.match(activityPage(db,new URLSearchParams('view=archive'),null,289*interval),/href="\/activity\/7/);
  assert.equal(db.prepare("SELECT max(slot) AS s FROM activity_samples WHERE post='7'").get().s,288);
  db.close();
});

test('same-age comparisons exclude future posts, other formats and late samples', async () => {
  const {ageComparisons,comparison} = await import('../src/activity-insights.js');
  const db=new DatabaseSync(':memory:');openActivityStore(db);
  const save=db.prepare('INSERT INTO activity_posts VALUES (?,?,?,?,1,0)');
  const sample=db.prepare('INSERT INTO activity_samples VALUES (?,1,?,?,0,0,0,0,0)');
  const day=86400000;
  for (const [id,kind,created,delay] of [['1','Article',0,1],['2','Post',0,1],['3','Article',0,interval],['4','Article',day,1],['5','Article',2*day,1]]) {
    save.run(id,'test',kind,new Date(created).toISOString());
    sample.run(id,created+6*interval+delay,Number(id));
  }
  const subject=db.prepare("SELECT * FROM activity_posts WHERE id='4'").get();
  const [one,six]=ageComparisons(db,subject,day+10*interval);
  assert.equal(one.own.impressions,4);
  assert.deepEqual(one.previous.map(p=>p.impressions),[1]);
  assert.equal(six.due,false);
  assert.deepEqual(comparison([1,2,null,3,7,9],7),{n:5,ahead:3,range:[2,7]});
  db.close();
});

test('second waves require continuous coverage, an earlier burst and several positive intervals', async () => {
  const {hourlyBins,secondWave}=await import('../src/activity-insights.js');
  const data=new Map(Array.from({length:18},(_,i)=>[i+1, i<6 ? 4 : i<12 ? 0 : 3]));
  const flagged=()=>secondWave(hourlyBins(data,18),data);
  assert.equal(flagged(),true);
  data.delete(8);assert.equal(flagged(),false);data.set(8,0);
  for(let i=13;i<=18;i++) data.set(i,i===18?30:0);
  assert.equal(flagged(),false);
});

test('saves against likes: marks posts saved more than liked, ranks by saves per like, and waits for a bookmark count', async () => {
  const {savesAgainstLikes} = await import('../src/activity-insights.js');
  assert.equal(savesAgainstLikes({likes: 4, bookmarks: null}), null);
  assert.deepEqual(savesAgainstLikes({likes: null, bookmarks: 3}), {bookmarks: 3, likes: 0, perLike: 3, ahead: true});
  assert.equal(savesAgainstLikes({likes: 5, bookmarks: 5}).ahead, false);
  const db = new DatabaseSync(':memory:');
  openActivityStore(db);
  const post = (id, like_count, bookmark_count) => ({ id, text: 'post ' + id, created_at: '2026-12-07T08:00:00Z',
    public_metrics: { impression_count: 100, like_count, bookmark_count } });
  await sampleActivity(db, async () => [post('1', 120, 7), post('2', 328, 1177), post('3', 9, undefined)], 20 * interval);
  const page = activityPage(db, new URLSearchParams('sort=saved'), null, 20 * interval);
  assert.equal(page.match(/Saved more than liked<\/strong>/g).length, 1);
  assert.match(page, /<dt>Saves : likes<\/dt><dd>1,177 : 328<\/dd>/);
  assert.match(page, /<dt>Saves : likes<\/dt><dd>—<\/dd>/);
  assert.deepEqual([...page.matchAll(/href="\/activity\/(\d)\?/g)].map(match => match[1]), ['2', '1', '3']);
  assert.match(activityPage(db, new URLSearchParams(), '2', 20 * interval), /Saved more than liked<\/strong>1,177 saves against 328 likes/);
  assert.doesNotMatch(activityPage(db, new URLSearchParams(), '1', 20 * interval), /Saved more than liked/);
  db.close();
});


test('account totals count each item once and separate new reach from changing timeline membership', async () => {
  const {sampleAccountActivity} = await import('../src/account-activity.js');
  const db = new DatabaseSync(':memory:');
  openActivityStore(db);
  const day = 86_400_000;
  const post = (id, views, created, extra={}) => ({id,created_at:new Date(created).toISOString(),
    public_metrics:{impression_count:views}, ...extra});
  const run = (now, posts) => sampleAccountActivity(db, async()=>({}), now, async()=>posts);
  await run(day,[post('1',50,1),post('2',10,1,{in_reply_to_user_id:'8'})]);
  await run(2*day,[post('2',19,1,{in_reply_to_user_id:'8'}),post('3',6,day+2,{article:{title:'X'}}),post('4',100,1)]);
  const result=db.prepare('SELECT * FROM account_activity_runs ORDER BY sampled DESC').all();
  assert.equal(result.length,2);
  assert.equal(result[1].gained,null);
  assert.equal(result[0].gained,15);
  assert.equal(result[0].compared,2);
  const html=activityPage(db,new URLSearchParams('kind=articles&view=archive'),null,2*day);
  assert.match(html,/class="account-total">175</);
  assert.match(html,/3 of 4 saved items were refreshed/);
  db.close();
});

test('the account timeline accepts an unresolved optional X field on a valid page', async () => {
  const {fetchAccountPosts} = await import('../src/x.js');
  const fetchPage = async () => Response.json({
    data: [{id:'42'}], meta: {result_count:1},
    errors: [{type:'https://api.x.com/2/problems/field-hydration-failure'}],
  });
  const params = {accountId:'1', size:100, includeReplies:true, strict:true};
  await assert.rejects(fetchAccountPosts('test', params, fetchPage), /incomplete timeline/);
  const page = await fetchAccountPosts('test', {...params, allowFieldErrors:true}, fetchPage);
  assert.deepEqual(page.posts, [{id:'42'}]);
});
