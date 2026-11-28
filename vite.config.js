import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// npm run build        -> dist/ (para publicar na internet: Vercel, Netlify...)
// npm run build:single -> dist-arquivo-unico/index.html (abre com dois cliques, sem servidor)
export default defineConfig(({ mode }) => {
  const single = mode === 'single'
  return {
    base: './',
    plugins: [react(), ...(single ? [viteSingleFile()] : [])],
    build: {
      outDir: single ? 'dist-arquivo-unico' : 'dist',
      assetsInlineLimit: single ? 100000000 : 4096,
      chunkSizeWarningLimit: 2000,
    },
  }
})
