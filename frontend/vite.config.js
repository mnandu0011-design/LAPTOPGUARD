import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server proxies /api to the Express backend so no CORS or secrets are needed in frontend code.
export default defineConfig({
  plugins: [react()],
  server: {
    fs: { allow: ['..'] }, port: 5173, proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: true } } },
  build: { chunkSizeWarningLimit: 1200 },
});
