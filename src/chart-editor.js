import { mapAlt, renderMap, validateMap } from './chart-map.js';
import { symbols } from './chart-symbols.js';

const $ = id => document.getElementById(id);
const number = n => Number.isFinite(n) ? n.toLocaleString('en-US') : '—';
const short = spec => spec.blank.replace(/^your /i, '').replace(/\?$/, '').replace(/^./, c => c.toUpperCase());
let board, drafts, index, active, selected, editing = false, svg;
const fields = ['name','icon','note','x','y'];
const textFields = ['shell','blank','axes.left','axes.right','axes.top','axes.bottom','corners.topLeft','corners.topRight','corners.bottomLeft','corners.bottomRight','method','handle','caption','reply'];
const titleFor = (name, spec) => short(spec) + (spec.parent ? ' V2' : '');
const setPressed = (button, value) => button.setAttribute('aria-pressed', String(value));

function paint() {
  $('status').textContent = '';
  $('dirty').textContent = JSON.stringify(active) === JSON.stringify(board.charts[index].spec) ? '' : 'Edited in tab';
  try {
    svg = renderMap(active);
    // Only the renderer produces markup. User strings are escaped there.
    $('preview').innerHTML = svg;
    const item = $('preview').querySelector('[data-index="'+selected+'"]');
    if (editing) item.classList.add('active');
    $('alt').textContent = mapAlt(validateMap(active));
    $('caption').textContent = active.caption || active.shell+' '+active.blank;
    $('reply').textContent = active.reply || '';
    $('reply').hidden = $('reply').previousElementSibling.hidden = !active.reply;
    $('specs').textContent = (active.sample ? 'Sample · ' : '') + active.items.length+' items · 2880 × 2880';
  } catch (error) {
    svg = null;
    $('status').textContent = error.message+' Preview shows the last valid layout.';
  }
  for (const id of ['png','svg','json','zoom','post-tab','save']) $(id).disabled = !svg;
}

function form() {
  const item = active.items[selected];
  $('pick').replaceChildren(...active.items.map((it,i) => new Option((i+1)+' · '+it.name, i)));
  $('pick').value = selected;
  for (const key of fields) $(key).value = item[key] ?? '';
  $('picture').textContent = item.picture ? 'Replace picture' : 'Add picture';
  $('clear-picture').hidden = !item.picture;
  $('icon').disabled = !!item.picture;
  $('add').disabled = active.items.length >= 40;
  $('remove').disabled = active.items.length <= 8;
  for (const key of textFields) {
    const [part, field] = key.split('.');
    $('edit-'+key).value = (field ? active[part][field] : active[part]) ?? '';
  }
}

function mode(edit) {
  editing = edit;
  $('post').hidden = edit;
  $('edit').hidden = !edit;
  setPressed($('post-tab'), !edit);
  setPressed($('edit-tab'), edit);
  form();
  paint();
}

function choose(i) {
  index = i; active = drafts[i]; selected = 0;
  [...$('list').children].forEach((el,k) => setPressed(el, k === i));
  const {name} = board.charts[i];
  const url = new URL(location.href);
  if (url.searchParams.get('draft') !== name && (i || url.searchParams.has('draft'))) {
    url.searchParams.set('draft', name);
    history.replaceState(history.state, '', url);
  }
  const tab = $('list').children[i];
  if (tab && $('list').scrollWidth > $('list').clientWidth) {
    $('list').scrollLeft = tab.offsetLeft - $('list').children[0].offsetLeft;
  }
  $('filename').value = name+'-v2';
  $('sample').checked = !!active.sample;
  $('postId').value = '';
  $('save-panel').open = false;
  $('idea').textContent = 'Keep the axes fixed. Listen for missing items and for placements readers want to move.';
  $('expand').textContent = 'Current file · charts/'+name+'.json';
  mode(false);
}

