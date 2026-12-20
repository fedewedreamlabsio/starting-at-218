# Starting at 218

I started with 218 followers on X. These are the tools I use to find people, study posts and decide what to try next. You write the replies and publish the posts yourself.

**[Download all six days (ZIP)](https://github.com/fedewedreamlabsio/starting-at-218/releases/download/v0.7.0/starting-at-218-day-06.zip)** · [Install](#start-on-your-computer) · [Update](#keep-the-same-history) · [API costs](#what-it-costs)

Try [Chart Studio](06-bookmark-review/#chart-studio) first. Change a label and export your first chart without signing in. If you only want [Breakouts for X](https://chromewebstore.google.com/detail/breakouts-for-x/ngogebkjlpplflajpbmcfknkpanjpjja), install it directly in Chrome.

| Day | Tool and guide | What I use it for | Estimated X API cost |
| --- | --- | --- | --- |
| 01 | [Intro Scout + Replies](01-intro-scout/) | Who should I talk to today? | Up to $0.25 per scan |
| 02 | [Activity Tracker](02-activity-tracker/) | Which post won at 6 hours? What about 24? | Optional paid tracking every 10 minutes |
| 03 | [Breakouts for X](03-breakouts/) | Is this post taking off for this creator? | No X API key |
| 04 | [Hook Scout](04-hook-scout/) | Which openings keep beating the writer’s usual views? | Up to $0.13 per scan |
| 05 | [Account Audit + Growth X-ray](05-growth-xray/) | What happens if I remove the biggest post? | Up to $0.51 for 100 posts and a profile |
| 06 | [Bookmark Review + Chart Studio](06-bookmark-review/) | What can I make from the posts I saved? | Up to $0.33 per pull. Charts work offline |

![Chart Studio with the included sample and the complete tool menu](06-bookmark-review/chart-studio.png)

## Start on your computer

Install [Node.js 24 or newer](https://nodejs.org/). No npm dependencies are required. If you downloaded the ZIP, extract it, open a terminal in the folder containing `package.json` and run `npm start`. Or use Git.

```sh
git clone https://github.com/fedewedreamlabsio/starting-at-218.git
cd starting-at-218
npm start
```

Open [the panel](http://127.0.0.1:4330/) and press **⌘ K** or **Ctrl K** to find a tool. A fresh install starts empty. You can run `npm test` without an account. Starting a fresh copy and running tests use no X API credits.

### Connect only what you use

1. Stop the panel with Ctrl+C. If you need X API access, copy `.env.example` to `.env` once. On macOS or Linux use `cp -n .env.example .env`. In PowerShell use `if (!(Test-Path .env)) { Copy-Item .env.example .env }`.
2. **Intro Scout, Replies, Hook Scout and Account Audit** use the app bearer token from [your X Developer Console](https://console.x.com/). Put it in `X_BEARER_TOKEN`. Search requires Recent Search access. The numeric `X_SELF_USER_ID` lets Intro Scout skip your own posts.
3. **Activity and Bookmarks** use your account sign-in. Follow [the OAuth setup](02-activity-tracker/#connect-your-account). For bookmark access use `npm run connect -- --bookmarks`. You can leave tracking off.
4. Restart with `npm start`. Keep your credentials and the entire `data/` folder private. The panel listens on this computer only.

## What it costs

The code is free. The prices above are local estimates based on [X's rates](https://docs.x.com/x-api/getting-started/pricing). A standard post read is $0.005, an eligible owned read is $0.001 and a user lookup is $0.01. Prices, eligibility and duplicate reads can affect the final bill. Opening saved reports needs no new API reads.

**Activity starts off.** Enabling it makes paid reads every ten minutes while the panel runs. [Check recurring costs and snapshots](02-activity-tracker/#what-it-costs). The shared local allowance defaults to $2 per UTC day. Set `X_DAILY_BUDGET_USD=0` to block manual scans. **Automatic tracking can exceed this allowance.** Set a spending limit in the Developer Console before connecting.

## Keep the same history

Stop the old server before updating. Back up `.env`, `data/`, and any personal `charts/` or `carousels/` files privately.

- **Git** — run `git pull --ff-only` in your existing checkout. Keep your settings. Add missing fields from `.env.example` only if needed.
- **ZIP** — extract to a fresh folder. Copy your previous `.env` and `data/` into it, along with your own charts and decks. Keep the new starter chart. Start only one copy.
- **Chrome** — keep the same extension installed so its browser storage stays in place. See the [extension guide](03-breakouts/).

Run `npm start`. Your queue decisions, Activity history and sign-in stay in the same local files. An existing `ACTIVITY_ENABLED=true` setting resumes paid tracking when you restart. The v0.1 browser exercise had no database to move.

[My first week](https://x.com/federicojan_/status/2132064709163573348) · [The $66 mistake](https://x.com/federicojan_/status/2132068370329579990) · Built by [Federico Jan](https://x.com/federicojan_).
