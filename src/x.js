export const explicitIntro = /\b(?:introducing myself|let me introduce myself|quick intro|a little about me|new here)\b/i;
export const builder = /\b(?:founder|co[- ]?founder|developer|engineer|building|builder|indie hacker|entrepreneur|saas)\b/i;

// Search broadly on X and apply the same intent more precisely to returned text.
export const query = `("introducing myself" OR "let me introduce myself" OR "quick intro" OR "a little about me" OR "new here" OR "I am" OR "I'm") (founder OR cofounder OR developer OR engineer OR building OR builder OR "indie hacker" OR entrepreneur OR SaaS) lang:en -is:retweet -is:reply -is:quote`;

// A separate search gives invitations a share of each scan even when introductions are busy.
const networkAudience = ['founder', 'founders', 'cofounder', 'cofounders', 'developer', 'developers', 'devs',
  'engineer', 'engineers', 'builder', 'builders', 'building', 'entrepreneur', 'entrepreneurs', 'SaaS',
  '"indie hacker"', '"indie hackers"', '#buildinpublic'];
const invitations = ["let's connect", "let’s connect", "lets connect", "let us connect", "looking to connect", "love to connect", "want to connect"];
export const networkingQuery = `(${invitations.map(phrase => '"' + phrase + '"').join(' OR ')}) (${networkAudience.join(' OR ')}) lang:en -is:retweet -is:reply -is:quote`;

