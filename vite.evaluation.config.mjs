import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  configFile: false,
  plugins: [svelte()],
  build: {
    outDir: path.join(root, 'static', 'evaluation-svelte'),
    emptyOutDir: true,
    cssCodeSplit: false,
    rollupOptions: {
      input: path.join(root, 'svelte', 'evaluation', 'main.js'),
      output: {
        entryFileNames: 'evaluation.js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'evaluation.[ext]',
      },
    },
  },
});
