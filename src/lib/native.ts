import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/** True inside the Android app; false in a browser or the installed web app. */
export const isNative = () => Capacitor.isNativePlatform();
export const isAndroidApp = () => Capacitor.getPlatform() === 'android';

/** An alert the Android app captured and queued (an SMS, or a notification from a bank or wallet app). */
export interface CapturedItem {
  id: string;
  channel: 'sms' | 'app';
  /** SMS sender ID ("VM-HDFCBK") or the app's package name. */
  source: string;
  /** SMS sender, or the app's name as shown on the phone. */
  label: string;
  text: string;
  /** Epoch milliseconds. */
  time: number;
}

export interface CaptureStatus {
  smsPermission: boolean;
  smsEnabled: boolean;
  notificationAccess: boolean;
  listenerConnected: boolean;
  appsEnabled: boolean;
  packages: string[];
  postNotifications: boolean;
  pending: number;
  sdk: number;
}

export interface PhoneApp {
  package: string;
  label: string;
}

export interface InboxMessage {
  sender: string;
  text: string;
  time: number;
}

/** Native side: android/app/src/main/java/app/khata/ledger/capture/CapturePlugin.java */
export interface KhataCapturePlugin {
  status(): Promise<CaptureStatus>;
  setConfig(o: { smsEnabled?: boolean; appsEnabled?: boolean; packages?: string[] }): Promise<CaptureStatus>;
  requestSms(): Promise<{ granted: boolean }>;
  requestNotify(): Promise<{ granted: boolean }>;
  readInbox(o?: { days?: number; limit?: number }): Promise<{ messages: InboxMessage[] }>;
  openNotificationAccess(): Promise<void>;
  openAppSettings(): Promise<void>;
  listApps(): Promise<{ apps: PhoneApp[] }>;
  pending(): Promise<{ items: CapturedItem[] }>;
  ack(o: { ids: string[] }): Promise<void>;
  addListener(event: 'pending', fn: () => void): Promise<PluginListenerHandle>;
}

export const Capture = registerPlugin<KhataCapturePlugin>('KhataCapture');
