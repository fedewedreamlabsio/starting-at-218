# Starting at 218

**Day 2 · Activity Tracker** compares your X posts at 1, 6, 24 and 48 hours. See how each one did against your earlier posts at the same age. Day 1’s Intro Scout and your queue stay in the same panel.

**[Download the Day 2 panel (ZIP)](https://github.com/fedewedreamlabsio/starting-at-218/releases/download/v0.3.0/starting-at-218-day-02.zip)** · [Set up Activity](02-activity-tracker/) · [Use Intro Scout](01-intro-scout/)

**Already using Day 1?** Stop the server, run `git pull --ff-only` in the repo if you used Git, then `npm start`. ZIP users can [move their saved history](#keep-the-same-history). Keep the existing `.env` and `data/`. Add the new Activity settings from `.env.example` when you’re ready to connect.

**New here?** Install [Node.js](https://nodejs.org/) 24 or newer. Extract the ZIP, open a terminal in the folder containing `package.json` and run `npm start`. Open [Activity](http://127.0.0.1:4330/activity) or [Intro Scout](http://127.0.0.1:4330/). [Git instructions](#start-on-your-computer) are below.

The code is free. A fresh install and `npm test` use no X API reads. **Activity tracking is off by default.** Enabling it makes paid X requests every ten minutes while the server runs. [Check costs before connecting](02-activity-tracker/#what-it-costs).

[My first week](https://x.com/federicojan_/status/2132064709163573348) · [The $66 mistake](https://x.com/federicojan_/status/2132068370329579990)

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

## 02 · Activity Tracker

Open [Activity](http://127.0.0.1:4330/activity) to track your latest 30 posts and articles. Choose one to compare its impressions, replies, likes and bookmarks with up to ten earlier items of the same kind at 1, 6, 24 and 48 hours.

[Connect your X account and check the costs](02-activity-tracker/). Activity uses your own OAuth sign-in. Intro Scout uses an app bearer token. You can use either tool on its own.

Tracking is off by default. When you enable it, the panel makes paid reads every ten minutes. **Set a spending limit in the X Developer Console first.** Automatic tracking can exceed the local Scout allowance. Leave the server running for the checkpoints you want to measure. A missed reading stays blank.

Built by [Federico Jan](https://x.com/federicojan_).
