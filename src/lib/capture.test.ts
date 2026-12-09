import { describe, expect, it } from 'vitest';
import { capturedToParsed, isEcho, looksLikeMoneyApp, providerForApp, pruneEchoes, type Echo } from './capture';
import type { CapturedItem } from './native';

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime();
const item = (p: Partial<CapturedItem>): CapturedItem => ({ id: 'x', channel: 'sms', source: '', label: '', text: '', time: at(2026, 10, 5), ...p });

describe('providerForApp', () => {
  it('matches well-known package names', () => {
    expect(providerForApp({ package: 'com.f1soft.esewa', label: 'eSewa' })?.id).toBe('esewa');
    expect(providerForApp({ package: 'com.phonepe.app', label: 'PhonePe' })?.id).toBe('phonepe');
    expect(providerForApp({ package: 'com.sbi.lotusintouch', label: 'YONO SBI' })?.id).toBe('sbi');
    expect(providerForApp({ package: 'com.google.android.apps.nbu.paisa.user', label: 'Google Pay' })?.id).toBe('gpay');
  });
  it('falls back to the app name', () => {
    expect(providerForApp({ package: 'com.f1soft.nabil', label: 'Nabil Bank' })?.id).toBe('nabil');
    expect(providerForApp({ package: 'com.example.gibl', label: 'Global IME Smart' })?.id).toBe('gibl');
    expect(providerForApp({ package: 'np.com.nic', label: 'NIC ASIA MoBank' })?.id).toBe('nicasia');
  });
  it('ignores unrelated apps', () => {
    expect(providerForApp({ package: 'com.whatsapp', label: 'WhatsApp' })).toBeUndefined();
    expect(providerForApp({ package: 'com.spotify.music', label: 'Spotify' })).toBeUndefined();
  });
});

describe('looksLikeMoneyApp', () => {
  it('flags banking and payment apps only', () => {
    expect(looksLikeMoneyApp({ package: 'com.acme.mbank', label: 'Acme Mobile Banking' })).toBe(true);
    expect(looksLikeMoneyApp({ package: 'com.acme.wallet', label: 'Acme' })).toBe(true);
    expect(looksLikeMoneyApp({ package: 'com.android.camera', label: 'Camera' })).toBe(false);
  });
});

describe('capturedToParsed', () => {
  it('reads an SMS and uses the sender to find the bank', () => {
    const p = capturedToParsed(item({ source: 'VM-HDFCBK', text: 'Rs.450.00 debited from A/c **1234 to VPA swiggy@icici (UPI Ref No 627712345678)' }));
    expect(p).toMatchObject({ amount: 450, type: 'expense', provider: 'hdfc', ref: '627712345678' });
  });
  it('uses the day the alert arrived when the text has no date', () => {
    const p = capturedToParsed(item({ channel: 'app', source: 'com.f1soft.esewa', text: 'Payment successful. You have paid NPR 1,280.00 to Bhatbhateni Supermarket', time: at(2026, 9, 30, 23) }), 'esewa');
    expect(p).toMatchObject({ amount: 1280, type: 'expense', date: '2026-09-30', provider: 'esewa' });
  });
  it('prefers a date written in the text', () => {
    const p = capturedToParsed(item({ text: 'Your A/C 0012345678901 has been debited by NPR 450.00 on 05-10-2026 for QR payment to HIMALAYAN JAVA. -Nabil Bank', time: at(2026, 10, 7) }));
    expect(p?.date).toBe('2026-10-05');
  });
  it('drops OTPs and non-payments', () => {
    expect(capturedToParsed(item({ text: 'Your OTP for payment of Rs 500 is 123456' }))).toBeNull();
    expect(capturedToParsed(item({ channel: 'app', text: 'Get flat 20% cashback, offer valid till Sunday. T&C apply' }))).toBeNull();
  });
});

describe('isEcho', () => {
  const sms: Echo = { channel: 'sms', amount: 250, type: 'expense', time: 1_000_000 };
  it('spots the same payment reported by the bank SMS and the wallet app', () => {
    expect(isEcho([sms], { channel: 'app', amount: 250, type: 'expense', time: 1_000_000 + 60_000 })).toBe(true);
  });
  it('keeps two real payments', () => {
    expect(isEcho([sms], { channel: 'sms', amount: 250, type: 'expense', time: 1_000_000 + 60_000 })).toBe(false);
    expect(isEcho([sms], { channel: 'app', amount: 250, type: 'income', time: 1_000_000 })).toBe(false);
    expect(isEcho([sms], { channel: 'app', amount: 251, type: 'expense', time: 1_000_000 })).toBe(false);
    expect(isEcho([sms], { channel: 'app', amount: 250, type: 'expense', time: 1_000_000 + 60 * 60_000 })).toBe(false);
  });
  it('forgets after a day', () => {
    expect(pruneEchoes([sms], 1_000_000 + 25 * 60 * 60_000)).toEqual([]);
  });
});
