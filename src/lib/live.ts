import { useSyncExternalStore } from 'react';
import { liveQuery, type Subscription } from 'dexie';
import {
  dbFor, type Account, type Asset, type Budget, type Category, type Goal, type Investor, type Loan, type Recurring, type Rule, type Split, type Tag,
  type Template, type Tx,
} from '../db';
import { getSettings, type Book } from './format';

/**
 * Whole tables held in memory and kept current by Dexie. A page that opens reads them synchronously,
 * so it paints with its data in the first frame instead of flashing empty while IndexedDB answers.
 */
interface RowsOf {
  accounts: Account;
  categories: Category;
  txs: Tx;
  tags: Tag;
  budgets: Budget;
  goals: Goal;
  recurring: Recurring;
  loans: Loan;
  assets: Asset;
  rules: Rule;
  templates: Template;
  splits: Split;
  investors: Investor;
}
export type TableName = keyof RowsOf;

interface Store {
  rows: unknown[] | undefined;
  subs: Set<() => void>;
  live?: Subscription;
}
const stores = new Map<string, Store>();

function storeOf(book: Book, table: TableName): Store {
  const key = `${book}/${table}`;
  let s = stores.get(key);
  if (!s) stores.set(key, (s = { rows: undefined, subs: new Set() }));
  if (!s.live) {
    const store = s;
    store.live = liveQuery(() => dbFor(book).table(table).toArray()).subscribe({
      next: (rows) => {
        store.rows = rows;
        store.subs.forEach((f) => f());
      },
      // the query stops after an error; the next reader starts it again
      error: () => (store.live = undefined),
    });
  }
  return s;
}

/** All rows of a table in the open book, or undefined for the instant before the first read finishes. */
export function useTable<K extends TableName>(table: K): RowsOf[K][] | undefined {
  const s = storeOf(getSettings().book, table);
  return useSyncExternalStore(
    (f) => (s.subs.add(f), () => void s.subs.delete(f)),
    () => s.rows,
  ) as RowsOf[K][] | undefined;
}

const NONE: never[] = [];
/** Like useTable, but an empty list while loading. */
export const useRows = <K extends TableName>(table: K): RowsOf[K][] => useTable(table) ?? NONE;

/** Warms what the first screen needs. Never waits longer than `ms`. */
export function preload(ms = 400) {
  const book = getSettings().book;
  const first = (['accounts', 'categories', 'txs', 'templates', 'budgets', 'recurring', 'loans', 'investors'] as const).map((t) => {
    const s = storeOf(book, t);
    return s.rows ? undefined : new Promise<void>((done) => {
      const f = () => (s.subs.delete(f), done());
      s.subs.add(f);
    });
  });
  return Promise.race([Promise.all(first), new Promise((r) => setTimeout(r, ms))]);
}
