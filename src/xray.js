// "Style X-ray": a carousel of tall images that takes one piece of writing apart.
// The shell is fixed (blueprint page, numbered header, one figure, why it works, a yellow
// "Steal this" strip). A deck file supplies the subject, the measurements and the words.

export const slideSize = { width: 1080, height: 1920 };
const inner = 952;
const paper = '#11367A';
const yellow = '#FFDD00';
const soft = '#C3D3F5';

const escape = (value) => String(value).replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);
// Deck text may mark **strong** words. Skeleton lines may also mark [slots].
const rich = (value) => escape(value).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
// Excerpt lines may mark the ==words to notice==.
const marked = (value) => rich(value).replace(/==(.+?)==/g, '<mark>$1</mark>');
const slots = (value) => rich(value).replace(/\[(.+?)\]/g, '<span class="slot">$1</span>');
const number = (value) => typeof value === 'number' ? value.toLocaleString('en-US') : escape(value);
const need = (condition, message) => { if (!condition) throw new Error(message); };

const css = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;background:${paper}}
body{font-family:'Avenir Next','Helvetica Neue',Arial,sans-serif;color:#fff;-webkit-font-smoothing:antialiased}
.slide{width:1080px;height:1920px;padding:54px 64px 44px;display:flex;flex-direction:column;
  background:${paper} linear-gradient(#17408A 1px,transparent 1px) 0 0/40px 40px;background-image:linear-gradient(#17408A 1px,transparent 1px),linear-gradient(90deg,#17408A 1px,transparent 1px);background-size:40px 40px}
.top{display:flex;justify-content:space-between;align-items:baseline;font-size:26px;font-weight:600;color:${soft}}
.top b{color:#fff;font-weight:700;margin-right:14px}
h1{font-family:'Avenir Next Condensed','Arial Narrow',sans-serif;font-weight:800;line-height:.98;margin-top:30px;white-space:nowrap}
.lede{font-size:33px;line-height:1.3;color:#E3EBFB;margin-top:22px;font-weight:500}
.body{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:32px;margin-top:38px}
.stats{display:grid;gap:24px}
.stat{border-top:3px solid #fff;padding-top:12px}
.stat b{display:block;font-family:'Avenir Next Condensed','Arial Narrow',sans-serif;font-weight:800;font-size:76px;line-height:1}
.stat span{display:block;font-size:24px;line-height:1.25;color:${soft};margin-top:8px}
.caption{font-size:24px;line-height:1.3;color:${soft};margin-top:10px}
.heading{font-size:25px;font-weight:700;color:${soft};margin-bottom:-12px}
.notes p{font-size:30px;line-height:1.38;margin-top:18px}
.notes p:first-child{margin-top:0}
b{font-weight:700}
.rows{display:grid;row-gap:12px}
.row{display:grid;grid-template-columns:200px 1fr;align-items:center;column-gap:20px;font-size:26px}
.row .name{font-weight:600}
.bar{display:flex;align-items:center;gap:12px;height:20px}
.bar i{display:block;height:100%;background:#fff}
.bar.second i,.bar.strong i{background:${yellow}}
.bar span{font-size:23px;font-weight:600}
.bar em{font-style:normal;font-size:22px;color:${soft}}
.pairbars{display:grid;row-gap:5px}
.key{display:flex;gap:28px;font-size:24px;color:${soft};margin-bottom:6px}
.key i{display:inline-block;width:22px;height:14px;background:#fff;margin-right:8px}
.key i.second{background:${yellow}}
.card{background:#0B2860;border-left:8px solid ${yellow};padding:26px 30px}
.card p{font-size:32px;line-height:1.4;font-weight:500;margin-top:12px}
.card p:first-child{margin-top:0}
.slot{background:${yellow};color:#000;font-weight:700;padding:1px 10px;border-radius:6px;white-space:nowrap}
.quote p{font-family:'Avenir Next Condensed','Arial Narrow',sans-serif;font-weight:800;font-size:66px;line-height:1.04}
.quote span{display:block;font-size:24px;color:${soft};margin-top:12px}
.excerpt{border-left:8px solid ${yellow};padding:4px 0 4px 28px}
.excerpt p{font-family:'Iowan Old Style',Palatino,Georgia,serif;font-size:35px;line-height:1.34;margin-top:10px}
.excerpt p:first-child{margin-top:0}
.excerpt mark{background:${yellow};color:#000;padding:0 6px;border-radius:4px}
.excerpt cite{display:block;font-style:normal;font-size:24px;font-weight:700;color:${soft};margin-top:14px}
.excerpt p.why{font-family:inherit;font-size:26px;line-height:1.32;margin-top:8px}
.excerpt.empty{border:3px dashed ${soft};padding:20px 26px;display:flex;flex-direction:column;justify-content:center}
.excerpt.empty b{font-size:28px;color:${yellow}}
.excerpt.empty span{font-size:26px;line-height:1.32;color:${soft};margin-top:6px}
.ladder{display:grid;row-gap:14px}
.step{display:grid;grid-template-columns:64px 1fr auto;column-gap:14px;align-items:baseline;border-top:2px solid #3F66B5;padding-top:12px}
.step b{font-family:'Avenir Next Condensed','Arial Narrow',sans-serif;font-weight:800;font-size:46px;line-height:1;color:${yellow}}
.step p{font-size:29px;line-height:1.32}
.step em{font-style:normal;font-size:25px;font-weight:600;color:${soft};padding-left:16px}
.swap{display:grid;grid-template-columns:190px 1fr 1fr;column-gap:22px;row-gap:14px;font-size:27px;line-height:1.3}
.swap .head{font-size:23px;font-weight:700;color:${soft}}
.swap .word{font-weight:700;font-size:30px}
.swap .from{color:${soft}}
.swap .to{font-weight:600}
.swap .line{grid-column:1/-1;border-top:2px solid #3F66B5}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:22px}
.pair div{background:#0B2860;padding:22px 24px}
.pair h3{font-size:26px;font-weight:700;color:${yellow};margin-bottom:10px}
.pair li{font-size:26px;line-height:1.32;margin:8px 0 0 26px}
.steal{margin-top:26px;background:${yellow};color:#000;padding:22px 30px}
.steal span{display:block;font-size:23px;font-weight:700}
.steal p{font-size:35px;line-height:1.2;font-weight:700;margin-top:4px}
.foot{display:flex;justify-content:space-between;align-items:flex-end;gap:30px;margin-top:22px;font-size:20px;line-height:1.3;color:${soft}}
.foot b{font-size:26px;color:#fff;white-space:nowrap}
.overflow::after{content:'Too much on this image. Cut some text.';position:fixed;inset:0 0 auto 0;background:#D00000;color:#fff;font-size:40px;font-weight:700;padding:30px 64px}
`;

function barcode(block, lengths) {
  // A block may bring its own series ("values": [size, group, flag] per bar) instead of the deck's sentence lengths.
  const series = block.values ?? lengths;
  const [from, to] = block.range ?? [0, series.length];
  const rows = series.slice(from, to);
  need(rows.length, 'A barcode block needs sentence lengths. Add "lengths" to the deck (npm run xray -- measure prints them), or "values" to the block.');
  const callouts = block.callouts ?? [];
  const headroom = callouts.length ? 78 : 6;
  const tall = block.height ?? 300;
  // "scale": "sqrt" keeps small bars visible next to one giant one.
  const size = (value) => block.scale === 'sqrt' ? Math.sqrt(Math.max(0, value)) : value;
  const peak = Math.max(...rows.map(([words]) => size(words)));
  const pitch = inner / rows.length;
  const width = Math.max(1.4, pitch * (rows.length > 150 ? 0.72 : 0.8));
  const lit = ([words, , flag]) => ['questions', 'flag'].includes(block.highlight) ? flag === 1 : words <= (block.short ?? 6);
  const bars = rows.map((row, index) => {
    const height = Math.max(3, size(row[0]) / peak * tall);
    return `<rect x="${(index * pitch).toFixed(1)}" y="${(headroom + tall - height).toFixed(1)}" width="${width.toFixed(1)}" height="${height.toFixed(1)}" fill="${lit(row) ? yellow : '#fff'}"/>`;
  });
  const marks = (block.marks ?? []).filter(({ at }) => at >= from && at < to).map(({ at, label }) => {
    const x = ((at - from) * pitch).toFixed(1);
    return `<path d="M${x} ${headroom + tall + 6}v14" stroke="${soft}" stroke-width="2"/><text x="${x}" y="${headroom + tall + 46}" font-size="22" font-weight="600" fill="${soft}">${escape(label)}</text>`;
  });
  const notes = callouts.map(({ at, text, row = 0, side }) => {
    const x = (at - from) * pitch + width / 2;
    const top = headroom + tall - Math.max(3, size(rows[at - from][0]) / peak * tall);
    const y = 24 + row * 32;
    const anchor = side === 'left' ? 'end' : side === 'right' ? 'start' : x > inner * 0.72 ? 'end' : x < inner * 0.28 ? 'start' : 'middle';
    const textX = x + (anchor === 'end' ? -10 : anchor === 'start' ? 10 : 0);
    return `<path d="M${x.toFixed(1)} ${anchor === 'middle' ? y + 8 : y - 20}V${(top - 6).toFixed(1)}" stroke="${yellow}" stroke-width="2"/><text x="${textX.toFixed(1)}" y="${y}" text-anchor="${anchor}" font-size="23" font-weight="700" fill="${yellow}">${escape(text)}</text>`;
  });
  const svgHeight = headroom + tall + (marks.length ? 54 : 4);
  return `<div><svg xmlns="http://www.w3.org/2000/svg" width="${inner}" height="${svgHeight}" viewBox="0 0 ${inner} ${svgHeight}" font-family="'Avenir Next','Helvetica Neue',Arial,sans-serif">`
    + `${bars.join('')}<path d="M0 ${headroom + tall + 2}H${inner}" stroke="#fff" stroke-width="2"/>${marks.join('')}${notes.join('')}</svg>`
    + (block.caption ? `<p class="caption">${rich(block.caption)}</p>` : '') + '</div>';
}

const blocks = {
  stats: ({ items }) => `<div class="stats" style="grid-template-columns:repeat(${items.length},1fr)">${items.map(({ value, label }) =>
    `<div class="stat"><b>${number(value)}</b><span>${rich(label)}</span></div>`).join('')}</div>`,
  barcode,
  bars: ({ rows, max, caption }) => {
    const top = max ?? Math.max(...rows.map(({ value }) => value));
    return `<div><div class="rows">${rows.map(({ label, value, show, note, strong }) => `<div class="row"><span class="name">${rich(label)}</span>`
      + `<div class="bar${strong ? ' strong' : ''}"><i style="width:${(value / top * 520).toFixed(0)}px"></i><span>${number(show ?? value)}</span>${note ? `<em>${rich(note)}</em>` : ''}</div></div>`).join('')}</div>`
      + (caption ? `<p class="caption">${rich(caption)}</p>` : '') + '</div>';
  },
  pairbars: ({ rows, first, second, max, caption }) => {
    const top = max ?? Math.max(...rows.flatMap(({ a, b }) => [a, b]));
    const bar = (value, extra, note) => `<div class="bar${extra}"><i style="width:${(value / top * 500).toFixed(0)}px"></i><span>${number(value)}</span>${note ? `<em>${rich(note)}</em>` : ''}</div>`;
    return `<div><div class="key"><span><i></i>${rich(first)}</span><span><i class="second"></i>${rich(second)}</span></div>`
      + `<div class="rows">${rows.map(({ label, a, b, note }) => `<div class="row"><span class="name">${rich(label)}</span><div class="pairbars">${bar(a, '')}${bar(b, ' second', note)}</div></div>`).join('')}</div>`
      + (caption ? `<p class="caption">${rich(caption)}</p>` : '') + '</div>';
  },
  skeleton: ({ lines }) => `<div class="card">${lines.map((line) => `<p>${slots(line)}</p>`).join('')}</div>`,
  quote: ({ text, by }) => `<div class="quote"><p>“${escape(text)}”</p><span>${rich(by)}</span></div>`,
  // The writer's own words, always signed with their name. With no lines yet it draws an empty box
  // that says where the words are, so the person publishing pastes them in.
  excerpt: ({ lines = [], find, where, why, room = 2 }, lengths, deck) => {
    const cite = `<cite>${escape(deck.subject)}${where ? `, ${rich(where)}` : ''}</cite>`;
    if (!lines.length) {
      return `<div class="excerpt empty" style="min-height:${96 + room * 47}px"><b>Paste ${escape(deck.subject)}’s words here</b><span>${rich(find ?? 'Add "find" to say where they are.')}</span>${cite}</div>`;
    }
    return `<div class="excerpt">${lines.map((line, index) => `<p>${index === 0 ? '“' : ''}${marked(line)}${index === lines.length - 1 ? '”' : ''}</p>`).join('')}`
      + `${cite}${why ? `<p class="why">${rich(why)}</p>` : ''}</div>`;
  },
  notes: ({ heading, items }) => `${heading ? `<p class="heading">${rich(heading)}</p>` : ''}<div class="notes">${items.map((item) => `<p>${rich(item)}</p>`).join('')}</div>`,
  ladder: ({ steps }) => `<div class="ladder">${steps.map(({ label, text, aside }) =>
    `<div class="step"><b>${escape(label)}</b><p>${rich(text)}</p>${aside ? `<em>${rich(aside)}</em>` : '<em></em>'}</div>`).join('')}</div>`,
  swap: ({ from, to, rows }) => `<div class="swap"><span></span><span class="head">${rich(from)}</span><span class="head">${rich(to)}</span>`
    + rows.map((row) => `<span class="line"></span><span class="word">${rich(row.word)}</span><span class="from">${rich(row.from)}</span><span class="to">${rich(row.to)}</span>`).join('') + '</div>',
  pair: ({ left, right }) => `<div class="pair">${[left, right].map(({ title, items }) =>
    `<div><h3>${rich(title)}</h3><ul>${items.map((item) => `<li>${rich(item)}</li>`).join('')}</ul></div>`).join('')}</div>`,
};

// One line of the headline must never be wider than the page, whatever font the machine has.
function titleSize(lines) {
  const rough = (value) => [...value].reduce((units, character) => units + (character === ' ' ? 0.25 : 0.47), 0);
  return Math.floor(Math.min(112, inner / Math.max(...lines.map(rough))));
}

export function renderSlides(deck) {
  need(deck && Array.isArray(deck.slides) && deck.slides.length, 'A deck needs at least one slide.');
  for (const key of ['series', 'subject', 'source']) need(typeof deck[key] === 'string' && deck[key].trim(), `Add "${key}" to the deck.`);
  const total = String(deck.slides.length).padStart(2, '0');
  return deck.slides.map((slide, index) => {
    const place = `Slide ${index + 1}`;
    need(Array.isArray(slide.title) && slide.title.length && slide.title.length <= 3 && slide.title.every((line) => typeof line === 'string' && line.trim()),
      `${place} needs a title of one to three lines.`);
    need(typeof slide.steal === 'string' && slide.steal.trim(), `${place} needs a "steal" line: the one thing a reader can copy.`);
    need(Array.isArray(slide.blocks) && slide.blocks.length, `${place} needs at least one block.`);
    const body = slide.blocks.map((block) => {
      need(blocks[block?.type], `${place} has a block of type "${block?.type}". Use one of: ${Object.keys(blocks).join(', ')}.`);
      return blocks[block.type](block, deck.lengths ?? [], deck);
    }).join('');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(`${deck.series}: ${deck.subject} ${index + 1}/${deck.slides.length}`)}</title><style>${css}</style></head><body>`
      + `<div class="slide"><div class="top"><span><b>${String(index + 1).padStart(2, '0')}/${total}</b>${escape(deck.series)}${slide.tag ? `: ${escape(slide.tag)}` : ''}</span><span>${escape(deck.subject)}</span></div>`
      + `<h1 style="font-size:${titleSize(slide.title)}px">${slide.title.map(escape).join('<br>')}</h1>`
      + (slide.lede ? `<p class="lede">${rich(slide.lede)}</p>` : '')
      + `<div class="body">${body}</div>`
      + `<div class="steal"><span>Steal this</span><p>${rich(slide.steal)}</p></div>`
      + `<div class="foot"><span>${rich(deck.source)}</span>${deck.handle ? `<b>${escape(deck.handle)}</b>` : ''}</div></div>`
      + `<script>const h1=document.querySelector('h1');let size=parseFloat(h1.style.fontSize);while(h1.scrollWidth>h1.clientWidth&&size>60){size-=2;h1.style.fontSize=size+'px'}`
      + `const body=document.querySelector('.body');if(body.scrollHeight>body.clientHeight+1)document.body.classList.add('overflow')</script></body></html>`;
  });
}
