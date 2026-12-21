interface CapacitorConfigLike {
  appId: string;
  appName: string;
  webDir: string;
  server?: {
    androidScheme?: 'http' | 'https';
    cleartext?: boolean;
  };
  android?: {
    allowMixedContent?: boolean;
    backgroundColor?: string;
  };
}

const config: CapacitorConfigLike = {
  appId: 'com.uniprint.engine',
  appName: 'UniPrint Engine',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true, // Required for local HTTP IPP (port 631) printers on private LANs.
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#0A0D12',
  },
};

export default config;
