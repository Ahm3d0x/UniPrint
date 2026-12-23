import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.uniprint.engine',
  appName: 'UniPrint Engine',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true, // Required for local HTTP IPP (port 631) printers on private LANs.
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#F4F6F9',
  },
};

export default config;
