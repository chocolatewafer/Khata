import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CapturedItem } from './native';

const queue: CapturedItem[] = [];
const acked: string[] = [];
let accounts = true;

vi.mock('./native', () => ({
  isNative: () => true,
  Capture: {
    pending: vi.fn(async () => ({ items: [...queue] })),
    ack: vi.fn(async ({ ids }: { ids: string[] }) => {
      acked.push(...ids);
      for (const id of ids) queue.splice(queue.findIndex((q) => q.id === id), 1);
    }),
  },
}));
vi.mock('../db', () => ({ dbFor: () => ({}) }));
vi.mock('./automation', () => ({
  bookFor: vi.fn(async (list: object[]) => list.map(() => 'personal')),
  resolve: vi.fn(async (list: object[]) => list.map((p) => ({ ...p, accountId: accounts ? 1 : undefined, duplicate: false }))),
  ingest: vi.fn(async (list: { accountId?: number }[]) => {
    const inserted = list.filter((r) => r.accountId);
    return { added: inserted.length, skipped: list.length - inserted.length, inserted };
  }),
}));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k),
});

const { drainCaptures } = await import('./captureRun');

const now = Date.now();
const sms = (id: string, amount: number, t = now): CapturedItem =>
  ({ id, channel: 'sms', source: 'VM-HDFCBK', label: '', text: `Rs.${amount}.00 debited from A/c **1234 to VPA shop@icici on ${id}`, time: t });
const app = (id: string, amount: number, t = now): CapturedItem =>
  ({ id, channel: 'app', source: 'com.phonepe.app', label: 'PhonePe', text: `Paid Rs ${amount} to Shop ${id}`, time: t });

beforeEach(() => {
  queue.length = 0;
  acked.length = 0;
  store.clear();
  accounts = true;
});

describe('drainCaptures', () => {
  it('files alerts and records the same payment once across SMS and app', async () => {
    queue.push(sms('a', 250), app('b', 250, now + 30_000), app('c', 90));
    const r = await drainCaptures();
    expect(r.added.map((p) => p.amount).sort()).toEqual([250, 90].sort());
    expect(queue).toEqual([]);
  });

  it('picks up an alert that arrives while a run is in progress', async () => {
    queue.push(sms('a', 100));
    const first = drainCaptures();
    queue.push(app('late', 40));
    const second = drainCaptures();
    const r = await first;
    expect(await second).toBe(r);
    expect(r.added.map((p) => p.amount)).toEqual([100, 40]);
    expect(queue).toEqual([]);
  });

  it('keeps both halves of an echo queued until there is an account', async () => {
    accounts = false;
    queue.push(sms('a', 250), app('b', 250, now + 30_000));
    const r = await drainCaptures();
    expect(r.added).toEqual([]);
    expect(queue.map((q) => q.id)).toEqual(['a', 'b']);
    accounts = true;
    const r2 = await drainCaptures();
    expect(r2.added.map((p) => p.amount)).toEqual([250]);
    expect(queue).toEqual([]);
  });
});
