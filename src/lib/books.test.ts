import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });

const { dbFor } = await import('../db');
const { balances, bookFor, ingest, processRecurring, resolve, totals } = await import('./automation');
const { effect, investorMoney, ownership, profit, statement } = await import('./company');
const { getSettings, setSettings, toISO } = await import('./format');
const { parseSms, parseStatement } = await import('./parse');
const { capturedToParsed, isEcho } = await import('./capture');
const { switchBook } = await import('./book');
type Tx = import('../db').Tx;

const personal = dbFor('personal');
const company = dbFor('company');
const tx = (o: Partial<Tx>): Tx => ({ id: 1, type: 'expense', amount: 100, name: 'x', date: '2026-12-01', accountId: 1, tagIds: [], source: 'manual', ...o });

beforeEach(async () => {
  switchBook('personal');
  for (const d of [personal, company]) {
    await d.txs.clear();
    await d.recurring.clear();
    await d.accounts.toCollection().modify((a) => void delete a.last4);
  }
  setSettings({ book: 'personal', company: undefined, shelf: undefined, lastAccountId: undefined });
});

describe('two books', () => {
  it('seeds each one with its own accounts and categories', async () => {
    expect((await personal.accounts.toArray()).map((a) => a.name)).toEqual(['Cash', 'Bank']);
    expect((await company.accounts.toArray()).map((a) => a.name)).toEqual(['Company bank', 'Petty cash']);
    expect((await company.categories.toArray()).some((c) => c.name === 'Salaries')).toBe(true);
  });

  it('keeps the last used account per book', () => {
    setSettings({ lastAccountId: 2 });
    switchBook('company');
    expect(getSettings().lastAccountId).toBeUndefined();
    setSettings({ lastAccountId: 7 });
    switchBook('personal');
    expect(getSettings().lastAccountId).toBe(2);
    switchBook('company');
    expect(getSettings().lastAccountId).toBe(7);
  });

  it('sends an alert to the company only when it names a company account', async () => {
    const work = parseSms('Rs.900.00 debited from A/c **4455 on 01-12-26 to VPA shop@icici')!;
    const other = parseSms('Rs.900.00 debited from A/c **1234 on 01-12-26 to VPA shop@icici')!;
    expect(await bookFor([work, other])).toEqual(['personal', 'personal']); // no company yet
    setSettings({ company: { name: 'Acme', totalShares: 100 } });
    await company.accounts.update(1, { last4: '4455' });
    expect(await bookFor([work, other])).toEqual(['company', 'personal']);
  });

  it('posts due recurring items in both books', async () => {
    const today = toISO(new Date());
    const r = { name: 'Rent', amount: 10, type: 'expense' as const, accountId: 1, cycle: 'monthly' as const, nextDate: today, subscription: false, active: true };
    await personal.recurring.add(r);
    await company.recurring.add(r);
    setSettings({ company: { name: 'Acme', totalShares: 100 } });
    expect(await processRecurring()).toBe(2);
    expect(await company.txs.count()).toBe(1);
  });
});

describe('duplicates', () => {
  const text = 'Rs 20.00 debited from A/c **1234 at CHAI POINT on 01-12-26';
  const at = (time: number) => capturedToParsed({ id: '', channel: 'sms', source: 'VM-HDFCBK', label: '', text, time })!;
  const file = async (p: import('./parse').Parsed) => (await ingest(await resolve([p]), 'sms')).added;

  it('counts the same purchase made twice in a day', async () => {
    const t = Date.UTC(2026, 11, 1, 6);
    expect(await file(at(t))).toBe(1);
    expect(await file(at(t + 60_000))).toBe(0); // the inbox copy of the same alert
    expect(await file(at(t + 5 * 3600_000))).toBe(1);
    expect(await file(parseSms(text)!)).toBe(0); // pasted afterwards
  });

  it('keeps both halves of a transfer between your own banks', async () => {
    const out = parseSms('INR 500.00 debited from A/c XX1234 on 01-12-26. UPI Ref 633512345678')!;
    const back = parseSms('INR 500.00 credited to A/c XX9876 on 01-12-26. UPI Ref 633512345678')!;
    expect(await file(out)).toBe(1);
    expect(await file(back)).toBe(1);
    expect(await file(out)).toBe(0);
  });

  it('still recognises references stored by version 3.1', async () => {
    const p = parseSms('INR 500.00 debited from A/c XX1234 on 01-12-26. UPI Ref 633512345678')!;
    await personal.txs.add(tx({ id: 5, amount: 500, hash: 'ref:633512345678' }));
    expect(await file(p)).toBe(0);
  });

  it('keeps identical statement lines, and skips them all on a second import', async () => {
    const rows = [['Date', 'Narration', 'Debit', 'Credit'], ['01/12/2026', 'CHAI', '20', ''], ['01/12/2026', 'CHAI', '20', '']];
    expect((await ingest(await resolve(parseStatement(rows)), 'csv')).added).toBe(2);
    expect((await ingest(await resolve(parseStatement(rows)), 'csv')).added).toBe(0);
  });

  it('spots one payment announced by two apps, but not two texts from a bank', () => {
    const e = { channel: 'app' as const, source: 'com.phonepe.app', amount: 250, type: 'expense' as const, time: 1000 };
    expect(isEcho([e], { ...e, source: 'com.mybank' })).toBe(true);
    expect(isEcho([e], e)).toBe(false);
    expect(isEcho([{ ...e, channel: 'sms', source: 'VM-HDFCBK' }], { ...e, channel: 'sms', source: 'AX-HDFCBK' })).toBe(false);
  });
});

