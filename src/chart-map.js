// A square, icon-led corner chart. Pure SVG, shared by the browser editor and both CLIs.
import { GLYPHS, SAME } from './pixel-letters.js';
import { symbols } from './chart-symbols.js';

export const mapSize = { width: 1440, height: 1440 };
export const mapPlot = { left: 44, right: 1396, top: 218, bottom: 1294, centerX: 720, centerY: 756 };
const corners = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'];
const paper = '#F3F3F0', ink = '#000000';
const display = "'Avenir Next Condensed','Arial Narrow',Arial,sans-serif";
const body = "'Avenir Next','Helvetica Neue',Arial,sans-serif";
const xml = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'})[c]);
const cornerOf = ({ x, y }) => corners[(x > 50 ? 1 : 0) + (y < 50 ? 2 : 0)];

// Rounded advances per 100 units. Pin the SVG to these lengths, including on machines
// with fallback fonts, so the boxes we packed are the boxes the browser actually paints.
const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 !?&'+./$%:,-@()";
const advances = {
  display: [60,58,53,62,47,45,58,63,32,49,62,47,81,63,64,56,65,58,48,46,60,60,84,60,54,50,49,56,38,56,50,33,56,57,30,30,55,31,84,57,53,56,56,38,43,35,57,52,75,52,53,43,56,56,56,56,56,56,56,56,56,56,20,35,46,66,25,67,30,32,56,77,32,30,26,64,30,30],
  bold: [73,67,70,77,61,58,77,76,32,53,71,53,96,79,85,64,86,66,59,58,74,68,103,70,67,64,57,66,50,66,60,36,66,62,30,30,60,30,92,62,63,66,66,40,47,37,61,57,87,59,57,51,65,65,65,65,65,65,65,65,65,65,25,36,55,78,30,67,30,42,65,91,33,30,33,80,34,34],
  note: [71,64,71,76,60,57,78,73,27,50,66,51,90,77,85,60,85,61,57,57,71,64,99,67,62,59,54,64,49,64,57,31,63,58,26,26,53,26,89,58,61,63,63,36,44,33,58,50,77,51,50,46,60,60,60,60,60,60,60,60,60,60,25,33,50,72,26,67,26,38,60,87,30,26,32,80,32,32],
};
function width(s, size, face = 'bold') {
  return Math.ceil([...s].reduce((n, c) => n + (advances[face][chars.indexOf(SAME[c] ?? c)] ?? 70), 0) * size / 100);
}

function line(raw, field, limit, required = true) {
  if (raw != null && typeof raw !== 'string') throw new Error(`${field} must be text.`);
  const s = (raw ?? '').trim().replace(/\s+/gu, ' ');
  if (required && !s) throw new Error(`Add ${field}.`);
  if (s.length > limit || /[\x00-\x1f]/.test(s)) throw new Error(`Keep ${field} to ${limit} printable characters.`);
  return s;
}

export function newMap(blank) {
  return {
    layout: 'map', sample: true, shell: 'How cooked is', blank: line(blank, 'the headline ending', 36),
    axes: { left: 'One night', right: 'A month', top: 'Got paid', bottom: 'Made $0' },
    corners: { topLeft: 'Easy money', topRight: 'Real business', bottomLeft: 'Fun weekend', bottomRight: 'Full-time hobby' },
    handle: '', method: 'Fictional projects and placements.',
    items: [
      { icon: 'invoice', name: 'Invoice tool', x: 14, y: 87 },
      { icon: 'sheet', name: 'Excel macro', x: 35, y: 66 },
      { icon: 'bag', name: 'Shop plugin', x: 81, y: 88 },
      { icon: 'mail', name: 'Email cleaner', x: 63, y: 68 },
      { icon: 'game', name: 'Browser game', x: 17, y: 34 },
      { icon: 'check', name: 'To-do list', x: 36, y: 12 },
      { icon: 'bot', name: 'AI cofounder', x: 65, y: 36 },
      { icon: 'ghost', name: 'Social network', note: 'One member', x: 86, y: 13 },
    ],
  };
}

