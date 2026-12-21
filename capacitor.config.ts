import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.granvia.folio',
  appName: 'Folio',
  webDir: 'dist',
  android: {
    allowMixedContent: false
  }
};

export default config;
