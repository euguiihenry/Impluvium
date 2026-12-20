import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const apiProxies = {
  '/api/pluggy': {
    target: 'https://api.pluggy.ai',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/pluggy/, ''),
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: apiProxies,
  },
  preview: {
    port: 4173,
    proxy: apiProxies,
  },
});