export function validateMap(spec) {
  if (spec.postId !== undefined && spec.postId !== '' && (typeof spec.postId !== 'string' || !/^\d{1,20}$/.test(spec.postId))) {
    throw new Error('Use the post ID digits as text or leave postId empty.');
  }
  for (const key of ['caption','reply','parent']) {
    if (spec[key] !== undefined && typeof spec[key] !== 'string') throw new Error(`Use text for ${key}.`);
  }
  const fields = (key, keys) => Object.fromEntries(keys.map(name => [name, line(spec[key]?.[name], `${key}.${name}`, 20)]));
  const shell = line(spec.shell, 'shell', 36), blank = line(spec.blank, 'blank', 36);
  const title = shell + ' ' + blank;
  if (width(title, 65, 'display') > 1296) throw new Error('Shorten the headline so it fits on one line.');
  const axes = fields('axes', ['left', 'right', 'top', 'bottom']);
  for (const [a,b] of [['left','right'], ['top','bottom']]) {
    if (axes[a].toLowerCase() === axes[b].toLowerCase()) throw new Error(`Give ${a} and ${b} opposite meanings.`);
  }
  const names = fields('corners', corners);
  const method = line(spec.method, 'method (say if placements are invented)', 85);
  const handle = line(spec.handle, 'handle', 20, false);
  if (spec.sample !== undefined && typeof spec.sample !== 'boolean') throw new Error('Use true or false for sample.');
  if (!Array.isArray(spec.items) || spec.items.length < 8 || spec.items.length > 40) throw new Error('Use 8 to 40 map items.');
  const seen = new Set();
  const items = spec.items.map((item, i) => {
    const name = line(item?.name, `item ${i+1} name`, 24);
    if (seen.has(name.toLowerCase())) throw new Error(`Duplicate item “${name}”. Give each item a distinct name.`);
    seen.add(name.toLowerCase());
    const note = line(item.note, `note for “${name}”`, 28, false);
    if (!Object.hasOwn(symbols, item.icon) || typeof item.icon !== 'string') throw new Error(`Choose an icon for “${name}”. Run npm run chart -- icons.`);
    if (![item.x, item.y].every(n => Number.isFinite(n) && n >= 0 && n <= 100 && n !== 50)) {
      throw new Error(`“${name}” needs x and y between 0 and 100, excluding 50.`);
    }
    // Keep pictures portable and offline. Never include remote resources or markup.
    const picture = item.picture;
    if (picture !== undefined && (typeof picture !== 'string' || picture.length > 96000 ||
        !/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(picture))) {
      throw new Error(`Use a small embedded PNG, JPEG or WebP picture for “${name}”.`);
    }
    return { name, note, icon: item.icon, x: item.x, y: item.y, ...(picture ? {picture} : {}) };
  });
  for (const key of corners) {
    if (!items.some(i => cornerOf(i) === key)) throw new Error(`The ${key} corner is empty. Add a reason to look there.`);
  }
  return { layout: 'map', shell, blank, axes, corners: names, items, handle, method, sample: spec.sample === true };
}

// The axes and the outer captions own their strips of paper. Keep every item
// in its original quadrant even when adding more items to an existing edition.
function box(item, index, level) {
  const {left, right, top, bottom} = mapPlot;
  const {name, note} = item;
  const size = [34,30,27][level];
  const iconSize = (item.picture ? [88,70,60] : [52,44,36])[level];
  const noteSize = [26,24,22][level];
  const w = Math.max(width(name, size), width(note, noteSize, 'note'), iconSize) + 8;
  const h = iconSize + size + 8 + (note ? noteSize + 6 : 0);
  return { ...item, index, w, h, size, iconSize, noteSize, corner: cornerOf(item),
    cx: left + (right-left)*item.x/100, cy: bottom - (bottom-top)*item.y/100 };
}

const gapX = 18, gapY = 12;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
function nearest(boxes, {left,right,top,bottom}) {
  const placed = [];
  for (const b of boxes) {
    const {w,h,cx,cy} = b;
    let best;
    for (let y = top; y <= bottom - h; y += 4) {
      // Nearest feasible x must be the desired x, an edge or flush against a neighbour.
      const blocked = placed.filter(o => y < o.y + o.h + gapY && o.y < y + h + gapY);
      const candidates = [Math.round(clamp(cx - w/2, left, right-w)), left, right-w,
        ...blocked.flatMap(o => [o.x - w - gapX, o.x + o.w + gapX])];
      for (const x of candidates) {
        if (x < left || x+w > right || blocked.some(o => x < o.x+o.w+gapX && o.x < x+w+gapX)) continue;
        const distance = (x + w/2 - cx) ** 2 + (y + h/2 - cy) ** 2;
        if (!best || distance < best.distance) best = { x, y, distance };
      }
    }
    if (!best) return null;
    placed.push({ ...b, x: best.x, y: best.y });
  }
  return placed;
}

