# Day 1 · Intro Scout + Replies

[Install the panel from the repo root](../README.md). Run it from that folder. There is one database for the series.

## Start with one conversation

1. Set the [app bearer token](../README.md#connect-only-what-you-use), restart and open [Intro Scout](http://127.0.0.1:4330/).
2. Press **Scan verified** once. Check who made it through the filters. **All candidates** has its own paid **Scan all** button.
3. Open **Original post** to read the conversation. **Skip** and **Done** record local decisions. You still write any reply yourself. Use focus view and press **J** or **K** to move between posts.
4. To find people who responded to one post, open [Replies](http://127.0.0.1:4330/replies) and paste its X URL. Opening a saved thread is free. Scanning for replies makes a new paid request.

## What I actually do

I start with **Scan verified**, then read a handful of cards. If someone wants introductions in a city where I know nobody, I skip them. When a founder mentions finding clients for freelancers, I have a question. How do you know which company needs somebody *this week*? I open the original, read the thread and decide whether to reply on X.

## The two searches

- Introductions combine first-person phrases and builder roles. [The actual queries and filters](../src/x.js) are short enough to change. Edit both the search terms and the local checks together if you change niches.
- Invitations get their own 25-post allowance so a busy stream of introductions can't crowd them out. “Let's connect with other builders” can qualify. “Let's connect your wallet” doesn't qualify as an invitation.
- **Replies** takes a post URL and searches for direct replies. Each account gets one place per thread. Closing an account removes it from pending review across the queues.

[The scanner](../src/worker.js) starts with approximately the last hour for introductions. It saves separate search positions for verified and broader searches. A busy search can have more results than a single press reads. Searches are bounded and can miss posts. [SQLite](../src/store.js) deduplicates by author ID. The verified label reflects the search that found the author.

Opening an empty queue is free. Live searches require your own X API bearer token. At [X's published post-read rate](https://docs.x.com/x-api/getting-started/pricing), a scan of 50 posts is estimated at $0.25. [The budget code](../src/spend.js) counts reads before filtering.

Run `npm test` to exercise the scanner without a token. `npm run queue` lists pending candidates locally. `npm run scan` prints an estimate and stops. A 401 or 403 calls for checking your app token and access. A 429 means wait before retrying. One empty search window can be normal.
