import { hookPattern, dayOneMin, dayOneMax } from './hook-patterns.js';
import { escape } from './review-page.js';

function median(sorted) {
  return (sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2;
}

// Historical check alongside the rolling leaderboard. Only the first day-one reading per post counts.
export function compareQuestions(db,cohort) {
  const groups = new Map(), seen = new Set();
  const measured = db.prepare(`SELECT p.id,p.text,p.author_id,o.impressions FROM hook_posts p
    JOIN hook_observations o ON p.id=o.post_id
    WHERE p.author_id IN (SELECT value FROM json_each(?))
    AND o.observed_at-p.published_at BETWEEN ? AND ?
    ORDER BY o.observed_at,p.id`);
  for(const p of measured.iterate(JSON.stringify([...cohort.keys()]),dayOneMin,dayOneMax)){
    if(seen.has(p.id))continue;
    seen.add(p.id);
    const group = groups.get(p.author_id) ?? {name:cohort.get(p.author_id),questions:[],others:[]};
    group[hookPattern(p.text)?.id==='question'?'questions':'others'].push(p.impressions);
    groups.set(p.author_id,group);
  }
  return [...groups.values()].filter(g=>g.questions.length>=2 && g.others.length>=1).map(g=>{
    g.questions.sort((a,b)=>a-b); g.others.sort((a,b)=>a-b);
    return {...g,before:median(g.questions),after:median(g.questions.slice(0,-1)),reference:median(g.others)};
  }).sort((a,b)=>b.questions.length+b.others.length-a.questions.length-a.others.length);
}

export function questionCheck(groups){
  if(!groups.length)return '';
  const count=n=>n.toLocaleString('en-US');
  return `<section class="hook-section"><h2>Remove the biggest question</h2>
  <p>All saved 24–30 hour readings, grouped by author. These are medians. Topic and format may also explain a difference.</p>
  ${groups.map(g=>`<details class="setup"><summary><b>@${escape(g.name)}</b> · ${g.questions.length} questions vs ${g.others.length} other posts</summary>
    <p>Questions &nbsp; ${g.questions.map(count).join(' · ')}</p>
    <p>Other posts &nbsp; ${g.others.map(count).join(' · ')}</p>
    <p>Question median <strong>${count(g.before)} → ${count(g.after)}</strong> after dropping one post with ${count(g.questions.at(-1))} views. Other posts <strong>${count(g.reference)}</strong>.</p></details>`).join('')}</section>`;
}
