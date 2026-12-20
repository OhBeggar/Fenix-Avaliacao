import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  configFile: false,
  plugins: [svelte()],
  build: {
    outDir: path.join(root, 'static', 'audicao-offline', 'assets'),
    cssCodeSplit: false,
    rollupOptions: {
      input: path.join(root, 'svelte', 'offline', 'main.js'),
      output: { codeSplitting: false, entryFileNames: 'workspace.js', assetFileNames: 'workspace[extname]' },
    },
  },
});