// Given ordered lengths and preferred centres, reserve enough room for every
// remaining label. A forward and reverse pass share the displacement.
function fit(values, low, high, gap) {
  let room = high - low - values.reduce((n,[size]) => n+size,0) - gap*(values.length-1);
  if (room < 0) return null;
  let start = low;
  const offsets = values.map(([size,center]) => {
    const at = start;
    start += size + gap;
    return { at, ideal: clamp(center - size/2 - at, 0, room) };
  });
  let before = 0, after = room;
  for (const o of offsets) o.forward = before = Math.max(before, o.ideal);
  for (const o of offsets.toReversed()) o.backward = after = Math.min(after, o.ideal);
  return offsets.map(o => o.at + (o.forward+o.backward)/2);
}

// If a later label cannot fit around the earlier ones, try rows in vertical
// order. Score every feasible break by distance from the original coordinates.
function reflow(boxes, bounds) {
  const sorted = boxes.toSorted((a,b) => a.cy - b.cy);
  const {left, right, top, bottom} = bounds;
  let best;
  function arrange(i, rows, available) {
    if (i === sorted.length) {
      const ys = fit(rows.map(r => [r.h,r.cy]), top, bottom, gapY);
      const placed = rows.flatMap((r,k) => r.items.map(b => ({...b, y:ys[k]+(r.h-b.h)/2})));
      const cost = placed.reduce((sum,b) => sum + (b.x+b.w/2-b.cx)**2 + (b.y+b.h/2-b.cy)**2, 0);
      if (!best || cost < best.cost) best = {placed,cost};
      return;
    }
    for (let n = 1; n <= 4 && n+i <= sorted.length; n++) {
      const row = sorted.slice(i,i+n).sort((a,b) => a.cx-b.cx);
      const h = Math.max(...row.map(b => b.h));
      if (h > available) break;
      const xs = fit(row.map(b => [b.w,b.cx]), left, right, gapX);
      if (!xs) break;
      const cy = row.reduce((sum,b) => sum+b.cy,0)/n;
      const items = row.map((b,k) => ({...b, x:xs[k]}));
      arrange(i+n, [...rows,{h,cy,items}], available-h-gapY);
    }
  }
  arrange(0, [], bottom-top);
  return best?.placed;
}

export function layoutMap({items}) {
  const {left, right, centerX, centerY, top, bottom} = mapPlot;
  let crowded;
  // Try moving neighbours before stepping all labels down together.
  for (let level = items.length > 28 ? 1 : 0; level <= 2; level++) {
    const boxes = items.map((item, index) => box(item, index, level));
    const placed = [];
    for (const [i, corner] of corners.entries()) {
      const bounds = {
        left: i%2 ? centerX + 22 : left, right: i%2 ? right : centerX - 22,
        top: i<2 ? top + 8 : centerY + 40, bottom: i<2 ? centerY - 40 : bottom - 8,
      };
      const group = boxes.filter(b => b.corner === corner);
      const result = nearest(group, bounds) ?? reflow(group, bounds);
      if (!result) { crowded = corner; break; }
      placed.push(...result);
    }
    if (placed.length === boxes.length) return placed.sort((a,b) => a.index-b.index);
  }
  throw new Error(`The ${crowded} corner is too crowded. Shorten labels or thin out that corner.`);
}

function label(s, x, y, size, {face = 'bold', anchor = 'middle', room = 1440, extra = ''} = {}) {
  const length = Math.min(room, width(s, size, face));
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${face === 'display' ? display : body}" font-weight="${face === 'display' ? 800 : face === 'bold' ? 700 : 500}" font-size="${size}" textLength="${length}" lengthAdjust="spacingAndGlyphs" ${extra}>${xml(s)}</text>`;
}

// Same 5 × 7 letters as the canvas kit, baked into the SVG so it works in an <img>.
function bitmap(s, x, y, anchor, room) {
  let col = 0, path = '';
  for (const c of s) {
    const glyph = GLYPHS[SAME[c] ?? c];
    if (!glyph) return label(s, x, y + 22, 27, { anchor, room });
    const rows = glyph.split('/');
    rows.forEach((row, r) => [...row].forEach((value,k) => {
      if (value === '#') path += `M${col+k} ${r}h1v1h-1Z`;
    }));
    col += rows[0].length + 1;
  }
  const cell = Math.min(3.5, room / (col - 1));
  return `<path aria-label="${xml(s)}" transform="translate(${anchor === 'end' ? x - cell*(col-1) : x} ${y}) scale(${cell})" d="${path}"/>`;
}

