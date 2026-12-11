import { bookFor, ingest, resolve, type Resolved } from './automation';
import { dbFor } from '../db';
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
let again = false;

/**
 * Files every alert the Android app has queued. Runs one at a time; a call that arrives mid-run
 * (a second alert a moment after the first) schedules one more pass, so nothing waits for the
 * next resume. Alerts that aren't payments are dropped, foreign-currency ones go to the review
 * list, and ones that can't be filed yet (no account at all) stay queued for next time.
 */
export function drainCaptures(): Promise<DrainResult> {
  if (!isNative()) return Promise.resolve({ added: [], review: 0 });
  if (inflight) {
    again = true;
    return inflight;
  }
  inflight = (async () => {
    const total: DrainResult = { added: [], review: 0 };
    do {
      again = false;
      const r = await run();
      total.added.push(...r.added);
      total.review += r.review;
    } while (again);
    return total;
  })().finally(() => (inflight = null));
  return inflight;
}

async function run(): Promise<DrainResult> {
  const { items } = await Capture.pending();
  if (!items.length) return { added: [], review: 0 };
  const s = getSettings();
  const appProvider = new Map((s.captureApps ?? []).map((a) => [a.pkg, a.provider]));
  const filed = loadEchoes();
  const done: string[] = [];
  const review: string[] = [];
  const keep: { item: CapturedItem; p: Parsed; echo: Echo }[] = [];
  // echo items whose partner is in this batch: acked only if that partner gets filed
  const echoOf = new Map<string, number>();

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
    const echo: Echo = { channel: item.channel, source: item.source, amount: p.amount, type: p.type, time: item.time };
    if (isEcho(filed, echo)) {
      done.push(item.id);
      continue;
    }
    const partner = keep.findIndex((k) => isEcho([k.echo], echo));
    if (partner >= 0) {
      echoOf.set(item.id, partner);
      continue;
    }
    keep.push({ item, p, echo });
  }

  const books = await bookFor(keep.map((k) => k.p));
  const rows: Resolved[] = [];
  const inserted: Resolved[] = [];
  for (const book of ['personal', 'company'] as const) {
    const mine = keep.flatMap((k, i) => (books[i] === book ? [i] : []));
    if (!mine.length) continue;
    const found = await resolve(mine.map((i) => keep[i].p), undefined, dbFor(book));
    mine.forEach((i, j) => (rows[i] = found[j]));
    inserted.push(...(await ingest(found, 'sms', true, dbFor(book))).inserted);
  }
  rows.forEach((r, i) => {
    if (!r.accountId) return;
    done.push(keep[i].item.id);
    filed.push(keep[i].echo);
  });
  for (const [id, partner] of echoOf) if (rows[partner].accountId) done.push(id);

  saveEchoes(filed);
  if (review.length) setSettings({ captureReview: [...(getSettings().captureReview ?? []), ...review].slice(-50) });
  await Capture.ack({ ids: done });
  return { added: inserted, review: review.length };
}
