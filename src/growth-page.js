import { escape, reviewShell } from './review-page.js';
import { growthFacts } from './growth.js';
import { recentReverseAudits, reverseAudit, reversePosts } from './reverse-scout.js';
import {icon} from './icons.js';

const number=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:1}):'—';
const short=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1});
const stamp=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'2-digit',timeZone:'UTC'});
const percent=(n,d)=>d?number(n/d*100)+'%':'—';

// In publication order, compare the same measured set twice, removing only the largest post.
function plot(posts,total,winner){
  const step=Math.pow(10,Math.floor(Math.log10(Math.max(total,1)/4)));
  const max=Math.max(4,Math.ceil(total/4/step)*4*step);
  const x=i=>+(1000*i/(posts.length-1)).toFixed(2);
  const y=v=>+(210-210*v/max).toFixed(2);
  let all=0,rest=0;
  const full=[],without=[],values=[];
  posts.forEach((post,i)=>{
    all+=post.impressions;
    if(post!==winner)rest+=post.impressions;
    full.push(x(i)+','+y(all));without.push(x(i)+','+y(rest));
    values.push('Post '+(i+1)+' · '+number(all)+' total · '+number(rest)+' without top post');
  });
  const marks=[0,1,2,3,4];
  return `<article class="board trend" data-history="${escape(JSON.stringify(values))}">
    <div class="trend-title"><h2>Cumulative views</h2><div class="lines"><span>All measured posts</span><span>Without top post</span></div></div>
    <div class="trend-body">
      <div class="y">${marks.map(i=>`<span>${short.format(max*(4-i)/4)}</span>`).join('')}</div>
      <svg viewBox="0 0 1000 210" preserveAspectRatio="none" tabindex="0" role="group" aria-label="Views accumulated in publication order. Use the arrow keys to inspect each post.">
        <defs><linearGradient id="wash" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".12"/><stop offset="1" stop-color="currentColor" stop-opacity=".005"/></linearGradient></defs>
        ${marks.map(i=>`<path d="M0 ${i*52.5}h1000" class="grid-line"/>`).join('')}
        <polygon points="0,210 ${full.join(' ')} 1000,210" fill="url(#wash)"/>
        <polyline stroke="currentColor" stroke-width="1.8" points="${full.join(' ')}" fill="none" stroke-linejoin="round"/>
        <polyline class="omitted" points="${without.join(' ')}" fill="none" stroke-dasharray="5 5" stroke-width="1.6"/>
        <line y1="0" y2="210" class="guide" />
      </svg>
    </div>
    <div class="history-labels"><span>Post 1</span><span>Publication order</span><span>Post ${posts.length}</span></div>
    <output aria-live="polite"></output>
    <div class="trend-foot"><span>Top post &nbsp; <b>${number(winner.impressions)} views</b> · ${percent(winner.impressions,total)} of total</span>
      ${/^\d{1,20}$/.test(winner.id)?`<a href="https://x.com/i/status/${winner.id}" target="_blank" rel="noreferrer">Open post ${icon('link',14)}</a>`:''}</div>
  </article>`;
}
function report(db,id,quotes) {
  const audit=reverseAudit(db,id);
  const profile=JSON.parse(audit.profile);
  const {accounts:[account],odd}=growthFacts([{username:audit.username,name:profile.name,
    followers:profile.public_metrics?.followers_count,posts:reversePosts(db,id).filter(p=>p.kind==='Original'||(quotes&&p.kind==='Quote'))}]);
  const {posts,median,total,best,hits,topTenth}=account;
  const winner=posts.find(p=>p.impressions===best);
  const ranked=posts.filter(p=>p!==winner).map(p=>p.impressions).sort((a,b)=>a-b);
  const after=(ranked[Math.floor((ranked.length-1)/2)]+ranked[Math.floor(ranked.length/2)])/2;
  const before=total/posts.length, rest=(total-best)/(posts.length-1);
  const compare=(label,a,b)=>`<div><dt>${label}</dt><dd><span>${number(a)}</span> <span class="arrow">→</span> ${number(b)}</dd><small>Without top post</small></div>`;
  return `<div class="profile-summary"><h2>@${escape(audit.username)} · ${posts.length} measured posts</h2><a href="/reverse/${id}">View audit ${icon('arrow',15)}</a></div>
    <dl class="board metrics">
      <div><dt>Total views</dt><dd>${number(total)}</dd><small>${quotes?'Originals and quotes':'Original posts'}</small></div>
      ${compare('Average views',before,rest)}${compare('Median views',median,after)}
    </dl>
    ${plot(posts,total,winner)}
    <div class="stat-notes">
     <span><b>${number(100*topTenth)}%</b> of views from the top 10%</span>
     <span>${median>0?`<b>${number(hits.length)}</b> posts at 10× the median or more`:'Median is zero'}</span>
     <span><b>${number(odd.count)}</b> high-view, low-like posts excluded</span>
    </div>
    <details class="hook-method"><summary>How to read this report</summary><p>Each point adds one published post’s views from this saved audit. The dashed line skips the single post with the most views. The chart shows publication order. It does not show how views accrued over time.</p><p>Replies and posts without measured views are excluded. The same rules as the Growth X-ray deck exclude posts with at least 100,000 views and fewer than one like per 5,000 views. The audit uses local data and costs no X credits.</p></details>`;
}
export function growthPage(db, params, spend){
  const audits=recentReverseAudits(db);
  const current=audits.find(a=>String(a.id)===params.get('id'))??audits[0];
  const quotes=params.get('quotes')==='1';
  let body=`<section class="empty">${icon('growth',26)}<h2>No saved audits</h2><p>Collect at least ten measured posts to compare an account’s results.</p></section>`;
  if(current){
    try{body=report(db,current.id,quotes)}
    catch(error){body=`<p class="notice">${escape(error.message)} <a href="/reverse">Open account audit</a></p>`}
    body=`<nav class="tabs"><a href="/growth?id=${current.id}"${!quotes?' aria-current="page"':''}>Originals</a><a href="/growth?id=${current.id}&amp;quotes=1"${quotes?' aria-current="page"':''}>Include quotes</a></nav>`+body;
  }
  return reviewShell('Growth X-ray','growth',`<section class="heading"><div><h1>Growth X-ray</h1>
    <p>See how much your top post changes your numbers.</p></div>
    <div class="audit-choice">${current?`<select aria-label="Saved account audit" data-profile>${audits.map(a=>`<option value="/growth?id=${a.id}${quotes?'&amp;quotes=1':''}"${current.id===a.id?' selected':''}>@${escape(a.username)} · ${stamp.format(a.updated_at)}${a.include_replies?' · full':''}</option>`).join('')}</select>`:''}
      <a class="btn" href="/reverse">New audit ${icon('arrow',15)}</a></div></section>${body}`,spend);
}
