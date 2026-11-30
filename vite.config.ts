import { defineConfig } from 'vite';

// base: './' keeps every asset reference relative, so the built dist/ can be
// dropped onto any sub-path (e.g. GitHub Pages /repo-name/) without changes.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    target: 'es2020',
  },
  server: {
    host: true,
    port: 5173,
  },
});
