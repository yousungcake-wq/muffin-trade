import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 상대 경로: 커스텀 도메인(/)과 github.io/muffin-trade/ 양쪽에서 동작 (해시 라우팅이라 가능)
export default defineConfig({
  plugins: [react()],
  base: './',
});
