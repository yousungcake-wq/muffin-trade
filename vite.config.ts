import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 커스텀 도메인(muffin.tarte.eat) 기준이라 base 는 '/'
export default defineConfig({
  plugins: [react()],
  base: '/',
});
