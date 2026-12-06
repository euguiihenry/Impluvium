import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const todoistProxy = {
  '/api/todoist': {
    target: 'https://api.todoist.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/todoist/, '/api/v1'),
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: todoistProxy,
  },
  preview: {
    port: 4173,
    proxy: todoistProxy,
  },
});
