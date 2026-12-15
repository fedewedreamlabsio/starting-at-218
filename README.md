# Starting at 218

**Day 1 · Intro Scout** finds builders introducing themselves on X and puts their posts in a local review queue. You choose who to talk to and write the replies yourself.

**[Download Intro Scout for Day 1 (ZIP)](https://github.com/fedewedreamlabsio/starting-at-218/releases/download/v0.2.0/starting-at-218-day-01.zip)** · [Setup](#start-on-your-computer) · [API costs](#what-one-search-costs)

This is the panel I use to grow on X. Each release adds a tool to this repo. The code is free to download. Live searches use **your own paid X API access**. Your keys and queue stay on your computer.

[My first week](https://x.com/federicojan_/status/2132064709163573348) · [The $66 mistake](https://x.com/federicojan_/status/2132068370329579990) · [How Intro Scout works](01-intro-scout/)

## 01 · Intro Scout

I once replied to 14 people with the same line. Now I read the queue first. On one morning I skipped 34 of the last 50 people in it. The question I ask is simple. **Could I send this reply to the next person without changing a word?**

The scanner looks for introductions and invitations to connect. Switch to **Replies** to review people responding directly to a specific post. Use **Focus view** to read one post at a time. Press **J** for the next post and **K** for the previous one. **Skip** and **Done** only update your local queue. Neither sends a message or follows anyone.

### Start on your computer

Install [Node.js](https://nodejs.org/) 24 or newer. No npm dependencies are required.

**Using the ZIP?** Extract it and open a terminal in the folder containing `package.json`. Run `npm start` to see the panel before adding a token.

**Using Git?** Run these commands in a terminal.

```sh
git clone https://github.com/fedewedreamlabsio/starting-at-218.git
cd starting-at-218
npm start
```

Open [the panel](http://127.0.0.1:4330/). The queue starts empty. You can also run `npm test` without an account. Neither action runs a search.

1. Get the bearer token for your own app from the [X Developer Console](https://console.x.com/). You need access to Recent Search and credits for paid use. Check your account's spending settings before scanning.
2. Stop the server with Ctrl+C. If you don't have a `.env` file, run `cp -n .env.example .env` on macOS or Linux, or `Copy-Item .env.example .env` in Windows PowerShell. Set `X_BEARER_TOKEN` in your local `.env`. Optionally add your numeric `X_SELF_USER_ID` to exclude yourself. Restart with `npm start`.
3. Press **Scan verified** once. Check how many posts came back, how many were filtered and who reached the queue. For broader discovery open **All candidates** and use **Scan all**. That is a separate paid search.
4. Open **Original post** for context. Leave an entry pending while you think. **Done** means reviewed. It is not a count of conversations. Decisions persist across restarts.

### What one search costs

An introduction scan asks for up to 25 posts from each of two searches. A thread scan can read two pages of 25. At [X's listed rate](https://docs.x.com/x-api/getting-started/pricing) of $0.005 per post, either button is an estimated **$0.25 at most**. Three full scans are about $0.75. The meter counts every post returned, even if you skip it or a filter rejects it. X usually deduplicates reads of the same post within a UTC day, so the estimate can be higher than your bill. Checking your queue uses no X API reads.

The local scout budget defaults to **$2 per UTC day**. Set `X_DAILY_BUDGET_USD=0` to block scout reads. The meter reserves capacity before a search and keeps the reservation if a response is lost. It's an estimate for this installation. Other apps, other copies and price changes can affect your actual bill. Check the Developer Console. There is no scheduled introduction scan.

### Keep the same history

Stop the server, run `git pull --ff-only` in this folder, then `npm start`. Keep `.env` and `data/` local. If moving to a fresh download, stop the old server before copying those two items. Your review history lives in `data/intros.sqlite`. Back it up privately. Never post that file or your credentials. This service listens only on 127.0.0.1.

The old v0.1 HTML exercise has no worker. Start here for the scanner.

Built by [Federico Jan](https://x.com/federicojan_).
