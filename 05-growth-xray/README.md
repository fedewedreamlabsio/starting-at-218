# Day 5 · Account Audit + Growth X-ray

[Install the panel](../README.md#start-on-your-computer) · [Open Account Audit](http://127.0.0.1:4330/reverse) · [Open Growth X-ray](http://127.0.0.1:4330/growth)

What would your average post look like if you hid the biggest one?

1. Set the [app bearer token](../README.md#connect-only-what-you-use) and restart the panel.
2. In **Account audit**, enter a handle or profile URL. Start with **100 reads** and leave replies unchecked. **Collect timeline** costs an estimated **$0.51** at most for that depth, including the profile lookup. Larger collections cost more. A paused collection can resume from its last page.
3. Open **Growth X-ray** and choose the saved audit. You need at least ten eligible posts. Compare the average and median before and after removing the biggest post. If only the average moves, a single post explains much of the difference.
4. Switch from **Originals** to **Include quotes** to see how quoting changes the picture. The chart follows publication order. The audit contains the view counts observed when you collected it.

Reopening or comparing a saved audit is local. [The analysis](../src/growth.js) skips replies, posts without views and posts with at least 100,000 views and fewer than one like per 5,000 views.

## Export a deck

From the same folder, replace `accountname` with the audited account and `@yourhandle` with your own. The deck includes quotes. Edit the JSON before rendering.

```sh
npm run xray -- growth accountname --handle @yourhandle
npm run xray -- render carousels/growth-xray-accountname.json
```

The renderer writes one HTML file per slide and can export PNGs using local Chrome. Set `CHROME_PATH` for another installation. Check the wording and figures before sharing.
