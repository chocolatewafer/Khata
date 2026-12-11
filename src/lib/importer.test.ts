import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });

const { dbFor, TABLES } = await import('../db');
const { balances } = await import('./automation');
const { aiPrompt, applyImport, previewImport, readAmount, readTemplate, templateCsv } = await import('./importer');

const me = dbFor('personal');
const co = dbFor('company');
const HEAD = 'type,date,name,amount,account,to_account,category,note,account_kind,last4\n';
const read = (body: string) => readTemplate(HEAD + body)!;
const balanceOf = async (name: string, d = me) => {
  const accounts = await d.accounts.toArray();
  return balances(accounts, await d.txs.toArray()).get(accounts.find((a) => a.name === name)!.id);
};
const snapshot = async (d = me) => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await d.table(t).toArray()])));

beforeEach(async () => {
  for (const d of [me, co]) { await d.delete(); await d.open(); }
});

const FILE = `account,2026-11-30,HDFC Bank,10000,,,,,bank,1234
account,,Wallet Pay,500,,,,,wallet,
expense,2026-11-05,Swiggy,450.50,HDFC Bank,,Food,,,
income,2026-11-01,Salary,50000,HDFC Bank,,Salary,,,
transfer,2026-11-10,ATM,2000,HDFC Bank,Cash,,,,
expense,2026-12-02,Uber,300,HDFC Bank,,,,,
expense,2026-11-06,Chai,20,Cash,,Street food,,,
expense,2026-11-06,Chai,20,Cash,,Street food,,,`;

describe('reading the template', () => {
  it('ignores its own example rows', async () => {
    for (const book of ['personal', 'company'] as const) {
      const p = await previewImport(readTemplate(templateCsv(book))!, book);
      expect(p).toMatchObject({ txs: [], accounts: [], investors: [], problems: [] });
      expect(p.examples).toBe(book === 'company' ? 8 : 5);
    }
  });

  it('finds the file inside a chat answer, with any separator', () => {
    const chat = `Sure! I checked type, amount and date.\n\n\`\`\`csv\n${HEAD}expense,2026-12-01,"Tea, cake",20,Cash,,,,,\n\`\`\`\nThe totals match, as asked.`;
    expect(readTemplate(chat)).toMatchObject([{ name: 'Tea, cake', amount: '20' }]);
    expect(readTemplate('﻿' + HEAD.replace(/,/g, ';') + 'expense;2026-12-01;Tea;20;Cash;;;;;')).toHaveLength(1);
    expect(readTemplate('Date,Narration,Debit,Credit\n01/12/26,Tea,20,')).toBeNull();
  });

  it('reads clear amounts and refuses unclear ones', () => {
    expect(['1250.5', '₹1,25,000.00', 'Rs. 500', '-300', '(40)', '1,000'].map(readAmount)).toEqual([1250.5, 125000, 500, -300, -40, 1000]);
    expect(['1.250,50', '1,25', 'USD 20', '20 approx', '', '1e5'].map(readAmount)).toEqual([null, null, null, null, null, null]);
  });

  it('gives the AI names but no figures from the ledger', () => {
    const p = aiPrompt({ book: 'personal', currency: 'INR', accounts: ['HDFC Bank'], categories: [{ name: 'Food', kind: 'expense' }, { name: 'Salary', kind: 'income' }], today: '2026-12-11' });
    expect(p).toContain('HDFC Bank');
    expect(p).toContain('for expenses: Food.');
    expect(p).not.toContain('investor');
    expect(aiPrompt({ book: 'company', currency: 'INR', accounts: [], categories: [] })).toContain('- payout:');
  });
});

