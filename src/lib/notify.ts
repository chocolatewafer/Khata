import { dbFor } from '../db';
import { budgetStatus } from './automation';
import { dueAlerts, type Alert, type AlertInput } from './alerts';
import { getSettings, money, toISO, todayISO, type Book } from './format';
import { appUrl } from './base';
import { isNative } from './native';

export type Snapshot = Omit<AlertInput, 'today' | 'hhmm' | 'loggedToday'>;

// the phone apps answer asynchronously; the last answer is kept so screens can read it at once
let phone: NotificationPermission = 'default';
export const notificationsSupported = () => isNative() || typeof Notification !== 'undefined';
export const permission = (): NotificationPermission => (isNative() ? phone : notificationsSupported() ? Notification.permission : 'denied');
export async function initNotifications() {
  if (isNative()) phone = await (await import('./notifyNative')).nativePermission();
}

const hhmm = () => new Date().toTimeString().slice(0, 5);

/** Everything the background check needs, precomputed so the service worker stays tiny. */
async function snapshot(book: Book): Promise<Snapshot> {
  const s = getSettings();
  const db = dbFor(book);
  const [budgets, recurring, loans, txs] = await Promise.all([db.budgets.toArray(), db.recurring.toArray(), db.loans.toArray(), db.txs.toArray()]);
  return {
    // the "anything to log?" and backup nudges are about the person, so the company book doesn't repeat them
    prefs: book === 'personal' ? s.notify : { ...s.notify, daily: false, backup: false },
    lastBackup: s.lastBackup,
    hasData: txs.length > 0,
    budgets: budgets.map((b) => {
      const st = budgetStatus(b, txs);
      return { id: b.id, name: b.name, spent: st.spent, limit: st.limit, start: st.start };
    }),
    recurring: recurring.map((r) => ({ id: r.id, name: r.name, amount: money(r.amount, { force: true }), nextDate: r.nextDate, active: r.active, type: r.type })),
    loans: loans.map((l) => {
      const left = l.amount - l.payments.reduce((t, p) => t + p.amount, 0);
      return { id: l.id, person: l.person, left: money(left, { force: true }), dueDate: l.dueDate, open: left > 0, direction: l.direction };
    }),
  };
}

/** The service worker that can show notifications, once it's active. On first launch it may still be installing. */
async function activeWorker() {
  if (!navigator.serviceWorker) return undefined;
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  if (!reg) return undefined;
  if (reg.active) return reg;
  const timeout = new Promise<undefined>((r) => setTimeout(() => r(undefined), 4000));
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

/** Returns true if the notification was shown. */
export async function show(a: Pick<Alert, 'title' | 'body' | 'url'> & { key?: string }) {
  const opts = { body: a.body, icon: appUrl('/icons/icon-192.png'), badge: appUrl('/icons/badge.png'), tag: a.key, data: { url: appUrl(a.url) } };
  try {
    if (isNative()) return await (await import('./notifyNative')).showNative(a);
    const reg = await activeWorker();
    if (reg) {
      await reg.showNotification(a.title, opts);
      return true;
    }
    const n = new Notification(a.title, opts);
    n.onclick = () => (window.focus(), (location.href = appUrl(a.url)));
    return true;
  } catch {
    // Android Chrome only allows notifications through a service worker
    return false;
  }
}

/** The next two weeks of reminders, worked out now so the phone can deliver them while Khata is closed. */
export function upcoming(snap: Snapshot, loggedToday: boolean, now = new Date()): (Alert & { at: Date })[] {
  const out: (Alert & { at: Date })[] = [];
  const [h, m] = snap.prefs.time.split(':').map(Number);
  for (let i = 0; i < 14; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h || 0, m || 0);
    // budgets can't change while the app is closed, so they are only announced live
    const due = dueAlerts({ ...snap, prefs: { ...snap.prefs, budgets: false }, today: toISO(day), hhmm: snap.prefs.time, loggedToday: i === 0 && loggedToday });
    // a bill or an unpaid loan shouldn't wait for the evening nudge
    for (const a of due) out.push({ ...a, at: a.key.startsWith('daily') ? at : new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9) });
  }
  // the same loan is "due" on several days: remind once
  const seen = new Set<string>();
  return out.filter((a) => a.at > now && !seen.has(a.key) && seen.add(a.key));
}

/** Stores the snapshot for the service worker and sends any reminder that hasn't been sent yet. */
export async function checkAlerts() {
  const company = getSettings().company;
  const queue: (Alert & { at: Date })[] = [];
  for (const book of company ? (['personal', 'company'] as const) : (['personal'] as const)) {
    const db = dbFor(book);
    const snap = await snapshot(book);
    await db.kv.put({ key: 'snapshot', value: snap });
    if (permission() !== 'granted') continue;
    const label = (a: Alert): Alert => (book === 'company' ? { ...a, key: `co:${a.key}`, title: `${company!.name}: ${a.title}` } : a);
    const today = todayISO();
    const loggedToday = (await db.txs.where('date').equals(today).count()) > 0;
    const fired = new Set<string>(((await db.kv.get('fired'))?.value as string[]) ?? []);
    let due = dueAlerts({ ...snap, today, hhmm: hhmm(), loggedToday });
    if (isNative()) {
      const later = upcoming(snap, loggedToday);
      queue.push(...later.map((a) => ({ ...label(a), at: a.at })));
      // the phone delivers the rest at their own time
      due = due.filter((a) => a.key.startsWith('budget'));
    }
    let sent = 0;
    for (const a of due.filter((a) => !fired.has(a.key))) if (await show(label(a))) (fired.add(a.key), sent++);
    if (sent) await db.kv.put({ key: 'fired', value: [...fired].slice(-300) });
  }
  if (isNative() && permission() === 'granted') await (await import('./notifyNative')).scheduleNative(queue);
}

/** Asks for permission and, where the browser allows it, schedules a background check about twice a day. */
export async function enableNotifications() {
  if (!notificationsSupported()) return 'unsupported' as const;
  const result = isNative() ? (phone = await (await import('./notifyNative')).requestNative()) : await Notification.requestPermission();
  if (result !== 'granted') return result;
  try {
    // `ready` never settles when no worker is registered (dev server, plain http), so don't wait on it
    const reg = isNative() ? undefined : await activeWorker();
    // Chromium, installed app only; elsewhere reminders arrive when the app is opened
    await (reg as unknown as { periodicSync?: { register: (t: string, o: object) => Promise<void> } })?.periodicSync?.register('khata-check', { minInterval: 12 * 3600e3 });
  } catch {
    // not installed or not supported
  }
  await checkAlerts();
  return result;
}
