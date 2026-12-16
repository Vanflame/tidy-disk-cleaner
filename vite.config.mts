import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(({ command }) => {
  // The add-on screen is used by the dev server, and by builds only when TIDY_PRO=1,
  // so a normal release build never bundles it.
  const addon = at('../tidy-pro/ui/index.tsx');
  const withAddon = existsSync(addon) && (command === 'serve' || process.env.TIDY_PRO === '1');
  return {
    root: 'src/renderer',
    base: './',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@pro-ui': withAddon ? addon : at('./src/renderer/src/components/ProLocked.tsx') },
      dedupe: ['react', 'react-dom', 'lucide-react'],
    },
    build: {
      outDir: '../../dist/renderer',
      emptyOutDir: true,
    },
    server: {
      port: 5173,
      strictPort: true,
      fs: { allow: [at('.'), at('../tidy-pro/ui')] },
    },
  };
});
