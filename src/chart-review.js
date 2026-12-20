import { reviewShell } from './review-page.js';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { chartResults, resolveMatches } from './chart-results.js';
import { validateMap, layoutMap } from './chart-map.js';

// Only this allowlist and the chart data are visible. Never serve the project root.
const files = new Map([
  ['', ['chart-review.html', 'text/html']],
  ['chart-icon.svg', ['chart-icon.svg', 'image/svg+xml']],
  ['chart-review.css', ['chart-review.css', 'text/css']],
  ...['chart-editor', 'chart-map', 'chart-symbols', 'pixel-letters'].map(name => [name+'.js', [name+'.js', 'text/javascript']]),
]);
const contents = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const folder = new URL('../charts/', import.meta.url);
export function chartBoard(db) {
  const { current, match } = chartResults(db);
  const charts = [], errors = [];
  for (const file of readdirSync(folder).filter(n => n.endsWith('.json')).sort()) {
    try {
      const spec = JSON.parse(readFileSync(new URL(encodeURIComponent(file), folder), 'utf8'));
      if (spec.layout !== 'map') continue;
      layoutMap(validateMap(spec));
      for (const item of spec.items) delete item.focus;
      charts.push({name: file.slice(0,-5), spec, result: match(spec)});
    } catch (error) {
      errors.push(file + ' — ' + error.message);
    }
  }
  resolveMatches(charts);
  return { charts, errors, current };
}

// Explicit saves create a fresh, validated map only. Never replace a draft, a
// legacy chart or the file that supplied the prior edition's tracker match.
export function saveChartCopy({name, spec}, destination = folder) {
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,69}$/.test(name)) {
    throw new Error('Use 1–70 lowercase letters, digits or hyphens for the filename.');
  }
  if (spec?.layout !== 'map') throw new Error('Choose a square map.');
  const map = validateMap(spec);
  layoutMap(map);
  for (const key of ['caption', 'reply', 'postId', 'parent']) {
    if (spec[key]) map[key] = spec[key];
  }
  try {
    writeFileSync(new URL(name+'.json', destination), JSON.stringify(map,null,2)+'\n', {flag:'wx'});
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('That name is taken. Give this copy a new name.');
    throw new Error('Could not write the new chart file.');
  }
  return map;
}

export async function saveChartRequest(request, response) {
  response.setHeader('Content-Type','application/json; charset=utf-8');
  if (request.headers.origin !== 'http://'+request.headers.host || request.headers['content-type'] !== 'application/json') {
    response.writeHead(403);
    return response.end(JSON.stringify({error:'Save from the local chart editor.'}));
  }
  try {
    let data = '';
    request.setEncoding('utf8');
    for await (const part of request) {
      data += part;
      // Up to 40 embedded thumbnails at 96,000 characters, plus text and metadata.
      if (data.length > 4_000_000) throw new Error('The chart file is too large.');
    }
    const saved = saveChartCopy(JSON.parse(data));
    response.writeHead(201);
    response.end(JSON.stringify({saved}));
  } catch (error) {
    response.writeHead(400);
    response.end(JSON.stringify({error:error.message}));
  }
}

export function chartRoute(path, db, response, spend) {
  const file = path.slice('/charts/'.length);
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'");
  if (path === '/charts') {
    response.writeHead(302, {Location:'/charts/'});
    return response.end();
  }
  if (file === 'board.json') {
    response.setHeader('Content-Type','application/json; charset=utf-8');
    return response.end(JSON.stringify(chartBoard(db)));
  }
  if (!files.has(file)) {
    response.writeHead(404);
    return response.end('No such chart resource.');
  }
  const [name, type] = files.get(file);
  response.setHeader('Content-Type', type+'; charset=utf-8');
  const content = contents(name);
  return response.end(file === '' ? reviewShell('Chart studio','charts',content,spend) : content);
}