// Wind at the end of one line. The chips and the drifting pixels share a grid.
function headline(title) {
  const size = Math.min(106, Math.floor(1296 / width(title, 100, 'display') * 100));
  const len = width(title, size, 'display'), cell = Math.max(2, Math.round(size / 28));
  const left = (1440 - len) / 2, end = left + len;
  let chips = '', dust = '';
  for (let c = 1; c < 28; c++) {
    for (let r = 0; r < 20; r++) {
      const noise = Math.abs(Math.sin(c * 31 + r * 137) * 43758.5453) % 1;
      if (noise < 0.32 * (1 - c / 28)) {
        const y = 116 - r * cell;
        chips += `M${end - c*cell} ${y}h${cell}v-${cell}h-${cell}Z`;
        if (noise < 0.15 && c < 16) dust += `M${end + c*cell} ${y}h${cell}v-${cell}h-${cell}Z`;
      }
    }
  }
  return `<mask id="wind"><rect width="1440" height="160" fill="white"/><path d="${chips}" fill="black"/></mask>`
    + label(title, 720, 116, size, {face:'display', extra:'mask="url(#wind)"'}) + `<path d="${dust}"/>`;
}

function entry(b) {
  const x = b.x + b.w / 2, y = b.y, baseline = y + b.iconSize + b.size + 1;
  return [
    `<g class="item" data-index="${b.index}">`,
    b.picture
      ? `<image x="${x - b.iconSize/2}" y="${y}" width="${b.iconSize}" height="${b.iconSize}" preserveAspectRatio="xMidYMid meet" href="${b.picture}"/>`
      : `<path fill-rule="evenodd" transform="translate(${x - b.iconSize/2} ${y}) scale(${b.iconSize/16})" d="${symbols[b.icon]}"/>`,
    label(b.name, x, baseline, b.size),
    b.note ? label(b.note, x, baseline + b.noteSize + 5, b.noteSize, { face:'note' }) : '',
    '</g>',
  ].join('');
}

export function mapAlt(spec) {
  const {axes: a, items} = spec;
  const describe = notes => [`${spec.shell} ${spec.blank} ${a.left} to ${a.right} across, ${a.bottom} to ${a.top} up.`,
    ...corners.map(key => spec.corners[key] + ' — ' + items.filter(item => cornerOf(item) === key)
      .map(i => i.name + (notes && i.note ? ` (${i.note})` : '')).join(', ') + '.'),
    spec.sample ? 'Sample data.' : '', spec.method].filter(Boolean).join(' ');
  const full = describe(true);
  return full.length <= 1000 ? full : describe(false);
}

export function renderMap(input) {
  const s = validateMap(input);
  const items = layoutMap(s);
  const {axes: a, corners: c} = s;
  const {left, right, centerX, centerY, top, bottom} = mapPlot;
  const title = s.shell + ' ' + s.blank;
  const from = left + Math.min(width(a.left, 40, 'display'), 330) + 22;
  const to = right - Math.min(width(a.right, 40, 'display'), 330) - 22;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="1440" viewBox="0 0 1440 1440" fill="${ink}" role="img">`,
    `<title>${xml(title)}</title><desc>${xml(mapAlt(s))}</desc>`,
    `<rect width="1440" height="1440" fill="${paper}"/>`,
    headline(title),
    bitmap(c.topLeft.toUpperCase(), left, 170, 'start', 400),
    bitmap(c.topRight.toUpperCase(), right, 170, 'end', 400),
    bitmap(c.bottomLeft.toUpperCase(), left, 1310, 'start', 400),
    bitmap(c.bottomRight.toUpperCase(), right, 1310, 'end', 400),
    `<path d="M${from+3} ${centerY}H${to-3}M${centerX} ${top+3}V${bottom-3}" stroke="${ink}" stroke-width="4"/>`,
    `<path d="M${from} ${centerY}l19 -10v20ZM${to} ${centerY}l-19 -10v20ZM${centerX} ${top}l-10 19h20ZM${centerX} ${bottom}l-10 -19h20Z"/>`,
    label(a.left, left, centerY + 13, 40, {face:'display', anchor:'start', room:330}),
    label(a.right, right, centerY + 13, 40, {face:'display', anchor:'end', room:330}),
    label(a.top, centerX, 196, 42, {face:'display', room:480}),
    label(a.bottom, centerX, 1337, 42, {face:'display', room:480}),
    ...items.map(entry),
    s.sample ? '<text x="720" y="820" text-anchor="middle" font-family="Arial" font-weight="800" font-size="168" opacity=".14" transform="rotate(-17 720 756)">Sample data</text>' : '',
    label((s.sample ? 'Sample data. ' : '') + s.method, left, 1400, 25, {face:'note', anchor:'start', room:s.handle ? 933 : 1352}),
    s.handle ? bitmap(s.handle, right, 1378, 'end', 374) : '',
    '</svg>',
  ].join('\n');
}
