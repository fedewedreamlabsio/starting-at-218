import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore, pendingCandidates, closeCandidate, pendingReplies } from '../src/store.js';
import { scan, maxScanReads } from '../src/worker.js';
import { openSpendStore, readLimit, spendSummary, rates } from '../src/spend.js';
import { reviewPage } from '../src/review-page.js';
import { fetchSearchPage, query, networkingQuery } from '../src/x.js';

test('two actual searches feed a single durable queue and consume one shared allowance', async t => {
  const temp = mkdtempSync(join(tmpdir(), 'scout-'));
  let db = openStore(join(temp,'test.sqlite'));
  t.after(() => { db.close(); rmSync(temp,{recursive:true,force:true}); });
  openSpendStore(db);
  const now=Date.parse('2026-01-15T12:00:00Z');
  const searches=[];
  const stub=async url=>{
    searches.push(url.searchParams.get('query'));
    const network = searches.length===2;
    const data=Array.from({length:25},(_,i)=>({id:String((network?100:10)+i),author_id:String(i+1),
      text:network ? 'Indie founders, let’s connect!' : 'Quick intro. I am a developer.',created_at:new Date(now-300000).toISOString()}));
    return Response.json({data,meta:{result_count:data.length}});
  };
  const page=(window,n)=>fetchSearchPage('offline',window,n,stub);
  const settings={dailyLimit:readLimit(db,250),verifiedOnly:true,clock:()=>now};
  const result = await scan(db,page,settings);
  assert.deepEqual(searches,[query+' is:verified',networkingQuery+' is:verified']);
  assert.equal(result.received,50);
  assert.equal(result.queued,25);
  assert.equal(maxScanReads*rates.post,250);
  assert.equal(spendSummary(db,250,now).left,0);
  assert.equal((await scan(db,page,{...settings,threadId:'987'})).status,'budget_exhausted');
  assert.equal(searches.length,2);
  assert.deepEqual(pendingReplies(db,'987'),[]);
  const rows = pendingCandidates(db);
  const html = reviewPage({rows,verifiedOnly:true,used:50,limit:50,scanMills:250,spend:spendSummary(db,250,now)});
  assert.match(html,/up to \$0\.25/);
  // Same-origin form submissions must retain the origin checked by the review server.
  assert.match(html,/<meta name="referrer" content="same-origin">/);
  assert.match(html,/data-view="focus"/);
  assert.match(html,/in_reply_to=/);
  assert.doesNotMatch(html,/action="\/spend\/add"/);
  assert.ok(closeCandidate(db,rows[0].post_id,'skipped'));
  assert.ok(closeCandidate(db,rows[1].post_id,'done'));
  db.close();
  db=openStore(join(temp,'test.sqlite'));
  assert.equal(pendingCandidates(db).length,23);
});
