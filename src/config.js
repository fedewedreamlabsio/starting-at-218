export function integer(value, label, fallback, min, max) {
  const number = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) throw new Error(`${label} must be ${min}–${max}`);
  return number;
}

export const dbPath = process.env.INTRO_DB_PATH || 'data/intros.sqlite';

// Today's ceiling for everything the tools spend on X, in mills (thousandths of a dollar).
export function dailyBudget() {
  const value = process.env.X_DAILY_BUDGET_USD === undefined ? 2 : Number(process.env.X_DAILY_BUDGET_USD);
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error('X_DAILY_BUDGET_USD must be 0–100.');
  return Math.round(value * 1000);
}

export function scannerCredentials() {
  const token = process.env.X_BEARER_TOKEN;
  if (!token) throw new Error('Set X_BEARER_TOKEN before starting the scanner.');
  const selfId = process.env.X_SELF_USER_ID || undefined;
  if (selfId && !/^\d{1,20}$/.test(selfId)) throw new Error('X_SELF_USER_ID must be an X user ID.');
  return { token, selfId };
}
