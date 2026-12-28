import { defineConfig } from 'vitest/config'

// Percorsi relativi: il sito sta in una sottocartella di GitHub Pages.
export default defineConfig({ base: './', build: { target: 'es2022' }, worker: { format: 'es' } })
