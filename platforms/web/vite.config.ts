import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const repo = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url))

export default defineConfig({
  // The repo's shared assets/ folder is served as-is at the site root:
  // assets/models/marker.glb -> /models/marker.glb
  publicDir: repo('assets'),
  resolve: {
    alias: { '@shared': repo('shared/src/index.ts') }
  },
  // Bind to 127.0.0.1 explicitly: some machines map 'localhost' elsewhere in /etc/hosts.
  server: {
    host: '127.0.0.1',
    port: 5173,
    fs: { allow: [repo('.')] }
  },
  preview: { host: '127.0.0.1', port: 4173 },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000 // three.js alone is ~600 kB
  }
})
