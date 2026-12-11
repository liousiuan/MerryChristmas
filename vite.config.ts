import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { host: 'localhost' },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/')) return 'three'
        },
      },
    },
    // The renderer is cached separately and the handwritten app is substantially smaller.
    chunkSizeWarningLimit: 650,
  },
})
