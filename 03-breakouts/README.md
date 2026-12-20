# Day 3 · Breakouts for X

[All six days](../README.md) · [Install in Chrome](https://chromewebstore.google.com/detail/breakouts-for-x/ngogebkjlpplflajpbmcfknkpanjpjja) · [Extension source](../extension/) · [Privacy](../extension/privacy.html)

Would you stop for 84,300 views or 46,800? I check what each creator usually gets first.

1. Install Breakouts for X in desktop Chrome 116 or newer. Pin it, open [X](https://x.com/home), reload the tab and choose **Enable Breakouts** in the side panel.
2. Scroll **For You** or an X **List**. Amber compares hourly pace with other posts in that feed. Green compares views with that creator’s usual views. Open a flag to see the comparison.
3. Try **Early**. The default filters show flagged posts under two hours old with at most 25 replies. Change those limits to suit you.
4. Use **Compare** to gather a creator’s history. The calculation uses the median of 5–20 other eligible posts between 2 and 90 days old. Very new accounts may have too little history. Pause when you're done.

The extension works with posts already loaded in Chrome. It needs no X API key or Node server. Saved posts, comparisons and settings live in this Chrome profile, separately from the panel database.

## Load the source instead

The [extension folder](../extension/) includes version 0.5.7. In `chrome://extensions` turn on Developer mode, select **Load unpacked** and choose that folder. Only run one copy. For updates, keep the same folder path and use **Reload** in Chrome, then refresh X. Removing the extension can delete local saves.
