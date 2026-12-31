import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Site único Kima RH (gestão de RH + portal do colaborador) como PWA:
// instalável no telemóvel e no computador, com aviso de nova versão.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.png', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Kima RH',
        short_name: 'Kima RH',
        description: 'Kima RH: gestão de recursos humanos e portal do colaborador.',
        lang: 'pt',
        id: '/',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f4f5f9',
        theme_color: '#7c3aed',
        icons: [
          { src: '/icons/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/pwa-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff,woff2,ico}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/functions\//, /^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        runtimeCaching: [
          {
            // Dados e autenticação vão sempre à rede (nunca em cache).
            urlPattern: /^https:\/\/[^/]+\.supabase\.co\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            // Modelo local de wake word (Sherpa-ONNX KWS ~13 MB) em cache após 1.º load.
            urlPattern: /\/models\/kws\/.+$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'kima-kws-model',
              expiration: { maxEntries: 6, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
  optimizeDeps: {
    exclude: ['@sherpaw/kws'],
    include: [
      '@moeru/eventa',
      '@moeru/eventa/adapters/webworkers',
      '@sherpaw/kws > @moeru/eventa > picomatch',
    ],
  },
  worker: {
    format: 'es',
  },
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  // Configuração recomendada para Tauri: porta fixa e não vigiar a pasta Rust.
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
    // Dev apenas: permite testar via túnel ngrok/outro dispositivo na rede.
    allowedHosts: true,
    // Isolamento cross-origin: o Piper usa WASM multi-thread (3–4× mais rápido)
    // quando `crossOriginIsolated` está activo; sem isto cai para 1 thread.
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
})
