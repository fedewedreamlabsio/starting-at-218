import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { tokenPath } from './activity.js';
import { authorizeUrl, codeFromRedirect, connectScopes, exchangeCode, listenForCallback, localCallback } from './connect.js';

// npm run connect: connect the account before enabling paid reads.
async function main() {
  const clientId = process.env.X_CLIENT_ID;
  const redirectUri = process.env.X_REDIRECT_URI;
  if (!clientId) throw new Error('Set X_CLIENT_ID in .env first.');
  if (!redirectUri) throw new Error('Set X_REDIRECT_URI in .env to the callback address registered for your app in the X developer console.');
  await mkdir('data', {recursive:true, mode:0o700});
  let saved = {};
  try { saved = JSON.parse(await readFile(tokenPath, 'utf8')); } catch { /* first sign-in */ }
  if (saved.user_id && process.env.X_SELF_USER_ID && saved.user_id !== process.env.X_SELF_USER_ID) {
    throw new Error('X_SELF_USER_ID differs from the saved sign-in. Use the original account or a separate installation.');
  }
  const userId = saved.user_id ?? process.env.X_SELF_USER_ID;
  if (!/^\d{1,20}$/.test(userId ?? '')) throw new Error('Set X_SELF_USER_ID in .env to your X user ID first.');

  const state = randomBytes(16).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const scopes = connectScopes(saved.scopes ?? saved.scope, process.argv.includes('--bookmarks'));
  const link = authorizeUrl({ clientId, redirectUri, scopes, state, challenge });
  const local = localCallback(redirectUri);
  let listener = null;
  if (local) try { listener = await listenForCallback(local); } catch { /* the port is taken: fall back to copying the address */ }
  console.log('Approve with the X account matching X_SELF_USER_ID. Reconnecting replaces the saved sign-in on this computer.\n');
  console.log(`${listener ? 'Approve in the browser' : '1. Open this link and approve'} (it asks for: ${scopes.join(', ')}):\n\n${link}\n`);
  let pasted;
  if (listener) {
    if (process.platform === 'darwin') spawn('open', [link], { stdio: 'ignore' }).on('error', () => {});
    console.log('Open the link if needed. Waiting for the registered callback.');
    pasted = await listener.address;
  } else {
    console.log('2. X then sends your browser to another address. The page may not load; that is fine.');
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    try { pasted = await terminal.question('3. Straight away (the code lasts about 30 seconds), copy that full address from the address bar, paste it here and press Enter:\n'); }
    finally { terminal.close(); }
  }

  const token = await exchangeCode({ code: codeFromRedirect(pasted, state), verifier, clientId, clientSecret: process.env.X_CLIENT_SECRET, redirectUri });
  // X ends the earlier sign-in at approval, so what came back is always saved: discarding it would leave the tool with none.
  const temp = tokenPath + '.' + randomUUID() + '.tmp';
  await writeFile(temp, JSON.stringify({ ...saved, ...token, user_id: userId }), { mode: 0o600, flag: 'wx' });
  await rename(temp, tokenPath);
  const missing = scopes.filter(scope => !token.scopes.includes(scope));
  console.log(`\nConnected and saved. X granted: ${token.scopes.join(', ')}.`);
  if (missing.length) console.log(`X did not grant: ${missing.join(', ')}. Whatever needs those will not work until you run this again and X grants them.`);
  if (!token.refresh_token) console.log('X gave no renewal token, so this sign-in lasts about two hours.');
  console.log('Activity makes paid reads every ten minutes only when enabled.');
  if (token.scopes.includes('bookmark.read')) console.log('Open Bookmarks to review the estimated price before refreshing.');
}

await main().catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
