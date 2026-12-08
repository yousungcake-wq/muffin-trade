import type { CapacitorConfig } from '@capacitor/cli';

// 안드로이드 앱 (GitHub Releases 로 APK 배포). 웹 빌드(dist)를 앱 안에 넣는다.
const config: CapacitorConfig = {
  appId: 'eat.tarte.muffin',
  appName: 'MuffinX',
  webDir: 'dist',
  backgroundColor: '#0e1822',
  android: {
    // 모바일 웹뷰 디버깅은 개발 빌드에서만
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      style: 'DARK',
    },
  },
};

export default config;
