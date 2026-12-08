import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './', // relative paths, so the built "dist" folder works from any sub-folder
  build: { target: 'esnext' }, // pdf.js uses modern JS (top-level await)
  optimizeDeps: { esbuildOptions: { target: 'esnext' } },
});
