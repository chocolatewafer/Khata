import { describe, expect, it } from 'vitest';
import { readBackup } from './backup';
import { upcoming, type Snapshot } from './notify';

const tx = { id: 1, type: 'expense', amount: 20, name: 'Tea', date: '2026-12-01', accountId: 1, tagIds: [], source: 'manual' };
const file = (x: object) => JSON.stringify({ app: 'khata', version: 4, accounts: [{ id: 1, name: 'Cash', kind: 'cash', opening: 0, color: '#30d158' }], txs: [tx], ...x });

describe('readBackup', () => {
  it('refuses files that are not a Khata backup', () => {
    for (const bad of ['null', '[]', '{}', '{"app":"khata"}', '{"app":"other","txs":[],"accounts":[]}']) expect(() => readBackup(bad)).toThrow();
    expect(() => readBackup('not json')).toThrow();
  });
  it('reads a version 3 backup as personal only', () => {
    const b = readBackup(file({ version: 3 }));
    expect(b.personal.txs).toHaveLength(1);
    expect(b.company).toBeUndefined();
    expect(b.dropped).toBe(0);
  });
  it('leaves out rows that would break the app and counts them', () => {
    const b = readBackup(file({ txs: [tx, null, { ...tx, amount: 'x' }, { ...tx, date: 'soon' }, { ...tx, tagIds: undefined }] }));
    expect(b.personal.txs).toHaveLength(2);
    expect(b.personal.txs[1].tagIds).toEqual([]);
    expect(b.dropped).toBe(3);
  });
  it('reads the company book and its investors', () => {
    const b = readBackup(file({ company: { accounts: [], txs: [{ ...tx, type: 'invest', investorId: 1 }], investors: [{ id: 1, name: 'Asha', shares: 30, color: '#c84f3d' }] } }));
    expect(b.company!.investors).toHaveLength(1);
    expect(b.company!.txs[0].type).toBe('invest');
  });
});

describe('upcoming', () => {
  const snap: Snapshot = {
    prefs: { daily: true, time: '21:00', budgets: true, bills: true, backup: false }, hasData: true,
    budgets: [{ id: 1, name: 'Food', spent: 100, limit: 100, start: '2026-12-01' }],
    recurring: [{ id: 1, name: 'Rent', amount: '₹1', nextDate: '2026-12-14', active: true, type: 'expense' }], loans: [],
  };
  const now = new Date(2026, 11, 11, 10);
  const list = upcoming(snap, true, now);
  it('never schedules the past, and skips today when something is logged', () => {
    expect(list.every((a) => a.at > now)).toBe(true);
    expect(list.filter((a) => a.key.startsWith('daily')).map((a) => a.at.getDate())[0]).toBe(12);
  });
  it('announces a bill once, the morning before', () => {
    const rent = list.filter((a) => /Rent/.test(a.title + a.body));
    expect(rent).toHaveLength(1);
    expect([rent[0].at.getDate(), rent[0].at.getHours()]).toEqual([13, 9]);
  });
  it('does not schedule budget alerts', () => expect(list.some((a) => a.key.startsWith('budget'))).toBe(false));
});
