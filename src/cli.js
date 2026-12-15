import { dailyBudget, dbPath, integer, scannerCredentials } from './config.js';
import { openSpendStore, price, rates, readLimit } from './spend.js';
import { closeCandidate, openStore, pendingCandidates } from './store.js';
import { maxScanReads, scan } from './worker.js';
import { actionLinks, fetchSearchPage } from './x.js';

const [command, argument] = process.argv.slice(2);

async function main() {
  if (command === 'watch') throw new Error('Timed scans were removed to keep X costs low. Use the Scan button on the review page, or npm run scan -- --approve.');
  if (!['scan', 'queue', 'done', 'skip'].includes(command)) throw new Error('Use npm run scan or npm run queue.');
  if (command === 'scan' && !process.argv.includes('--approve')) {
    process.exitCode = 2;
    return console.error(`This scan reads up to ${maxScanReads} posts and costs up to ${price(maxScanReads * rates.post)}. Tell the user the price. Run it again with --approve only after they agree.`);
  }
  const db = openStore(dbPath);
  try {
    if (command === 'queue') {
      const limit = integer(argument, 'Queue limit', 25, 1, 100);
      const rows = pendingCandidates(db, limit);
      if (!rows.length) console.log('The review queue is empty.');
      for (const row of rows) {
        const urls = actionLinks(row.author_id, row.post_id);
        const text = row.text.replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '');
        console.log(`${row.post_id}   ${row.created_at}\n${text}\nPost   ${urls.original}\nFollow ${urls.follow}\nReply  ${urls.reply}\n`);
      }
      return;
    }

    if (command === 'done' || command === 'skip') {
      if (!/^\d{1,20}$/.test(argument ?? '')) throw new Error('Supply the post ID shown in npm run queue.');
      if (!closeCandidate(db, argument, command === 'done' ? 'done' : 'skipped')) throw new Error('That post is no longer in the pending queue.');
      console.log(`Updated ${argument}.`);
      return;
    }

    const { token, selfId } = scannerCredentials();
    openSpendStore(db);
    const settings = { dailyLimit: readLimit(db, dailyBudget()), selfId, verifiedOnly: process.env.X_VERIFIED_ONLY === 'true' };
    const outcome = await scan(db, (window, size) => fetchSearchPage(token, window, size), settings);
    console.log(JSON.stringify({ at: new Date().toISOString(), ...outcome }));
  } finally {
    db.close();
  }
}

await main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
