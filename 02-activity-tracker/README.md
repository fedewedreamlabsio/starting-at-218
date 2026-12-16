# Activity Tracker

[Back to the panel](../README.md) · [Setup](#connect-your-account) · [Costs](#what-it-costs)

I wanted to know whether a new introduction was worth repeating. One version was ahead at six hours. At 24 hours, the other one had more views. Activity lets you make that comparison while both posts have had the same amount of time.

## Try it on your next post

1. Decide what would make the post worth repeating. For example, “If I get 10 replies in 24 hours, I’ll try this format again.”
2. [Connect your account](#connect-your-account) and enable tracking before you post. Keep the computer awake and the server running.
3. Open [Activity](http://127.0.0.1:4330/activity) and click the post. **At the same age** compares its 1, 6, 24 and 48 hour totals with up to ten earlier items of the same kind. A new install needs time to build that history.
4. Check the number you picked. Reply counts can include your own replies. Impressions include all viewers and differ from the verified impressions shown in X Rewards.

## Connect your account

Use [Node.js](https://nodejs.org/) 24 or newer. Run commands in the folder with `package.json`. Stop the server with Ctrl+C before changing settings.

1. If this is a fresh install, create `.env` with `cp -n .env.example .env` on macOS or Linux. In PowerShell, use `if (!(Test-Path .env)) { Copy-Item .env.example .env }`. **Upgrading from Day 1?** Keep `.env` and `data/`. Add the missing settings below to your existing file.
2. In your own [X developer app](https://console.x.com/), turn on OAuth 2.0 user authentication and register `http://127.0.0.1:4331/callback` exactly. Use the same X account that owns the developer app. Set your spending limit before enabling paid reads.
3. Fill in these settings in `.env`. Use your numeric X account ID for `X_SELF_USER_ID`. The developer app ID and your @handle are different identifiers. A confidential client needs its client secret. A public client leaves that setting empty.

```dotenv
X_SELF_USER_ID=
X_CLIENT_ID=
X_CLIENT_SECRET=
X_REDIRECT_URI=http://127.0.0.1:4331/callback
ACTIVITY_ENABLED=false
```

4. Run `npm run connect`. Open the link it prints, check the account and approve read access. The panel asks for `tweet.read`, `users.read` and `offline.access` on first connection. Return to the terminal to confirm the sign-in was saved. Keep your credentials and the entire `data/` folder private.
5. When you’re ready to pay for reads, change `ACTIVITY_ENABLED` to `true` and run `npm start`. Open [Activity](http://127.0.0.1:4330/activity) and check **Last reading** and **Next check**. To stop tracking, stop the server. To use the panel without background reads, set `ACTIVITY_ENABLED=false` and restart.

You can leave `X_BEARER_TOKEN` empty if you only want Activity. That token is for Intro Scout. The [X authentication guide](https://docs.x.com/fundamentals/developer-apps) explains each credential.

## What it costs

The tracker checks your latest 30 posts and articles every ten minutes while enabled. It keeps following displaced posts for up to 48 hours from their first observation. Posting more often can increase the cost.

| Read | Estimate |
| --- | --- |
| 30 eligible posts from your own timeline | $0.03 for 30 new reads |
| 10 older posts looked up by ID | $0.05 for 10 new reads |
| Manual account snapshot | Up to $0.30 for 300 or $3.20 for 3,200 eligible reads |

The meter estimates $0.001 per qualifying owned read and $0.005 per general post read. X generally deduplicates reads of the same resource within a UTC day. Actual charges vary. [See X’s pricing and eligibility rules](https://docs.x.com/x-api/getting-started/pricing).

**The local Intro Scout allowance does not cap automatic tracking.** The panel records that estimate after collection. Set a limit on the developer account and check actual charges in the [X Developer Console](https://console.x.com/).

## Reading gaps and snapshots

A checkpoint needs a reading in the ten minutes following that post age. A dash means the measurement is missing. An asterisk marks partial coverage. Restart the server after a reboot. The next reading restores current totals, but earlier gaps remain.

**Account snapshot** is a separate manual refresh that includes replies. Its timestamp can be older than the tracker’s. It cannot fill in historical checkpoints.

If Activity stays empty, check the server is running, tracking is enabled and the signed-in user matches `X_SELF_USER_ID`. If X rejected the callback, check the protocol, address, port and path against the registered URL. Run `npm run connect` again if the saved sign-in has expired.
