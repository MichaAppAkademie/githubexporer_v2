import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const proxy = { '/api': 'http://127.0.0.1:8000' };
const root = realpathSync(fileURLToPath(new URL('.', import.meta.url)));

// Vite and esbuild must resolve dependency paths from the same directory
// when npm starts the dev server through a Windows junction.
if (process.platform === 'win32' && realpathSync(process.cwd()) === root) {
  process.chdir(root);
}

export default defineConfig({
  root,
  optimizeDeps: { include: ['highlight.js/lib/common', 'idb', 'zod', 'marked', 'dompurify', 'mermaid'] },
  server: { proxy },
  preview: { proxy },
});