function editControls() {
  for (const key of textFields) {
    const [part, field] = key.split('.');
    const label = document.createElement('label');
    label.textContent = key.replace('.', ' · ');
    const input = document.createElement(['caption','reply','method'].includes(key) ? 'textarea' : 'input');
    input.id = 'edit-'+key;
    input.addEventListener('input', () => {
      if (field) active[part][field] = input.value;
      else active[part] = input.value;
      paint();
    });
    label.append(input);
    $('other').append(label);
  }
  $('preview').onclick = event => {
    const item = event.target.closest('.item');
    if (item) { selected = Number(item.dataset.index); mode(true); }
  };
  $('pick').onchange = e => { selected = Number(e.target.value); form(); paint(); };
  $('icon').replaceChildren(...Object.keys(symbols).sort().map(key => new Option(key,key)));
  $('picture').onclick = () => $('picture-file').click();
  $('clear-picture').onclick = () => {
    delete active.items[selected].picture;
    form(); paint();
  };
  $('picture-file').onchange = async event => {
    const input = event.target, file = input.files[0], item = active.items[selected];
    if (!file) return;
    input.value = '';
    try {
      if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error();
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1,192/Math.max(bitmap.width,bitmap.height));
      const thumb = document.createElement('canvas');
      thumb.width = Math.max(1,Math.round(bitmap.width*scale));
      thumb.height = Math.max(1,Math.round(bitmap.height*scale));
      thumb.getContext('2d').drawImage(bitmap,0,0,thumb.width,thumb.height);
      bitmap.close();
      const picture = thumb.toDataURL('image/webp',0.92);
      if (picture.length > 96000) throw new Error();
      if (active.items[selected] !== item) return;
      item.picture = picture;
      form(); paint();
    } catch {
      $('status').textContent = 'Choose a smaller PNG, JPEG or WebP image.';
    }
  };
  for (const key of fields) $(key).oninput = e => {
    const input = e.target;
    active.items[selected][key] = input.type === 'number' ? input.valueAsNumber : input.value;
    if (key === 'name') $('pick').options[selected].textContent = (selected+1)+' · '+input.value;
    paint();
  };
  $('add').onclick = () => {
    let n = 1;
    while (active.items.some(item => item.name === 'New item '+n)) n++;
    active.items.push({name:'New item '+n, icon:'bolt', x:24, y:75});
    selected = active.items.length - 1;
    form(); paint(); $('name').select();
  };
  $('remove').onclick = () => {active.items.splice(selected,1); selected = 0; form(); paint();};
  $('reset').onclick = () => {
    if (!confirm('Discard changes to this draft in this tab?')) return;
    active = drafts[index] = structuredClone(board.charts[index].spec);
    $('sample').checked = !!active.sample;
    $('postId').value = '';
    selected = 0; form(); paint();
  };
  $('sample').onchange = e => { active.sample = e.target.checked; paint(); };
  $('save').onclick = async () => {
    const name = $('filename').value.trim();
    const spec = {...active, parent:board.charts[index].name, postId:$('postId').value.trim()};
    $('save').disabled = true;
    try {
      const response = await fetch('save', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({name,spec})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      board.charts.push({ name, spec:result.saved, result:{status:'Refresh to match'} });
      drafts.push(structuredClone(result.saved));
      listButton(board.charts.at(-1), drafts.length-1);
      choose(drafts.length-1);
      $('list').scrollLeft = $('list').scrollWidth;
      $('scores').replaceChildren();
      displayScores();
      $('status').textContent = 'Saved charts/'+name+'.json';
    } catch (error) {
      $('status').textContent = error.message;
    } finally { $('save').disabled = !svg; }
  };
  $('edit-tab').onclick = () => mode(true);
  $('post-tab').onclick = () => mode(false);
  $('phone').onclick = () => setPressed($('phone'), $('preview').classList.toggle('small'));
}

