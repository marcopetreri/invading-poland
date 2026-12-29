import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './', // percorsi relativi: il sito sta in una sottocartella di GitHub Pages
  build: { target: 'es2022', rollupOptions: { input: ['index.html', 'try/index.html'] } },
  worker: { format: 'es' },
})
