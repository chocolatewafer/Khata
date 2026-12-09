import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.khata.ledger',
  appName: 'Khata',
  webDir: 'dist',
  android: {
    // the ledger never loads remote content; keep the WebView strict
    allowMixedContent: false,
  },
};

export default config;