function svgBlob() {
  return new Blob([svg], {type:'image/svg+xml'});
}
async function pngBlob() {
  const url = URL.createObjectURL(svgBlob());
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2880;
    canvas.getContext('2d').drawImage(image, 0, 0, 2880, 2880);
    return await new Promise((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG export failed.'))));
  } finally { URL.revokeObjectURL(url); }
}

function exportControls() {
  $('zoom').onclick = () => {
    const image = new Image();
    image.src = URL.createObjectURL(svgBlob());
    image.alt = $('alt').textContent;
    $('blowup').replaceChildren(image);
    $('large').onclose = () => URL.revokeObjectURL(image.src);
    $('large').showModal();
  };
  $('close').onclick = () => $('large').close();
  for (const button of document.querySelectorAll('#post [data-copy]')) button.onclick = async event => {
    // Chart buttons reference field IDs. The workspace would copy the ID literally.
    event.stopPropagation();
    const field = $(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(field.textContent);
      const old = button.textContent;
      button.disabled = true; button.textContent = 'Copied';
      setTimeout(() => {button.textContent = old; button.disabled = false;}, 1300);
    } catch {
      getSelection().selectAllChildren(field);
      $('status').textContent = 'Copy the selected text with your keyboard.';
    }
  };
  for (const type of ['png','svg','json']) $(type).onclick = async () => {
    const name = board.charts[index].name+'.'+type;
    try {
      const file = type === 'png' ? await pngBlob() : type === 'svg' ? svgBlob()
        : new Blob([JSON.stringify(active,null,2)+'\n'], {type:'application/json'});
      const a = document.createElement('a');
      a.download = name;
      a.href = URL.createObjectURL(file);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (error) { $('status').textContent = error.message; }
  };
}

function row(id, ...cells) {
  const tr = $(id).insertRow();
  for (const cell of cells) tr.insertCell().append(cell);
}
function link(text, id) {
  if (!id) return text;
  const a = document.createElement('a');
  a.href = 'https://x.com/i/status/'+id;
  a.textContent = text+' ↗';
  return a;
}
function views(cp, target = false) {
  if (!cp) return '—';
  return (cp.gap ? 'Missed' : number(cp.own?.impressions)) + (target ? ' / '+number(cp.baseline.target) : '');
}

function results() {
  const [early,day] = board.current;
  $('early').textContent = early.target ? number(early.target)+' views' : 'Awaiting peers';
  $('day').textContent = day.target ? number(day.target)+' views' : 'Awaiting peers';
  $('peers').textContent = 'Proposed tests. Current medians are '+number(early.median)+' views at 3h and '+number(day.median)+' at 24h. Each draft shows actual / target against up to 30 earlier posts with a sample in the first ten minutes after that checkpoint. At least ten peers are needed. Actions are at 24h. Shares combine quotes and reposts. Refresh to see saved activity.';
  displayScores();
}

function displayScores() {
  for (const {name, spec, result} of board.charts) {
    const [three, full] = result.checkpoints ?? [];
    const metrics = full?.own;
    const shares = metrics?.quotes != null && metrics.reposts != null ? metrics.quotes+metrics.reposts : null;
    row('scores',link(titleFor(name,spec),result.id), views(three,true),views(full,true),number(metrics?.replies),
      number(metrics?.bookmarks),number(shares),result.status);
  }
}

function listButton({name,spec},i) {
  const button = document.createElement('button'), num = document.createElement('span');
  num.textContent = String(i+1).padStart(2,'0');
  button.append(num,titleFor(name,spec));
  button.onclick = () => choose(i);
  $('list').append(button);
}

try {
  const response = await fetch('board.json');
  if (!response.ok) throw new Error('Could not load the saved charts.');
  board = await response.json();
  drafts = board.charts.map(c => structuredClone(c.spec));
  $('error').textContent = board.errors.join(' · ');
  board.charts.forEach(listButton);
  if (drafts.length) {
    $('workspace').hidden = false;
    const draft = new URLSearchParams(location.search).get('draft');
    const match = board.charts.findIndex(chart => chart.name === draft);
    editControls(); exportControls(); choose(Math.max(0, match));
    if (draft && match < 0) $('status').textContent = 'Requested draft not found. Showing the first chart.';
  } else $('error').textContent += ' Restore charts/starter.json from the original download and reload.';
  results();
} catch (error) {
  $('error').textContent = error.message;
}
