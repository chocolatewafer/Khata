import type { Account, Investor, Tx } from '../db';

/** An investor's slice. `pct` is out of all shares, including ones nobody holds yet. */
export function ownership(investors: Pick<Investor, 'id' | 'shares'>[], totalShares: number) {
  const held = investors.reduce((s, i) => s + (i.shares || 0), 0);
  // if more is handed out than exists, the total is whatever has been handed out
  const total = Math.max(totalShares || 0, held);
  const pct = new Map(investors.map((i) => [i.id, total ? ((i.shares || 0) / total) * 100 : 0]));
  return { held, total, free: Math.max(0, total - held), over: held > (totalShares || 0), pct };
}

/** What an investor has put in and been paid back. */
export function investorMoney(id: number, txs: Tx[]) {
  let invested = 0;
  let paid = 0;
  for (const t of txs) {
    if (t.investorId !== id) continue;
    if (t.type === 'invest') invested += t.amount;
    else if (t.type === 'payout') paid += t.amount;
  }
  return { invested, paid };
}

/** Income minus expense, ever. Investor money and transfers aren't profit. */
export const profit = (txs: Tx[]) => txs.reduce((s, t) => (t.type === 'income' ? s + t.amount : t.type === 'expense' ? s - t.amount : s), 0);

/** What a transaction does to one account (or to all of them together): above zero is a credit, below a debit. */
export function effect(t: Tx, accountId?: number) {
  if (t.type === 'transfer') {
    if (accountId == null) return 0;
    return (t.toAccountId === accountId ? t.amount : 0) - (t.accountId === accountId ? t.amount : 0);
  }
  if (accountId != null && t.accountId !== accountId) return 0;
  return t.type === 'income' || t.type === 'invest' ? t.amount : -t.amount;
}

export interface LedgerRow {
  t: Tx;
  debit: number;
  credit: number;
  balance: number;
}

/** A bank-style statement, oldest first: debit is money out, credit is money in, with the balance after each line. */
export function statement(txs: Tx[], accounts: Account[], opts: { accountId?: number; start: string; end: string }) {
  const { accountId, start, end } = opts;
  const round = (n: number) => Math.round(n * 100) / 100;
  let balance = accounts.filter((a) => accountId == null || a.id === accountId).reduce((s, a) => s + (a.opening || 0), 0);
  const rows: LedgerRow[] = [];
  let debit = 0;
  let credit = 0;
  let opening = balance;
  for (const t of [...txs].sort((a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1))) {
    if (t.date > end) break;
    const e = effect(t, accountId);
    if (!e) continue;
    balance = round(balance + e);
    if (t.date < start) {
      opening = balance;
      continue;
    }
    if (e > 0) credit += e;
    else debit -= e;
    rows.push({ t, debit: e < 0 ? -e : 0, credit: e > 0 ? e : 0, balance });
  }
  return { opening, rows, debit: round(debit), credit: round(credit), closing: balance };
}
