import { dbFor, type Account, type Category, type Investor, type KhataDb, type Tx, type TxType } from '../db';
import { balances, categorize } from './automation';
import { parseDate, todayISO, type Book } from './format';
import { iconKey, PALETTE, PALETTE_COLORS } from './icons';
import { parseCsv, toCsv } from './parse';
import { detectProvider, providerById } from './providers';

/**
 * The fill-in template: one CSV that can hold a whole ledger, meant to be completed by an AI from
 * statements, screenshots or an old spreadsheet. The first column says what each row is.
 */
export const COLUMNS = ['type', 'date', 'name', 'amount', 'account', 'to_account', 'category', 'note', 'account_kind', 'last4'] as const;
type Column = (typeof COLUMNS)[number];

const ENTRY = ['expense', 'income', 'transfer', 'invest', 'payout'] as const;
const KINDS = ['bank', 'cash', 'card', 'wallet'] as const;
const EXAMPLE = 'EXAMPLE';
const MAX = 1e9;

export function templateCsv(book: Book, today = todayISO()) {
  const company = book === 'company';
  const bank = company ? 'Company bank' : 'My bank';
  const cash = company ? 'Petty cash' : 'Cash';
  const rows: (string | number)[][] = [
    ['account', today, bank, 25000, '', '', '', EXAMPLE, 'bank', '1234'],
    ['account', today, cash, 1500, '', '', '', EXAMPLE, 'cash', ''],
    ['expense', today, company ? 'Office rent' : 'Lunch', 450, bank, '', company ? 'Rent & office' : 'Food', EXAMPLE, '', ''],
    ['income', today, company ? 'Client payment' : 'Salary', 50000, bank, '', company ? 'Sales' : 'Salary', EXAMPLE, '', ''],
    ['transfer', today, 'Cash withdrawal', 2000, bank, cash, '', EXAMPLE, '', ''],
  ];
  if (company) {
    rows.push(
      ['investor', '', 'Investor name', 25, '', '', '', EXAMPLE, '', ''],
      ['invest', today, 'Investor name', 100000, bank, '', '', EXAMPLE, '', ''],
      ['payout', today, 'Investor name', 5000, bank, '', '', EXAMPLE, '', ''],
    );
  }
  return toCsv([[...COLUMNS], ...rows]);
}

/** What to paste next to the template. Names only: no amount or entry from the ledger goes in. */
export function aiPrompt(o: { book: Book; currency: string; accounts: string[]; categories: Pick<Category, 'name' | 'kind'>[]; today?: string }) {
  const company = o.book === 'company';
  const names = (kind: Category['kind']) => o.categories.filter((c) => c.kind === kind).map((c) => c.name).join(', ');
  return `Fill in the attached Khata CSV template from the bank statements, screenshots, spreadsheets or notes I give you. If I haven't given you any yet, ask me for them first.

Return one CSV file with exactly this header row:
${COLUMNS.join(',')}

Each row is one of these, set in "type":
- account: one row per bank account, cash, card or wallet. name = account name. amount = its balance at the end of the day in "date", normally the closing balance and last day of my statement. Use a minus for money owed on a card. If you only know the balance before the first entry, leave date empty. account_kind = bank, cash, card or wallet. last4 = last 4 digits of the account or card number, if shown.
- expense: money out. name = shop or person. account = where it was paid from.
- income: money in. account = where it arrived.
- transfer: between two of my own accounts, such as a cash withdrawal or a card bill payment. account = from, to_account = to. One row only, even if it shows in both statements.
${company ? `- investor: one row per investor. name = investor, amount = number of shares they hold. Leave date empty.
- invest: money an investor put in. name = investor, account = where it arrived.
- payout: money paid back to an investor. name = investor, account = where it was paid from.
` : ''}
Rules:
- date: yyyy-mm-dd, in the English (AD) calendar. Convert Nepali (BS) dates. Today is ${o.today ?? todayISO()}.
- amount: digits only, such as 1250.50. No currency sign and no commas. Always above zero, except an account balance. Everything is in ${o.currency}.
- Spell each account name the same way in every row.${o.accounts.length ? ` I already have: ${o.accounts.join(', ')}. Use these names when they are the same account.` : ''}
- category, for expenses: ${names('expense')}.
- category, for income: ${names('income')}.
- Use a category from those lists. Leave it empty if you are not sure.
- note is optional. Leave columns that don't apply empty.
- Put text that contains a comma in double quotes.
- Include every entry. Don't summarise, merge or skip any, and don't invent any.
- Never guess an amount or a date. Leave that row out and list it for me after the file.
- Delete the rows marked ${EXAMPLE}.

Before you finish, check that each account's entries agree with the opening and closing balance on its statement, and tell me if they don't.`;
}

