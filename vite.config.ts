import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiProxies = {
  '/api/todoist': {
    target: 'https://api.todoist.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/todoist/, '/api/v1'),
  },
  '/api/pluggy': {
    target: 'https://api.pluggy.ai',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/pluggy/, ''),
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: apiProxies,
  },
  preview: {
    port: 4173,
    proxy: apiProxies,
  },
});
