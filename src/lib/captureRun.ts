import { ingest, resolve } from './automation';
import { getSettings, setSettings } from './format';
import { capturedToParsed, isEcho, pruneEchoes, type Echo } from './capture';
import { Capture, isNative, type CapturedItem } from './native';
import type { Parsed } from './parse';

const ECHO_KEY = 'khata-capture-echo';

const loadEchoes = (): Echo[] => {
  try {
    const v = JSON.parse(localStorage.getItem(ECHO_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const saveEchoes = (list: Echo[]) => {
  try {
    localStorage.setItem(ECHO_KEY, JSON.stringify(pruneEchoes(list, Date.now())));
  } catch {
    // storage full or blocked: echo detection just forgets
  }
};

export interface DrainResult {
  added: Parsed[];
  review: number;
}

let inflight: Promise<DrainResult> | null = null;

/**
 * Files every alert the Android app has queued. Runs one at a time. Alerts that aren't payments are
 * dropped, foreign-currency ones go to the review list, and ones that can't be filed yet (no
 * account at all) stay queued for next time.
 */
export function drainCaptures(): Promise<DrainResult> {
  if (!isNative()) return Promise.resolve({ added: [], review: 0 });
  inflight ??= run().finally(() => (inflight = null));
  return inflight;
}

async function run(): Promise<DrainResult> {
  const { items } = await Capture.pending();
  if (!items.length) return { added: [], review: 0 };
  const s = getSettings();
  const appProvider = new Map((s.captureApps ?? []).map((a) => [a.pkg, a.provider]));
  const echoes = loadEchoes();
  const done: string[] = [];
  const review: string[] = [];
  const keep: { item: CapturedItem; p: Parsed }[] = [];

  for (const item of [...items].sort((a, b) => a.time - b.time)) {
    const p = capturedToParsed(item, appProvider.get(item.source));
    if (!p) {
      done.push(item.id);
      continue;
    }
    if (p.foreign) {
      review.push(item.text);
      done.push(item.id);
      continue;
    }
    const echo: Echo = { channel: item.channel, amount: p.amount, type: p.type, time: item.time };
    if (isEcho(echoes, echo)) {
      done.push(item.id);
      continue;
    }
    echoes.push(echo);
    keep.push({ item, p });
  }

  const rows = await resolve(keep.map((k) => k.p));
  const filable = rows.filter((r) => r.accountId);
  const { added } = await ingest(filable, 'sms');
  rows.forEach((r, i) => {
    if (r.accountId) done.push(keep[i].item.id);
  });

  saveEchoes(echoes);
  if (review.length) setSettings({ captureReview: [...(getSettings().captureReview ?? []), ...review].slice(-50) });
  await Capture.ack({ ids: done });
  return { added: added ? filable.filter((r) => !r.duplicate).slice(0, added) : [], review: review.length };
}
