/**
 * Pure helpers for the Android app's built-in alert capture: matching phone apps to banks and
 * wallets, turning a captured alert into a transaction, and spotting the same payment reported
 * twice (a bank SMS and the wallet app's notification for one UPI payment).
 */
import { parseDate } from './format';
import { parseSms, type Parsed } from './parse';
import { PROVIDERS, type Provider } from './providers';
import type { CapturedItem, PhoneApp } from './native';

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** The bank or wallet a phone app belongs to: by its package name, then by its name on the home screen. */
export function providerForApp(app: PhoneApp, country?: Provider['country']): Provider | undefined {
  const list = country ? [...PROVIDERS.filter((p) => p.country === country), ...PROVIDERS.filter((p) => p.country !== country)] : PROVIDERS;
  return list.find((p) => p.app?.test(app.package))
    ?? list.find((p) => p.match.test(app.label) || app.label.toLowerCase().includes(p.name.toLowerCase()));
}

/** Apps that are probably about money, offered under "Other apps" when they don't match a known bank. */
export const looksLikeMoneyApp = (app: PhoneApp) =>
  /\b(bank|banking|pay|wallet|upi|money|finance|card|cash|remit|mobank|smart)\b/i.test(app.label) || /bank|pay|wallet|upi/i.test(app.package);

/**
 * A captured alert as a transaction, or null when it isn't a completed payment. Alerts without a
 * date in the text take the day they arrived (they may be filed a day later, when Khata next opens).
 */
export function capturedToParsed(item: CapturedItem, appProvider?: string): Parsed | null {
  const p = parseSms(item.text, item.channel === 'sms' ? item.source : '');
  if (!p) return null;
  // banks text from a sender name; "I sent you Rs 500" from a phone number is a person, not a bank
  if (item.channel === 'sms' && /^\+?\d{10,}$/.test(item.source.replace(/[\s-]/g, '')) && !p.ref && !p.last4 && !p.provider) return null;
  const date = parseDate(item.text) ?? (item.time > 0 ? isoOf(item.time) : p.date);
  return { ...p, date, provider: item.channel === 'app' && appProvider ? appProvider : p.provider, at: item.time > 0 ? item.time : undefined };
}

export interface Echo {
  channel: CapturedItem['channel'];
  /** The app that reported it; two apps can announce one payment. */
  source?: string;
  amount: number;
  type: Parsed['type'];
  time: number;
}

export const ECHO_WINDOW = 15 * 60 * 1000;

/** The same amount, same direction, reported through the other channel or by another app within a few minutes. */
export const isEcho = (recent: Echo[], e: Echo, window = ECHO_WINDOW) =>
  recent.some((r) => (r.channel !== e.channel || (e.channel === 'app' && !!r.source && r.source !== e.source)) && r.type === e.type && Math.abs(r.amount - e.amount) < 0.005 && Math.abs(r.time - e.time) <= window);

/** Keeps the last day of echoes, newest last, at most 100. */
export const pruneEchoes = (list: Echo[], now: number) => list.filter((r) => now - r.time < 24 * 60 * 60 * 1000).slice(-100);
