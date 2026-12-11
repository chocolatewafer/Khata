import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });

const { dbFor } = await import('../db');
const { setSettings } = await import('./format');
const me = dbFor('personal');
const co = dbFor('company');
const tx = { type: 'expense' as const, amount: 20, name: 'Tea', date: '2026-12-01', accountId: 1, tagIds: [], source: 'manual' as const };
/** What the WebView does when it finds the database damaged. */
const lose = async () => { for (const d of [me, co]) { await d.delete(); await d.open(); } };

let disk: Map<string, string>;
const files = { read: async (n: string) => disk.get(n), write: async (n: string, t: string) => void disk.set(n, t) };
let recover: typeof import('./safety').recover;
let saveCopy: typeof import('./safety').saveCopy;

beforeEach(async () => {
  disk = new Map();
  await lose();
  setSettings({ company: { name: 'Acme', totalShares: 100 } });
  // a fresh copy of the module, as after an app start
  vi.resetModules();
  vi.doMock('../db', () => ({ ...dbModule }));
  ({ recover, saveCopy } = await import('./safety'));
});
const dbModule = await import('../db');

describe('safety copy', () => {
  it('leaves a brand new ledger alone', async () => {
    expect(await recover(files)).toBeUndefined();
    expect(await me.accounts.count()).toBe(2);
  });

  it('puts both ledgers back after they are lost, once', async () => {
    await recover(files);
    await me.txs.add({ ...tx });
    await co.txs.add({ ...tx, name: 'Rent' });
    await saveCopy(files);
    await lose();
    expect(await me.txs.count()).toBe(0);
    expect(await recover(files)).toMatch(/^20/);
    expect((await me.txs.toArray()).map((t) => t.name)).toEqual(['Tea']);
    expect((await co.txs.toArray()).map((t) => t.name)).toEqual(['Rent']);
    expect(await recover(files)).toBeUndefined();
  });

  it('does not bring back what was deleted on purpose', async () => {
    await recover(files);
    await me.txs.add({ ...tx });
    await saveCopy(files);
    await me.txs.clear();
    expect(await recover(files)).toBeUndefined();
    expect(await me.txs.count()).toBe(0);
  });

  it('falls back to the older copy when the newest was cut short', async () => {
    await recover(files);
    await me.txs.add({ ...tx });
    await saveCopy(files);
    await new Promise((r) => setTimeout(r, 5));
    await me.txs.add({ ...tx, name: 'Lunch' });
    await saveCopy(files);
    expect(disk.size).toBe(2);
    const newest = [...disk].find(([, t]) => t.includes('Lunch'))![0];
    disk.set(newest, disk.get(newest)!.slice(0, 200));
    await lose();
    await recover(files);
    expect((await me.txs.toArray()).map((t) => t.name)).toEqual(['Tea']);
  });

  it('writes nothing when nothing changed', async () => {
    await recover(files);
    const write = vi.spyOn(files, 'write');
    await saveCopy(files);
    await saveCopy(files);
    expect(write).toHaveBeenCalledTimes(1);
  });
});