describe('reading alerts', () => {
  it('accepts a debit that ends with OTP advice, and still refuses an OTP', () => {
    expect(parseSms('Rs.750.00 debited from A/c **1234 on 01-12-26 to VPA x@icici. Never share your OTP with anyone.')?.amount).toBe(750);
    expect(parseSms('482913 is the OTP for your purchase of Rs 750 at AMAZON. Do not share it with anyone.')).toBeNull();
  });
  it('reads NPR. with a dot', () => expect(parseSms('Your A/C 0012 has been debited by NPR.1,500 on 01-12-2026')?.amount).toBe(1500));
  it('ignores a fee next to the amount', () => expect(parseSms('Fee Rs 10 debited. Rs 5,000 withdrawn from A/c XX1234 at ATM')?.amount).toBe(5000));
  it('does not read SUCCESSFUL as a reference', () => expect(parseSms('Txn SUCCESSFULLY done. Rs 80 paid to Ram Store')?.ref).toBeUndefined());
  it('ignores a friend texting about money', () => {
    const t = 'I sent you Rs 500 for dinner';
    expect(capturedToParsed({ id: '', channel: 'sms', source: '+9779812345678', label: '', text: t, time: 1 })).toBeNull();
  });
  it('reads Rs.500 in a statement, and a separate transaction type column', () => {
    const [a, b] = parseStatement([['Date', 'Description', 'Transaction Type', 'Amount'], ['01/12/2026', 'Salary', 'CREDIT', 'Rs.500'], ['02/12/2026', 'Shop', 'DEBIT', 'Rs.1,250.50']]);
    expect(a).toMatchObject({ amount: 500, type: 'income' });
    expect(b).toMatchObject({ amount: 1250.5, type: 'expense' });
  });
});

describe('company money', () => {
  const accounts = [{ id: 1, name: 'Bank', kind: 'bank' as const, opening: 1000, color: '' }, { id: 2, name: 'Cash', kind: 'cash' as const, opening: 0, color: '' }];
  const txs = [
    tx({ id: 1, type: 'invest', amount: 50000, investorId: 9, date: '2026-11-01' }),
    tx({ id: 2, type: 'income', amount: 8000, date: '2026-12-02' }),
    tx({ id: 3, type: 'expense', amount: 3000, date: '2026-12-03' }),
    tx({ id: 4, type: 'transfer', amount: 500, toAccountId: 2, date: '2026-12-03' }),
    tx({ id: 5, type: 'payout', amount: 2000, investorId: 9, date: '2026-12-04' }),
  ];

  it('moves balances without calling investor money income', () => {
    expect([...balances(accounts, txs)]).toEqual([[1, 53500], [2, 500]]);
    expect(totals(txs, '2026-01-01', '2026-12-31')).toEqual({ income: 8000, expense: 3000 });
    expect(profit(txs)).toBe(5000);
    expect(investorMoney(9, txs)).toEqual({ invested: 50000, paid: 2000 });
  });

  it('builds a statement with a running balance', () => {
    const s = statement(txs, accounts, { accountId: 1, start: '2026-12-01', end: '2026-12-31' });
    expect(s.opening).toBe(51000);
    expect(s.rows.map((r) => [r.debit, r.credit, r.balance])).toEqual([[0, 8000, 59000], [3000, 0, 56000], [500, 0, 55500], [2000, 0, 53500]]);
    expect(s).toMatchObject({ debit: 5500, credit: 8000, closing: 53500 });
    const all = statement(txs, accounts, { start: '2026-12-01', end: '2026-12-31' });
    expect(all.rows).toHaveLength(3); // a transfer between own accounts changes nothing overall
    expect(all.closing).toBe(54000);
  });

  it('works out ownership, including shares nobody holds', () => {
    const o = ownership([{ id: 1, shares: 60 }, { id: 2, shares: 25 }], 100);
    expect([o.pct.get(1), o.free, o.over]).toEqual([60, 15, false]);
    const over = ownership([{ id: 1, shares: 90 }, { id: 2, shares: 30 }], 100);
    expect([over.pct.get(1), over.free, over.over]).toEqual([75, 0, true]);
    expect(effect(txs[3], 2)).toBe(500);
  });
});
