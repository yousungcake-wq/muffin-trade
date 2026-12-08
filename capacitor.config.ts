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
      // css: 상태표시줄/내비게이션 바 높이를 --safe-area-inset-* 변수로 넣어 준다
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'DARK',
    },
  },
};

export default config;
