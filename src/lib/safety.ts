import Dexie from 'dexie';
import { dbFor } from '../db';
import { applyBackup, makeBackup, readBackup } from './backup';
import { isNative } from './native';

/**
 * A copy of both ledgers as plain files in the app's private folder. If a phone dies in the middle of a
 * write, the WebView can find its database damaged and quietly replace it with an empty one. On the next
 * start the copy is put back. The website has no such folder, so there it's the backup file that helps.
 *
 * Two files take turns, so a save cut short can only spoil the older one.
 */
const SLOTS = ['safety-a.json', 'safety-b.json'] as const;
const MARK = 'safety';
const QUIET_MS = 20_000;

export interface SafetyFiles {
  read(name: string): Promise<string | undefined>;
  write(name: string, text: string): Promise<void>;
}

const phoneFiles: SafetyFiles = {
  async read(name) {
    const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
    try {
      return (await Filesystem.readFile({ path: name, directory: Directory.Data, encoding: Encoding.UTF8 })).data as string;
    } catch {
      return undefined;
    }
  },
  async write(name, text) {
    const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
    await Filesystem.writeFile({ path: name, data: text, directory: Directory.Data, encoding: Encoding.UTF8 });
  },
};

/** Readable copies, newest first. */
async function copies(files: SafetyFiles) {
  const found = await Promise.all(SLOTS.map(async (slot) => {
    const text = await files.read(slot);
    if (!text) return undefined;
    try {
      const backup = readBackup(text);
      return { slot, backup, at: String((JSON.parse(text) as { created?: string }).created ?? '') };
    } catch {
      return undefined;
    }
  }));
  return found.filter((c) => c !== undefined).sort((a, b) => (a.at < b.at ? 1 : -1));
}

/**
 * Run before anything reads or writes the ledger. Every ledger carries a mark; one without it is either
 * brand new (no copy exists yet) or a replacement for a lost one. Returns the copy's date when it was put back.
 */
export async function recover(files: SafetyFiles = phoneFiles): Promise<string | undefined> {
  const { kv } = dbFor('personal');
  if (await kv.get(MARK)) return undefined;
  const [newest] = await copies(files);
  if (newest) await applyBackup(newest.backup);
  // last, so a restore that is cut short starts over next time
  await kv.put({ key: MARK, value: Date.now() });
  return newest?.at;
}

const other = (slot?: string) => (slot === SLOTS[0] ? SLOTS[1] : SLOTS[0]);

let last = '';
let next: (typeof SLOTS)[number] | undefined;
let busy: Promise<void> | undefined;

/** Saves the ledgers over the older copy, unless nothing changed since the last save. */
export async function saveCopy(files: SafetyFiles = phoneFiles) {
  while (busy) await busy;
  busy = (async () => {
    const text = await makeBackup();
    const same = text.replace(/"created":"[^"]*",/, '');
    if (same === last) return;
    if (!next) next = other((await copies(files))[0]?.slot);
    await files.write(next, text);
    last = same;
    next = other(next);
  })().finally(() => (busy = undefined));
  return busy;
}

/** Puts a lost ledger back, then keeps the copy fresh: shortly after changes, and when the app is left. */
export async function initSafety(): Promise<string | undefined> {
  if (!isNative()) return undefined;
  const restored = await recover();
  let timer = 0;
  let dirty = true;
  const save = () => {
    clearTimeout(timer);
    timer = 0;
    if (!dirty) return;
    dirty = false;
    saveCopy().catch(() => (dirty = true));
  };
  Dexie.on('storagemutated', () => {
    dirty = true;
    if (!timer) timer = window.setTimeout(save, QUIET_MS);
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());
  timer = window.setTimeout(save, QUIET_MS);
  return restored;
}