/* ---------------------------------------------------------------- reading */

export type ImportRow = Record<Column, string> & { row: number };

const NEEDED = ['type', 'date', 'name', 'amount', 'account'] as const;
const key = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Rows of a filled template, or null when the text isn't one. AI answers often wrap the file in a code
 * block with chat around it, so reading starts at the header and stops at the closing fence. Khata's own
 * CSV export has the same columns and is read too.
 */
export function readTemplate(text: string): ImportRow[] | null {
  const clean = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const lines = clean.split('\n');
  const columns = (line: string) => line.split(/[,;\t]/).map((h) => key(h.replace(/"/g, '')).replace(/[\s-]+/g, '_'));
  const at = lines.findIndex((l) => { const c = columns(l); return NEEDED.every((n) => c.includes(n)); });
  if (at < 0) return null;
  const [, ...body] = parseCsv(lines.slice(at).join('\n').split(/^\s*```/m)[0]);
  const cols = columns(lines[at]);
  const index = new Map(COLUMNS.map((c) => [c, cols.indexOf(c)]));
  return body.map((r, i) => {
    // a name exported as '=x or '+x was only quoted for spreadsheets
    const cell = (c: Column) => (r[index.get(c)!] ?? '').replace(/^'(?=[=+\-@])/, '').trim();
    return { ...(Object.fromEntries(COLUMNS.map((c) => [c, cell(c)])) as Record<Column, string>), row: i + 2 };
  });
}

/** Strict on purpose: a number that could mean two things is reported, not guessed. Null when unreadable. */
export function readAmount(cell: string): number | null {
  let s = cell.replace(/INR\.?|NPR\.?|NRs\.?|Rs\.?|रु\.?|₹|\s/gi, '').replace(/−/g, '-');
  let sign = 1;
  if (/^\(.*\)$/.test(s)) (sign = -1), (s = s.slice(1, -1));
  if (/^[-+]/.test(s)) (sign *= s[0] === '-' ? -1 : 1), (s = s.slice(1));
  if (!/^(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d+)?$/.test(s)) return null;
  return (sign * Math.round(Number(s.replace(/,/g, '')) * 100)) / 100;
}

/* ---------------------------------------------------------------- planning */

export interface PlannedAccount {
  key: string;
  id?: number; // missing = will be created
  name: string;
  kind: Account['kind'];
  last4?: string;
  opening: number;
  /** The file gave a balance, but this account has entries of its own, so its starting balance is left alone. */
  kept: boolean;
  before: number;
  after: number;
  entries: number;
}
export interface PlannedTx {
  type: TxType;
  date: string;
  name: string;
  amount: number;
  account: string;
  to?: string;
  category?: string;
  categoryId?: number;
  investor?: string;
  note?: string;
  hash: string;
}
export interface PlannedInvestor {
  key: string;
  id?: number;
  name: string;
  shares?: number;
}
export interface ImportPlan {
  accounts: PlannedAccount[];
  categories: { key: string; name: string; kind: Category['kind'] }[];
  investors: PlannedInvestor[];
  txs: PlannedTx[];
  duplicates: number;
  examples: number;
  problems: { row: number; label: string; reason: string }[];
}

type Ledger = { accounts: Account[]; categories: Category[]; investors: Investor[]; txs: Tx[] };
const loadLedger = async (d: KhataDb): Promise<Ledger> => {
  const [accounts, categories, investors, txs] = await Promise.all([d.accounts.toArray(), d.categories.toArray(), d.investors.toArray(), d.txs.toArray()]);
  return { accounts, categories, investors, txs };
};

const round = (n: number) => Math.round(n * 100) / 100;
const guessKey = (type: string, name: string) => `${type}|${key(name)}`;

function kindOf(cell: string, name: string): Account['kind'] {
  const named = KINDS.find((k) => k === key(cell));
  if (named) return named;
  if (/\bcash\b/i.test(name)) return 'cash';
  if (/\bcard\b/i.test(name)) return 'card';
  return providerById(detectProvider(name))?.kind === 'wallet' || /\bwallet\b/i.test(name) ? 'wallet' : 'bank';
}

/** Works out everything an import would do, without touching the ledger. */
export function planImport(rows: ImportRow[], ledger: Ledger, book: Book, guesses = new Map<string, number | undefined>(), today = todayISO()): ImportPlan {
  const plan: ImportPlan = { accounts: [], categories: [], investors: [], txs: [], duplicates: 0, examples: 0, problems: [] };
  const was = balances(ledger.accounts, ledger.txs);
  const accounts = new Map<string, PlannedAccount>();
  const investors = new Map<string, PlannedInvestor>();
  const stated = new Map<string, { amount: number; date: string | null }>();

  const account = (name: string) => {
    const k = key(name);
    let a = accounts.get(k);
    if (!a) {
      const old = ledger.accounts.find((x) => key(x.name) === k);
      const before = old ? round(was.get(old.id) ?? 0) : 0;
      a = { key: k, id: old?.id, name: old?.name ?? name.slice(0, 60), kind: old?.kind ?? kindOf('', name), last4: old?.last4, opening: old?.opening || 0, kept: false, before, after: before, entries: 0 };
      accounts.set(k, a);
    }
    return a;
  };
  const investor = (name: string) => {
    const k = key(name);
    let i = investors.get(k);
    if (!i) {
      const old = ledger.investors.find((x) => key(x.name) === k);
      i = { key: k, id: old?.id, name: old?.name ?? name.slice(0, 60) };
      investors.set(k, i);
    }
    return i;
  };

  const live: ImportRow[] = [];
  for (const r of rows) {
    if (r.note.toUpperCase() === EXAMPLE) plan.examples++;
    else live.push(r);
  }

  const entries: (PlannedTx & { row: ImportRow })[] = [];
  const repeats = new Map<string, number>();
  for (const r of live) {
    const type = key(r.type);
    const fail = (reason: string) => void plan.problems.push({ row: r.row, label: [r.name, r.date, r.amount].filter(Boolean).join(', ') || 'Empty row', reason });
    const amount = readAmount(r.amount);
    const date = r.date ? parseDate(r.date) : null;

    if (type !== 'account' && type !== 'investor' && !(ENTRY as readonly string[]).includes(type)) { fail(r.type ? `“${r.type}” isn't a type Khata knows` : 'The type is missing'); continue; }
    if (book === 'personal' && (type === 'investor' || type === 'invest' || type === 'payout')) { fail('Investors belong in the Company ledger'); continue; }
    if (!r.name && type !== 'transfer') { fail('The name is missing'); continue; }
    if (amount == null) { fail(r.amount ? `“${r.amount}” isn't a clear amount` : 'The amount is missing'); continue; }
    if (Math.abs(amount) > MAX) { fail('The amount is too large'); continue; }
    if (r.date && !date) { fail(`“${r.date}” isn't an English-calendar date like 2026-12-01`); continue; }
    if (date && date > today) { fail('The date is in the future'); continue; }

    if (type === 'account') {
      const k = key(r.name);
      if (stated.has(k)) { fail('This account is listed twice'); continue; }
      const a = account(r.name);
      stated.set(k, { amount, date });
      if (a.id == null) a.kind = kindOf(r.account_kind, r.name);
      const digits = r.last4.replace(/\D/g, '').slice(-4);
      if (!a.last4 && digits.length >= 3) a.last4 = digits;
      continue;
    }
    if (type === 'investor') {
      if (amount < 0) { fail('Shares can’t be below zero'); continue; }
      investor(r.name).shares = amount;
      continue;
    }
    if (!(amount > 0)) { fail('The amount must be above zero'); continue; }
    if (!date) { fail('The date is missing'); continue; }
    if (!r.account) { fail('The account is missing'); continue; }
    if (type === 'transfer' && !r.to_account) { fail('A transfer needs to_account'); continue; }
    if (type === 'transfer' && key(r.to_account) === key(r.account)) { fail('A transfer needs two different accounts'); continue; }

    const name = (r.name || 'Transfer').replace(/\s+/g, ' ').slice(0, 60);
    const base = ['tpl', date, type, amount, key(name), key(r.account), key(r.to_account)].join('|');
    // two identical rows are two real payments; the second gets its own key
    const nth = (repeats.get(base) ?? 0) + 1;
    repeats.set(base, nth);
    entries.push({
      row: r, type: type as TxType, date, name, amount, account: key(r.account), note: r.note || undefined, hash: nth > 1 ? `${base}#${nth}` : base,
      ...(type === 'transfer' ? { to: key(r.to_account) } : {}),
      ...(type === 'invest' || type === 'payout' ? { investor: key(r.name) } : {}),
    });
  }

  // Already there: first by the key of an earlier import, then one-to-one by date, type, amount and
  // account, so an entry typed by hand or read from an SMS isn't added again under another name.
  const ids = new Map(ledger.accounts.map((a) => [a.id, key(a.name)]));
  const hashes = new Set(entries.map((e) => e.hash));
  const same = (t: { date: string; type: string; amount: number }, from?: string, to?: string) => [t.date, t.type, t.amount, from, to ?? ''].join('|');
  const filed = new Set<string>();
  const loose = new Map<string, number>();
  for (const t of ledger.txs) {
    if (t.hash && hashes.has(t.hash)) filed.add(t.hash);
    else {
      const k = same(t, ids.get(t.accountId), t.toAccountId ? ids.get(t.toAccountId) : '');
      loose.set(k, (loose.get(k) ?? 0) + 1);
    }
  }

  const cats = new Map<string, Category>();
  for (const c of ledger.categories) if (!cats.has(`${c.kind}|${key(c.name)}`)) cats.set(`${c.kind}|${key(c.name)}`, c);
  const fresh = new Map<string, ImportPlan['categories'][number]>();
  for (const { row, ...e } of entries) {
    const k = same(e, e.account, e.to);
    const spare = loose.get(k) ?? 0;
    if (filed.has(e.hash) || spare > 0) {
      if (!filed.has(e.hash)) loose.set(k, spare - 1);
      plan.duplicates++;
      continue;
    }
    account(row.account).entries++;
    if (e.to) account(row.to_account).entries++;
    if (e.investor) e.name = investor(row.name).name;
    if (e.type === 'expense' || e.type === 'income') {
      const ck = `${e.type}|${key(row.category)}`;
      const known = row.category ? cats.get(ck) : undefined;
      if (known) e.categoryId = known.id;
      else if (row.category) {
        fresh.set(ck, fresh.get(ck) ?? { key: ck, name: row.category.slice(0, 40), kind: e.type });
        e.category = ck;
      } else e.categoryId = guesses.get(guessKey(e.type, e.name));
    }
    plan.txs.push(e);
  }
  plan.categories = [...fresh.values()];
  plan.investors = [...investors.values()];

  // What each account ends up with. A stated balance sets the starting one, unless the account already
  // has entries that didn't come from a file.
  const own = new Set<string>();
  for (const t of ledger.txs) if (t.source !== 'csv') for (const id of [t.accountId, t.toAccountId]) if (id != null) own.add(ids.get(id) ?? '');
  const change = (t: { type: TxType }, amount: number, from: boolean, to: boolean) => (from ? (t.type === 'income' || t.type === 'invest' ? amount : -amount) : 0) + (to ? amount : 0);
  for (const a of accounts.values()) {
    const net = (until?: string | null) => {
      let n = 0;
      for (const t of ledger.txs) if (a.id != null && (!until || t.date <= until)) n += change(t, t.amount, t.accountId === a.id, t.type === 'transfer' && t.toAccountId === a.id);
      for (const t of plan.txs) if (!until || t.date <= until) n += change(t, t.amount, t.account === a.key, t.to === a.key);
      return n;
    };
    const s = stated.get(a.key);
    if (s && own.has(a.key)) a.kept = round(a.opening + (s.date ? net(s.date) : 0)) !== s.amount;
    else if (s) a.opening = round(s.date ? s.amount - net(s.date) : s.amount);
    a.after = round(a.opening + net());
  }
  plan.accounts = [...accounts.values()];
  return plan;
}

/* ---------------------------------------------------------------- doing it */

/** Category guesses for rows that left it empty, worked out once per name. */
async function guessAll(rows: ImportRow[], d: KhataDb, cats: Category[]) {
  const out = new Map<string, number | undefined>();
  for (const r of rows) {
    const type = key(r.type);
    if (r.category || (type !== 'expense' && type !== 'income')) continue;
    const k = guessKey(type, r.name);
    if (!out.has(k)) {
      const id = await categorize({ name: r.name, type }, cats, d);
      out.set(k, cats.some((c) => c.id === id && c.kind === type) ? id : undefined);
    }
  }
  return out;
}

export async function previewImport(rows: ImportRow[], book: Book): Promise<ImportPlan> {
  const d = dbFor(book);
  const ledger = await loadLedger(d);
  return planImport(rows, ledger, book, await guessAll(rows, d, ledger.categories));
}

/**
 * Adds everything in one go, or nothing at all. The plan is made again inside the transaction, so a
 * double tap or a second tab can't add the same file twice. Returns how to take it all back.
 */
export async function applyImport(rows: ImportRow[], book: Book) {
  const d = dbFor(book);
  const guesses = await guessAll(rows, d, await d.categories.toArray());
  const tables = [d.accounts, d.categories, d.investors, d.txs];
  return d.transaction('rw', tables, async () => {
    const ledger = await loadLedger(d);
    const plan = planImport(rows, ledger, book, guesses);
    const accountIds = new Map<string, number>();
    const investorIds = new Map<string, number>();
    const categoryIds = new Map<string, number>();
    const made = { accounts: [] as number[], investors: [] as number[], categories: [] as number[] };
    const oldAccounts: Account[] = [];
    const oldInvestors: Investor[] = [];

    for (const a of plan.accounts) {
      const old = ledger.accounts.find((x) => x.id === a.id);
      if (old) {
        accountIds.set(a.key, old.id);
        if ((old.opening || 0) !== a.opening || old.last4 !== a.last4) {
          oldAccounts.push(old);
          await d.accounts.update(old.id, { opening: a.opening, last4: a.last4 });
        }
      } else {
        const color = PALETTE_COLORS[((ledger.accounts.length + made.accounts.length) * 5) % PALETTE_COLORS.length];
        const id = await d.accounts.add({ name: a.name, kind: a.kind, opening: a.opening, color, ...(a.last4 ? { last4: a.last4 } : {}) });
        accountIds.set(a.key, id);
        made.accounts.push(id);
      }
    }
    for (const i of plan.investors) {
      const old = ledger.investors.find((x) => x.id === i.id);
      if (old) {
        investorIds.set(i.key, old.id);
        if (i.shares != null && i.shares !== old.shares) {
          oldInvestors.push(old);
          await d.investors.update(old.id, { shares: i.shares });
        }
      } else {
        const id = await d.investors.add({ name: i.name, shares: i.shares ?? 0, color: PALETTE_COLORS[((ledger.investors.length + made.investors.length) * 5) % PALETTE_COLORS.length] });
        investorIds.set(i.key, id);
        made.investors.push(id);
      }
    }
    for (const c of plan.categories) {
      const id = await d.categories.add({ name: c.name, kind: c.kind, icon: iconKey('circle-ellipsis'), color: PALETTE.gray });
      categoryIds.set(c.key, id);
      made.categories.push(id);
    }
    const txIds = (await d.txs.bulkAdd(
      plan.txs.map((t) => ({
        type: t.type, amount: t.amount, name: t.name, date: t.date, accountId: accountIds.get(t.account)!, tagIds: [], source: 'csv' as const, hash: t.hash,
        ...(t.to ? { toAccountId: accountIds.get(t.to)! } : {}),
        ...(t.category || t.categoryId ? { categoryId: t.category ? categoryIds.get(t.category) : t.categoryId } : {}),
        ...(t.investor ? { investorId: investorIds.get(t.investor)! } : {}),
        ...(t.note ? { note: t.note } : {}),
      })),
      { allKeys: true },
    )) as number[];

    const undo = () => d.transaction('rw', tables, async () => {
      await d.txs.bulkDelete(txIds);
      await d.accounts.bulkDelete(made.accounts);
      await d.investors.bulkDelete(made.investors);
      await d.categories.bulkDelete(made.categories);
      for (const a of oldAccounts) await d.accounts.put(a);
      for (const i of oldInvestors) await d.investors.put(i);
    });
    return { added: txIds.length, accounts: made.accounts.length, undo };
  });
}
