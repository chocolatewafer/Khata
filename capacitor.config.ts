import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.khata.ledger',
  appName: 'Khata',
  webDir: 'dist',
  android: {
    // the ledger never loads remote content; keep the WebView strict
    allowMixedContent: false,
  },
  ios: {
    // pages pad themselves for the notch and home bar
    contentInset: 'never',
  },
  plugins: {
    LocalNotifications: { smallIcon: 'ic_stat_khata', iconColor: '#9C4A2F' },
  },
};

export default config;
