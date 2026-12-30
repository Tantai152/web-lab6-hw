import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// @vitejs/plugin-react is pinned to ^4.3.0 (Vite 5 compatible).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
