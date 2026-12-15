// Money is counted in mills (thousandths of a dollar) so the sums stay exact.
// Rates: https://docs.x.com/x-api/getting-started/pricing, read 9 Dec 2026.
export const rates = { post: 5, owned: 1, user: 10 };

const utcDay = (now) => new Date(now).toISOString().slice(0, 10);
const dollars = new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' });
export const price = (mills) => dollars.format((Math.ceil(mills / 10 - 1e-9) || 0) / 100);

export function openSpendStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS x_spend (
      day TEXT NOT NULL, tool TEXT NOT NULL, kind TEXT NOT NULL, resources INTEGER NOT NULL,
      PRIMARY KEY (day, tool, kind)
    );
    CREATE TABLE IF NOT EXISTS x_budget_extra (day TEXT PRIMARY KEY, mills INTEGER NOT NULL);
  `);
}

// For calls outside the scouts' read reservations: tracker, snapshot, profile lookups, research.
export function recordSpend(db, tool, kind, resources, now = Date.now()) {
  if (!Object.hasOwn(rates, kind)) throw new Error('Unknown X resource kind: ' + kind);
  if (!(resources > 0)) return;
  db.prepare(`INSERT INTO x_spend VALUES (?, ?, ?, ?)
    ON CONFLICT(day, tool, kind) DO UPDATE SET resources = resources + excluded.resources`).run(utcDay(now), tool, kind, resources);
}

const rateCase = `CASE kind ${Object.entries(rates).map(([kind, rate]) => `WHEN '${kind}' THEN ${rate}`).join(' ')} END`;

function otherSpend(db, prefix) {
  return db.prepare(`SELECT COALESCE(SUM(resources * ${rateCase}), 0) AS mills FROM x_spend WHERE day LIKE ?`).get(prefix + '%').mills;
}

function scoutSpend(db, prefix) {
  return db.prepare('SELECT COALESCE(SUM(reserved), 0) AS reads FROM budget WHERE day LIKE ?').get(prefix + '%').reads * rates.post;
}

function budgetFor(db, base, day) {
  return base + (db.prepare('SELECT mills FROM x_budget_extra WHERE day = ?').get(day)?.mills ?? 0);
}

export function addBudget(db, day, mills) {
  db.prepare('INSERT INTO x_budget_extra VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET mills = mills + excluded.mills').run(day, mills);
}

// The scouts reserve post reads against this limit, so it is what the dollar budget still buys them.
export function readLimit(db, base) {
  return (day) => Math.max(0, Math.floor((budgetFor(db, base, day) - otherSpend(db, day)) / rates.post));
}

export function spendSummary(db, base, now = Date.now()) {
  const day = utcDay(now);
  const today = scoutSpend(db, day) + otherSpend(db, day);
  const month = scoutSpend(db, day.slice(0, 7)) + otherSpend(db, day.slice(0, 7));
  const budget = budgetFor(db, base, day);
  return { today, month, budget, left: Math.max(0, budget - today) };
}

export function canSpend(db, base, mills, now = Date.now()) {
  return spendSummary(db, base, now).left >= mills;
}
