# Day 4 · Hook Scout

[Install the panel](../README.md#start-on-your-computer) · [Open Hook Scout](http://127.0.0.1:4330/hooks) · [How openings are matched](../src/hook-patterns.js)

A question gets four times the views. Did the opening work, or did one post carry the whole group?

1. Start the panel once to create `data/`. Set the [app bearer token](../README.md#connect-only-what-you-use) and restart. Copy [hook-cohort.example.json](../hook-cohort.example.json) to `data/hook-cohort.json`.
2. Replace the example with accounts you want to study. Use each numeric user ID as a quoted string and the matching username without @. The supported `listIds` are `builders`, `seo` and `hyperscalers`. They select local groups. Include several authors in a group.
3. Reload Hook Scout, pick that group and check the account count. **Scan cohort** requests at most 25 posts per click, estimated up to **$0.13**. It samples English posts over a rolling seven days and skips replies and reposts.
4. Scan again when the posts are 24–30 hours old. Due measurements get priority. Every scan is manual. Use **Save** to keep an opening in **Saved**.

## How to read the results

The baseline is the median of 5–20 earlier posts by the same author in the same format, measured at 24–30 hours. A breakout needs 5× the baseline and at least 2,000 views. Rankings need 10 scored posts from at least three authors and breakouts from two. Expect an empty ranking at first.

**Remove the biggest question** compares each author’s question openings with their other posts. It drops the highest-view question and recalculates the median. This check uses all saved day-one measurements and needs two questions and one other post. Check the topics and media before crediting the hook.