export function networkingInvitation(text) {
  const audience = /\b(?:co[- ]?founders?|founders?|developers?|devs|engineers?|builders?|building|entrepreneurs?|saas|indie hackers?|buildinpublic)\b/i;
  // A standalone invitation, or one addressed to people. Avoid “let’s connect your wallet/API”.
  const invitation = /\b(?:let(?:['’]?s| us)|(?:looking|love|want) to)\s+connect\b(?=\s*(?:$|[.!?,:;…#@\n]|\p{Extended_Pictographic}|(?:with|and meet|and chat|and share|here|below|if you|on (?:x|here|linkedin))\b))/iu;
  return audience.test(text) && invitation.test(text);
}

const xId = /^\d{1,20}$/;

export function replyCandidate(post, selfId) {
  if (!post || typeof post.id !== 'string' || typeof post.author_id !== 'string'
      || !xId.test(post.id) || !xId.test(post.author_id) || post.author_id === selfId
      || typeof post.text !== 'string' || typeof post.created_at !== 'string'
      || !Number.isFinite(Date.parse(post.created_at))) return null;
  const text = post.text.trim();
  if (!text) return null;
  return { authorId: post.author_id, postId: post.id, text, createdAt: new Date(post.created_at).toISOString() };
}

export function introCandidate(post, selfId) {
  const candidate = replyCandidate(post, selfId);
  if (!candidate) return null;
  const { text } = candidate;
  // X introductions often start with flags, waving hands, hashtags or a short lead-in.
  const opening = text.slice(0, 300).replace(/^[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0f\s]+/u, '');
  const greeting = /^(?:hi|hey|hello)\b[\s\S]{0,40}?\bi(?:[’']m| am)\b/i;
  const personalOpening = /^(?:i am|i[’']m|my name is)\b/i;
  // Also recognize an explicit first-person role after an opening sentence.
  const roleStatement = /(?:^|[.!?\n]\s*)i(?:[’']m| am)\s+(?:(?:a|an|the|solo|indie|technical|non[- ]technical|staff|senior|software|design|product|full[- ]stack)\s+){0,5}(?:co[- ]?founder|founder|developer|engineer|indie hacker|entrepreneur|builder)\b/i;
  if (networkingInvitation(text)) return candidate;
  if (!builder.test(text) || !(explicitIntro.test(opening) || personalOpening.test(opening) || greeting.test(opening) || roleStatement.test(opening))) return null;
  return candidate;
}

export function threadIdFromUrl(value) {
  if (!value) return null;
  const url = URL.parse(value.trim());
  if (!url || url.protocol !== 'https:' || !['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'].includes(url.host)) return null;
  return /^\/(?:[A-Za-z0-9_]{1,15}\/status|i\/web\/status)\/(\d{1,20})\/?$/.exec(url.pathname)?.[1] ?? null;
}

export function actionLinks(authorId, postId) {
  const original = `https://x.com/i/status/${postId}`;
  return {
    original,
    profile: `https://x.com/i/user/${authorId}`,
    follow: `https://twitter.com/intent/follow?user_id=${authorId}`,
    reply: `https://twitter.com/intent/tweet?in_reply_to=${postId}`,
  };
}

export const hookPostFields = 'author_id,created_at,public_metrics,note_tweet,attachments,referenced_tweets';

export function profileHandle(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  const url = URL.parse(input);
  if (url && (url.protocol !== 'https:' || !['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'].includes(url.host))) return null;
  return (url ? /^\/([a-z0-9_]{1,15})\/?$/i.exec(url.pathname) : /^@?([a-z0-9_]{1,15})$/i.exec(input))?.[1] ?? null;
}

export async function xJson(url, token, operation, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const error = new Error(`X ${operation} returned HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export async function fetchSearchPage(token, window, pageSize, fetchImpl = fetch) {
  const url = new URL('https://api.x.com/2/tweets/search/recent');
  const search = window.searchQuery ?? (window.threadId ? `in_reply_to_tweet_id:${window.threadId}` : query);
  url.search = new URLSearchParams({
    query: window.verifiedOnly ? `${search} is:verified` : search,
    max_results: String(pageSize),
    sort_order: 'recency',
    start_time: window.start,
    end_time: window.end,
    'tweet.fields': window.fields ?? 'author_id,created_at',
  });
  if (window.token) url.searchParams.set('next_token', window.token);
  const body = await xJson(url, token, 'Recent Search', fetchImpl);
  const posts = body?.data ?? [];
  const nextToken = body?.meta?.next_token;
  if (!body?.meta || !Number.isSafeInteger(body.meta.result_count) || body.meta.result_count < 0
      || !Array.isArray(posts) || posts.length !== body.meta.result_count || posts.length > pageSize
      || (nextToken !== undefined && (typeof nextToken !== 'string' || !nextToken))
      || (body.errors?.length && !posts.length)) throw new Error('X returned an incomplete search response');
  return { posts, nextToken };
}

export async function fetchMetricPosts(token, ids, fetchImpl = fetch) {
  const url = new URL('https://api.x.com/2/tweets');
  url.search = new URLSearchParams({ ids: ids.join(','), 'tweet.fields': hookPostFields });
  const body = await xJson(url, token, 'post lookup', fetchImpl);
  const posts = body.data ?? [];
  const errors = body.errors ?? [];
  if (!Array.isArray(posts) || !Array.isArray(errors) || posts.length > ids.length) throw new Error('X returned an incomplete metrics response');
  const returned = new Set(posts.map((post) => post.id));
  const omitted = new Set(errors.filter((error) => /(?:resource-not-found|not-authorized-for-resource)$/.test(error.type ?? ''))
    .map((error) => String(error.resource_id ?? error.value)));
  if (returned.size !== posts.length || !posts.every((post) => ids.includes(post.id))
    || !ids.every((id) => returned.has(id) || omitted.has(id))) throw new Error('X returned an incomplete metrics response');
  return posts;
}

export async function fetchAccountProfile(token, handle, fetchImpl = fetch) {
  const url = new URL(`https://api.x.com/2/users/by/username/${encodeURIComponent(handle)}`);
  url.searchParams.set('user.fields', 'created_at,description,entities,pinned_tweet_id,protected,public_metrics,verified,verified_type');
  const body = await xJson(url, token, 'profile lookup', fetchImpl);
  const profile = body?.data;
  if (typeof profile?.id !== 'string' || !xId.test(profile.id) || profile.username?.toLowerCase() !== handle.toLowerCase()) {
    throw new Error('X did not return this account. Check the profile link and try again.');
  }
  if (profile.protected) throw new Error('This account has a protected timeline. Use a public X account.');
  return profile;
}

export async function fetchAccountPosts(token, { accountId, size, nextToken, beforeId, endTime, includeReplies, fields, strict, allowFieldErrors }, fetchImpl = fetch) {
  const url = new URL(`https://api.x.com/2/users/${encodeURIComponent(accountId)}/tweets`);
  url.search = new URLSearchParams({
    max_results: String(size), exclude: includeReplies ? 'retweets' : 'retweets,replies',
    'tweet.fields': fields ?? `${hookPostFields},conversation_id,in_reply_to_user_id,entities,lang`,
  });
  if (beforeId) url.searchParams.set('until_id', beforeId);
  else if (endTime) url.searchParams.set('end_time', endTime);
  if (nextToken) url.searchParams.set('pagination_token', nextToken);
  const body = await xJson(url, token, 'account timeline', fetchImpl);
  const posts = body?.data ?? [];
  const next = body?.meta?.next_token;
  const errors = body?.errors ?? [];
  const allowedFieldErrors = allowFieldErrors && errors.every(error =>
    error.type === 'https://api.x.com/2/problems/field-hydration-failure');
  if (!Array.isArray(posts) || posts.length > size || body?.meta?.result_count !== posts.length
    || (next !== undefined && (typeof next !== 'string' || !next || next === nextToken))
    || (errors.length && ((!allowedFieldErrors && strict) || !posts.length))) throw new Error('X returned an incomplete timeline page.');
  return { posts, nextToken: next };
}

const imageHost = 'https://pbs.twimg.com/';

// The owner's own bookmarks, newest first. X bills these as Owned Reads.
export async function fetchBookmarks(token, { userId, size = 30, nextToken }, fetchImpl = fetch) {
  const url = new URL(`https://api.x.com/2/users/${encodeURIComponent(userId)}/bookmarks`);
  url.search = new URLSearchParams({
    max_results: String(size), expansions: 'author_id,attachments.media_keys',
    'tweet.fields': 'author_id,created_at,note_tweet,attachments,article',
    'user.fields': 'username,name', 'media.fields': 'type,url,preview_image_url',
  });
  if (nextToken) url.searchParams.set('pagination_token', nextToken);
  // served: X answered (or may have, on a timeout) and may have billed, though the page got nothing it can use.
  const served = (error) => Object.assign(error, { served: true });
  let body;
  try { body = await xJson(url, token, 'bookmarks', fetchImpl); }
  catch (error) { throw error instanceof SyntaxError || error?.name === 'TimeoutError' ? served(error) : error; }
  const posts = body?.data ?? [];
  const next = body?.meta?.next_token;
  if (!Array.isArray(posts) || posts.length > size || body?.meta?.result_count !== posts.length
    || !posts.every(post => typeof post?.id === 'string' && xId.test(post.id) && typeof post.text === 'string')
    || new Set(posts.map(post => post.id)).size !== posts.length
    || (next !== undefined && (typeof next !== 'string' || !next || next === nextToken))) {
    throw served(new Error('X returned an incomplete bookmarks response.'));
  }
  const list = (value) => Array.isArray(value) ? value : [];
  const users = new Map(list(body.includes?.users).filter(user => typeof user?.id === 'string').map(user => [user.id, user]));
  const media = new Map(list(body.includes?.media).map(item => [item?.media_key, item?.url ?? item?.preview_image_url]));
  const text = (value) => typeof value === 'string' && value ? value : null;
  return {
    posts: posts.map((post) => {
      const author = users.get(post.author_id);
      const image = list(post.attachments?.media_keys).map(key => media.get(key)).find(link => typeof link === 'string' && link.startsWith(imageHost));
      return {
        id: post.id, authorId: text(post.author_id), username: /^\w{1,15}$/.test(author?.username ?? '') ? author.username : null, name: text(author?.name),
        text: text(post.article?.title) ?? text(post.note_tweet?.text) ?? post.text,
        createdAt: text(post.created_at), imageUrl: image ?? null,
      };
    }),
    users: users.size,
    nextToken: next,
  };
}
