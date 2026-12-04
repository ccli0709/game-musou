import path from 'node:path';
import { defineConfig } from 'vite';
import { cmsPlugin } from './vite-plugin-cms.ts';

export default defineConfig({
  base: './',
  plugins: [cmsPlugin()],
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        game: path.resolve(__dirname, 'index.html'),
        admin: path.resolve(__dirname, 'admin.html'),
      },
    },
  },
});
