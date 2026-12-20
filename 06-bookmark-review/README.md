# Day 6 · Bookmark Review + Chart Studio

[All six days](../README.md) · [Open Bookmarks](http://127.0.0.1:4330/bookmarks) · [Open Chart Studio](http://127.0.0.1:4330/charts/)

Pick one post you saved. What will you do with it? If it gave you an idea for a chart, you can make it here.

## Bookmark Review

1. Follow [Activity's account setup](../02-activity-tracker/#connect-your-account) through the OAuth settings. Leave `ACTIVITY_ENABLED=false` if you only want bookmarks. Use the same account that owns the developer app.
2. Run `npm run connect -- --bookmarks` and approve `bookmark.read` along with the basic read and renewal permissions. If you connected Activity before, this updates the sign-in for that same account. Restart with `npm start`.
3. In **Bookmarks**, check the estimate before pressing **Refresh** or **Pull 30 more**. Each press requests one page of up to 30. The estimate is **up to $0.33 per page** assuming 30 eligible owned reads and 30 author lookups. [Check eligibility and pricing](https://docs.x.com/x-api/getting-started/pricing) for your app.
4. Write a takeaway, add a label and mark the post **Used** or **Let go**. These decisions only change your local board. Your bookmarks on X stay in place.

## Chart Studio

Run `npm start` and open [Chart Studio](http://127.0.0.1:4330/charts/). Editing, saving and exporting work without an X account or API credits.

1. Open the [starter map](../charts/starter.json) in the editor and select **Edit chart**. Click an entry to move or rename it. Use an icon or add a small picture from your computer. Each map holds 8–40 entries.
2. Change the headline, axes, caption and handle. Check **Phone size**. Under **Save a new edition**, uncheck the sample watermark when your chart is ready. Save a new filename to keep the original intact.
3. Download a PNG for X, an SVG or an editable JSON file. Your own maps stay in `charts/`. Publish manually.
4. If you already track Activity, saved captions or a post ID can match a chart to its 3-hour and 24-hour readings. Tracking is optional and uses paid reads when enabled. Missed checkpoints stay blank.

![Chart Studio with the sample map](chart-studio.png)
