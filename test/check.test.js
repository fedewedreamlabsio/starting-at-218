import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { openHookStore } from '../src/hook-scout.js';
import { compareQuestions } from '../src/observations.js';
import { hour } from '../src/hook-patterns.js';

test('question check uses the earliest day-one reading once per post and drops one winner', t=>{
  const db=openStore(':memory:');t.after(()=>db.close());
  openHookStore(db);
  for (const [i,value] of [2,3,7,9,10,12,4,6].entries()) {
    db.prepare('INSERT INTO hook_posts VALUES(?,?,?,?,?,NULL)').run(String(i),'4',0,i<5?'Who is building this today?':'An update on my day','Text');
    for (const age of [2,25,26]) db.prepare('INSERT INTO hook_observations VALUES(?,?,?,?,?,?)').run(String(i),age*hour,age===25?value:200,0,0,0);
  }
  const [g]=compareQuestions(db,new Map([['4','example']]));
  assert.deepEqual([g.before,g.after,g.reference],[7,5,6]);
});
