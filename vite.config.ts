import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 상대 경로: 커스텀 도메인(/)과 github.io/muffin-trade/, 안드로이드 앱 양쪽에서 동작 (해시 라우팅이라 가능)
export default defineConfig({
  plugins: [react()],
  base: './',
  define: {
    // 안드로이드 앱 버전 (CI 에서 APP_VERSION_NAME 지정) — 새 버전 안내에 사용
    __APP_VERSION__: JSON.stringify(process.env.APP_VERSION_NAME ?? 'dev'),
  },
});
