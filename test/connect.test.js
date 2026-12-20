import test from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'node:http';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { authorizeUrl, codeFromRedirect, connectScopes, exchangeCode, listenForCallback, localCallback } from '../src/connect.js';

test('a fresh Activity sign-in requests read access and renewal through PKCE', () => {
  const scopes = connectScopes();
  assert.ok(['tweet.read','users.read','offline.access'].every(s => scopes.includes(s)));
  assert.ok(scopes.every(s => ['tweet.read','users.read','offline.access','bookmark.read'].includes(s)));
  assert.equal(new Set(scopes).size,scopes.length);
  const redirectUri = 'http://127.0.0.1:4331/callback';
  const url = new URL(authorizeUrl({ clientId: 'test', redirectUri, state: 'expected', challenge: 'proof', scopes }));
  assert.equal(url.origin,'https://x.com');
  assert.equal(url.searchParams.get('redirect_uri'),redirectUri);
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.equal(url.searchParams.get('scope'),scopes.join(' '));
  assert.deepEqual(localCallback(redirectUri),{host:'127.0.0.1',port:4331,path:'/callback'});
  assert.equal(localCallback('https://example.com/callback'),null);
  assert.throws(() => codeFromRedirect(redirectUri+'?code=x&state=other','expected'));
  assert.throws(() => codeFromRedirect(redirectUri+'?error=denied&state=expected','expected'));
});

test('the local approval callback handles the redirect and closes',async t => {
  const listener=await listenForCallback({host:'127.0.0.1',port:0,path:'/callback'},{timeoutMs:5000});
  t.after(listener.close);
  const redirect='http://127.0.0.1:'+listener.port+'/callback?code=approved&state=test';
  const received=new Promise((resolve,reject) => {
    get(redirect,res=>{res.resume(); res.on('end',()=>resolve(res.statusCode));}).on('error',reject);
  });
  const [addr,status]=await Promise.all([listener.address,received]);
  assert.equal(status,200);
  assert.equal(codeFromRedirect(addr,'test'),'approved');
});

test('a local token exchange works with public and confidential clients', async () => {
  const redirectUri='http://127.0.0.1:4331/callback';
  for (const clientSecret of [undefined,'fixture']) {
    const fake=async(url,{method,headers,body})=>{
      assert.equal(url,'https://api.x.com/2/oauth2/token');
      assert.equal(method,'POST');
      assert.equal(body.get('code_verifier'),'proof');
      assert.equal(body.get('redirect_uri'),redirectUri);
      assert.equal(body.get('grant_type'),'authorization_code');
      assert.equal(Boolean(headers.Authorization),Boolean(clientSecret));
      return Response.json({access_token:'test',refresh_token:'renew',expires_in:7200,scope:'tweet.read users.read offline.access'});
    };
    const result=await exchangeCode({code:'test',verifier:'proof',clientId:'client',clientSecret,redirectUri},fake,1000);
    assert.equal(result.expires_at,7201000);
    assert.equal(result.refresh_token,'renew');
  }
  await assert.rejects(exchangeCode({},async()=>new Response('',{status:400})),/did not accept/);
});

test('changing the configured user cannot overwrite an existing account during sign-in', t => {
  const dir=mkdtempSync(join(tmpdir(),'activity-account-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,'data'));
  const saved=join(dir,'data','x-articles.oauth.json');
  const content=JSON.stringify({user_id:'12345'});
  writeFileSync(saved,content);
  const cli=fileURLToPath(new URL('../src/connect-cli.js',import.meta.url));
  const result=spawnSync(process.execPath,[cli],{cwd:dir,encoding:'utf8',timeout:4000,
    env:{X_CLIENT_ID:'test',X_SELF_USER_ID:'98765',X_REDIRECT_URI:'https://example.com/callback'}});
  assert.equal(result.status,2);
  assert.match(result.stderr,/differs from the saved sign-in/);
  assert.equal(readFileSync(saved,'utf8'),content);
});

test('bookmark access is opt-in and a later reconnection keeps the saved permission', () => {
  assert.deepEqual(connectScopes(), ['tweet.read', 'users.read', 'offline.access']);
  const withBookmarks = connectScopes(undefined, true);
  assert.deepEqual(withBookmarks, [...connectScopes(), 'bookmark.read']);
  assert.deepEqual(connectScopes(withBookmarks), withBookmarks);
});
