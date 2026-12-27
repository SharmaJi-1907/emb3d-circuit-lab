import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/** The desktop app's rules. The built page is served with them, so the browser tests notice anything they forbid. */
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'";

export default defineConfig({
  server: { port: 3100, strictPort: true },
  preview: { port: 3100, strictPort: true, headers: { 'Content-Security-Policy': CSP } },
  worker: { format: 'es' },
  build: {
    target: 'esnext',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    // The window, and a page with the 3D model of every part side by side. Neither is in the desktop app.
    rolldownOptions: { input: ['./dev/index.html', './dev/sheet.html'].map((page) => fileURLToPath(new URL(page, import.meta.url))) },
  },
});
