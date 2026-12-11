import { dbFor, TABLES, type KhataDb, type Tx } from '../db';
import { getSettings, setSettings, type Settings } from './format';
import { roast } from './icons';

const BACKUP_TABLES = TABLES.filter((t) => t !== 'kv');
type RowData = Record<string, unknown>;
type Tables = Record<string, RowData[]>;

// receipts are Blobs, which JSON can't hold; they travel as data URLs inside the backup
const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result as string);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(b);
});
function fromDataUrl(u: string): Blob | undefined {
  const m = /^data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(u);
  if (!m) return undefined;
  try {
    const bin = atob(m[2].replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  } catch {
    return undefined;
  }
}

async function dump(d: KhataDb) {
  const out: Record<string, unknown> = {};
  for (const t of BACKUP_TABLES) out[t] = await d.table(t).toArray();
  out.txs = await Promise.all((out.txs as Tx[]).map(async (t) => (t.photo ? { ...t, photo: await toDataUrl(t.photo) } : t)));
  return out;
}

/** Everything in both books as one JSON file. Personal tables stay at the top level, where version 3 backups kept them. */
export async function makeBackup() {
  return JSON.stringify({
    app: 'khata', version: 4, created: new Date().toISOString(), settings: getSettings(),
    ...(await dump(dbFor('personal'))),
    company: getSettings().company ? await dump(dbFor('company')) : undefined,
  });
}

export interface Backup {
  created?: string;
  personal: Tables;
  /** Missing in backups made before there was a company book. */
  company?: Tables;
  settings: Partial<Settings>;
  /** Rows left out because they couldn't be used. */
  dropped: number;
}

const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown) => typeof v === 'string';
/** What a row needs before the app can show it without breaking. */
const USABLE: Record<string, (r: RowData) => boolean> = {
  accounts: (r) => isText(r.name) && isNum(r.opening),
  categories: (r) => isText(r.name) && (r.kind === 'expense' || r.kind === 'income'),
  txs: (r) => isNum(r.amount) && isDate(r.date) && isText(r.name) && isNum(r.accountId) && ['expense', 'income', 'transfer', 'invest', 'payout'].includes(r.type as string),
  budgets: (r) => isNum(r.limit) && Array.isArray(r.categoryIds),
  goals: (r) => isNum(r.target) && Array.isArray(r.contributions),
  recurring: (r) => isNum(r.amount) && isDate(r.nextDate),
  loans: (r) => isNum(r.amount) && Array.isArray(r.payments),
  splits: (r) => Array.isArray(r.parts),
  investors: (r) => isText(r.name) && isNum(r.shares),
};

/** Reads a backup file, or throws when it isn't one. Nothing is written yet. */
export function readBackup(text: string): Backup {
  const data = JSON.parse(text) as RowData;
  if (!data || typeof data !== 'object' || data.app !== 'khata' || !Array.isArray(data.txs) || !Array.isArray(data.accounts)) throw new Error('not a backup');
  let dropped = 0;
  const tables = (src: RowData): Tables => Object.fromEntries(BACKUP_TABLES.map((t) => {
    const all = Array.isArray(src[t]) ? (src[t] as unknown[]) : [];
    const rows = all.filter((r): r is RowData => !!r && typeof r === 'object' && (USABLE[t]?.(r as RowData) ?? true));
    dropped += all.length - rows.length;
    return [t, rows.map((r) => {
      const { photo, ...rest } = r;
      const row: RowData = t === 'txs' ? { ...rest, tagIds: Array.isArray(rest.tagIds) ? rest.tagIds : [] } : { ...r };
      if (typeof row.color === 'string') row.color = roast(row.color);
      const blob = t === 'txs' && typeof photo === 'string' ? fromDataUrl(photo) : undefined;
      return blob ? { ...row, photo: blob } : row;
    })];
  }));
  const company = data.company && typeof data.company === 'object' ? tables(data.company as RowData) : undefined;
  return {
    created: typeof data.created === 'string' ? data.created.slice(0, 10) : undefined,
    personal: tables(data),
    company,
    settings: data.settings && typeof data.settings === 'object' ? (data.settings as Partial<Settings>) : {},
    dropped,
  };
}

async function fill(d: KhataDb, tables: Tables) {
  await d.transaction('rw', BACKUP_TABLES.map((t) => d.table(t)), async () => {
    for (const t of BACKUP_TABLES) {
      await d.table(t).clear();
      if (tables[t]?.length) await d.table(t).bulkAdd(tables[t]);
    }
  });
}

/** Replaces the personal book, and the company book when the backup has one. An older backup leaves the company alone. */
export async function applyBackup(b: Backup) {
  await fill(dbFor('personal'), b.personal);
  if (b.company) await fill(dbFor('company'), b.company);
  const now = getSettings();
  const { book: _book, ...saved } = b.settings;
  setSettings({ ...saved, company: b.company ? saved.company ?? now.company : now.company, shelf: undefined, lastAccountId: undefined, lastCategoryByType: undefined, linkKey: saved.linkKey || now.linkKey, onboarded: true });
}
