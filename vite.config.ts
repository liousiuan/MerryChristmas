import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'node:path'

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [vue()],
  server: { host: 'localhost' },
  build: {
    outDir: mode === 'studio' ? 'dist-studio' : 'dist',
    rollupOptions: {
      input: mode === 'studio' ? {
        viewer: resolve('index.html'),
        studio: resolve('studio.html'),
      } : resolve('index.html'),
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/')) return 'three'
        },
      },
    },
    // The renderer is cached separately and the handwritten app is substantially smaller.
    chunkSizeWarningLimit: 650,
  },
}))
