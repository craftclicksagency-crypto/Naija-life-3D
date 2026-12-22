import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.craftclicks.naijalife3d',
  appName: 'Naija Life 3D',
  // the device test build has its own folder, so it never replaces the normal build
  webDir: process.env.NAIJA_WEB_DIR ?? 'dist',
  backgroundColor: '#0e151e'
};

export default config;
