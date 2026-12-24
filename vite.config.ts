import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  plugins: [
    react(), tailwind(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Postmortem: chess game review', short_name: 'Postmortem', id: './', start_url: './', display: 'standalone',
        description: 'Free, private, engine-powered chess game review.', background_color: '#161815', theme_color: '#161815',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm,json}'],
        globIgnores: ['engine/stockfish-19-single.*'], // 95 MB: cached on first use instead
        maximumFileSizeToCacheInBytes: 5e6,
        runtimeCaching: [{ urlPattern: /\/engine\/stockfish-19-single\./, handler: 'CacheFirst', options: { cacheName: 'full-engine' } }],
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['test/**/*.test.{ts,tsx}'], testTimeout: 60000 },
})