describe('importing', () => {
  it('creates accounts, makes each balance match the file and keeps repeated payments', async () => {
    const rows = read(FILE);
    const plan = await previewImport(rows, 'personal');
    expect(plan.problems).toEqual([]);
    expect(plan.accounts.map((a) => [a.name, a.id == null, a.after])).toEqual([['HDFC Bank', true, 9700], ['Wallet Pay', true, 500], ['Cash', false, 1960]]);
    expect(plan.categories.map((c) => c.name)).toEqual(['Street food']);
    expect((await applyImport(rows, 'personal')).added).toBe(6);
    expect(await balanceOf('HDFC Bank')).toBe(9700); // 10,000 on 30 November, then 300 spent
    expect(await balanceOf('Cash')).toBe(1960);
    const uber = (await me.txs.toArray()).find((t) => t.name === 'Uber')!;
    expect((await me.categories.get(uber.categoryId!))!.name).toBe('Transport');
    expect((await me.accounts.toArray()).find((a) => a.name === 'HDFC Bank')).toMatchObject({ kind: 'bank', last4: '1234' });
  });

  it('adds nothing the second time, even at the same moment', async () => {
    const rows = read(FILE);
    const both = await Promise.all([applyImport(rows, 'personal'), applyImport(rows, 'personal')]);
    expect(both.map((r) => r.added).sort()).toEqual([0, 6]);
    expect(await previewImport(rows, 'personal')).toMatchObject({ txs: [], duplicates: 6 });
    expect(await balanceOf('HDFC Bank')).toBe(9700);
  });

  it('keeps the balance right when a fixed file is uploaded again', async () => {
    await applyImport(read(FILE.replace('450.50', 'about 450')), 'personal');
    expect(await me.txs.count()).toBe(5);
    expect((await applyImport(read(FILE), 'personal')).added).toBe(1);
    expect(await balanceOf('HDFC Bank')).toBe(9700);
  });

  it('skips entries already added by hand, once each, and leaves that account’s starting balance alone', async () => {
    await me.txs.add({ type: 'expense', amount: 20, name: 'Tea stall', date: '2026-11-06', accountId: 1, tagIds: [], source: 'manual' });
    const plan = await previewImport(read(`account,,Cash,999,,,,,cash,\n${FILE}`), 'personal');
    expect(plan.duplicates).toBe(1);
    expect(plan.accounts.find((a) => a.name === 'Cash')).toMatchObject({ kept: true, opening: 0 });
  });

  it('puts everything back on undo', async () => {
    const before = await snapshot();
    const { undo } = await applyImport(read(`account,,Cash,999,,,,,cash,\n${FILE}`), 'personal');
    expect(await balanceOf('Cash')).toBe(2959);
    await undo();
    expect(await snapshot()).toEqual(before);
  });

  it('reports rows it can’t trust and leaves them out', async () => {
    const plan = await previewImport(read(`expense,2083-08-25,BS date,10,Cash,,,,,
expense,2026-12-01,No account,10,,,,,,
expense,,No date,10,Cash,,,,,
refund,2026-12-01,Odd type,10,Cash,,,,,
expense,2026-12-01,Below zero,-10,Cash,,,,,
transfer,2026-12-01,Nowhere,10,Cash,,,,,
transfer,2026-12-01,Itself,10,Cash,cash,,,,
invest,2026-12-01,Asha,10,Cash,,,,,
expense,2026-12-01,Fine,10,Cash,,,,,`), 'personal');
    expect(plan.problems).toHaveLength(8);
    expect(plan.problems[0]).toMatchObject({ row: 2, reason: expect.stringContaining('English-calendar date') });
    expect(plan.txs.map((t) => t.name)).toEqual(['Fine']);
  });

  it('brings in investors, shares and their money for a company', async () => {
    const rows = read(`investor,,Asha Rai,30,,,,,,
invest,2026-12-01,Asha Rai,500000,Company bank,,,,,
payout,2026-12-05,asha rai,10000,Company bank,,,,,
income,2026-12-06,Client,80000,Company bank,,Sales,,,`);
    await applyImport(rows, 'company');
    const [asha] = await co.investors.toArray();
    expect(asha).toMatchObject({ name: 'Asha Rai', shares: 30 });
    expect((await co.txs.toArray()).filter((t) => t.investorId === asha.id).map((t) => [t.type, t.name])).toEqual([['invest', 'Asha Rai'], ['payout', 'Asha Rai']]);
    expect(await balanceOf('Company bank', co)).toBe(570000);
    expect(await me.txs.count()).toBe(0);
  });
});
