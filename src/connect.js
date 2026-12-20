// One-time X sign-in for the local panel.
import { createServer } from 'node:http';

const defaults = ['tweet.read', 'users.read', 'offline.access'];

// Everything already saved is asked for again, so the new sign-in never ends up narrower than the old one.
export function connectScopes(saved, bookmarks = false) {
  const list = typeof saved === 'string' ? saved.split(/\s+/) : Array.isArray(saved) ? saved : [];
  const kept = list.filter(scope => typeof scope === 'string' && /^[a-z]+(?:\.[a-z]+)+$/.test(scope));
  const scopes = new Set([...kept, ...defaults]);
  if (bookmarks) scopes.add('bookmark.read');
  return [...scopes];
}

export function authorizeUrl({ clientId, redirectUri, scopes, state, challenge }) {
  const url = new URL('https://x.com/i/oauth2/authorize');
  url.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, scope: scopes.join(' '),
    state, code_challenge: challenge, code_challenge_method: 'S256' });
  return url.href;
}

// The address X sends the browser to after approval carries the code this sign-in needs.
export function codeFromRedirect(pasted, state) {
  const query = URL.parse(String(pasted).trim())?.searchParams;
  if (query?.get('state') !== state) throw new Error('That address does not come from this sign-in. Start again.');
  const code = query.get('code');
  if (query.has('error') || !code) throw new Error('X did not approve the request.');
  return code;
}

export async function exchangeCode({ code, verifier, clientId, clientSecret, redirectUri }, fetchImpl = fetch, now = Date.now()) {
  const headers = {};
  if (clientSecret) headers.Authorization = 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64');
  const response = await fetchImpl('https://api.x.com/2/oauth2/token', {
    method: 'POST', headers, signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier, client_id: clientId }),
  });
  if (!response.ok) throw new Error(`X did not accept the approval (HTTP ${response.status}). Start again; an approval link works once.`);
  const data = await response.json();
  if (!data.access_token || !(data.expires_in > 0)) throw new Error('X returned an incomplete sign-in.');
  return { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: now + Number(data.expires_in) * 1000,
    // X's answer names the media.write permission "media"; the approval page and the request both call it media.write.
    scopes: typeof data.scope === 'string' ? data.scope.split(' ').filter(Boolean).map(scope => scope === 'media' ? 'media.write' : scope) : [] };
}

// X's code runs out within seconds, so a callback on this machine is caught by the sign-in itself instead of copied by hand.
export function localCallback(redirectUri) {
  const url = URL.parse(String(redirectUri ?? ''));
  if (url?.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) return null;
  return { host: url.hostname, port: Number(url.port || 80), path: url.pathname };
}

// Resolves once the port is open. `address` then settles with the full address X sent the browser to, or fails after the wait.
export async function listenForCallback({ host, port, path }, { timeoutMs = 300_000 } = {}) {
  let caught, failed;
  const address = new Promise((resolve, reject) => { caught = resolve; failed = reject; });
  address.catch(() => {});
  const server = createServer((request, response) => {
    const url = URL.parse(request.url, `http://${request.headers.host ?? host}`);
    const ours = request.method === 'GET' && url?.pathname === path;
    response.writeHead(ours ? 200 : 404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
    response.end(ours ? 'X sent the approval. Close this tab and go back to the terminal.' : 'Not found');
    if (ours) caught(`http://${host}:${server.address().port}${request.url}`);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  const timer = setTimeout(() => failed(new Error('No approval arrived in time. Nothing was changed. Run the command again.')), timeoutMs);
  const close = () => { clearTimeout(timer); server.close(); server.closeAllConnections(); };
  address.then(close, close);
  return { port: server.address().port, address, close };
}
