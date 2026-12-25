import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// One self-contained index.html: it opens from disk, from any static host, and offline.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile({ removeViteModuleLoader: true })],
  json: { stringify: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 20000 },
})
