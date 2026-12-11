import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import type { Alert } from './alerts';

/**
 * Reminders in the Android and iPhone apps. A WebView has no Notification API, so these are scheduled
 * with the phone and arrive even when Khata is closed.
 */
const CHANNEL = 'reminders';

/** Stable 31-bit id, so scheduling the same reminder again replaces it. */
const idOf = (key: string) => {
  let h = 7;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) || 1;
};

export const nativePermission = async (): Promise<NotificationPermission> => {
  const { display } = await LocalNotifications.checkPermissions();
  return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'default';
};
export const requestNative = async (): Promise<NotificationPermission> => ((await LocalNotifications.requestPermissions()).display === 'granted' ? 'granted' : 'denied');

// not exact: to-the-second alarms would send people to an Android settings page for a permission reminders don't need
const payload = (a: Pick<Alert, 'title' | 'body' | 'url'> & { key?: string }): LocalNotificationSchema =>
  ({ id: idOf(a.key ?? `${a.title}${Date.now()}`), title: a.title, body: a.body, channelId: CHANNEL, extra: { url: a.url }, isExactNotification: false });

let channel: Promise<void> | undefined;
// iOS has no channels and rejects the call
const ready = () => (channel ??= LocalNotifications.createChannel({ id: CHANNEL, name: 'Reminders', importance: 3 }).catch(() => undefined));

export async function showNative(a: Pick<Alert, 'title' | 'body' | 'url'> & { key?: string }) {
  await ready();
  await LocalNotifications.schedule({ notifications: [payload(a)] });
  return true;
}

/** Replaces every reminder still waiting with this list. */
export async function scheduleNative(list: (Alert & { at: Date })[]) {
  await ready();
  const { notifications: old } = await LocalNotifications.getPending();
  if (old.length) await LocalNotifications.cancel({ notifications: old.map(({ id }) => ({ id })) });
  const now = Date.now();
  // iOS keeps at most 64
  const next = list.filter((a) => a.at.getTime() > now).sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 60);
  if (next.length) await LocalNotifications.schedule({ notifications: next.map((a) => ({ ...payload(a), schedule: { at: a.at, allowWhileIdle: true } })) });
}

export const onNativeTap = (open: (url: string) => void) =>
  LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => open((notification.extra as { url?: string } | undefined)?.url ?? '/'));
