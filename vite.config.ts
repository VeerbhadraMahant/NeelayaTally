import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'
import firebase from './firebase.json' with { type: 'json' }

const icon = { type: 'image/png', purpose: 'any maskable' }

export default defineConfig({
  plugins: [
    react(),
    // Keeps only the app's own files for offline use, never anything from Google.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Tally', short_name: 'Tally', description: 'Accounts for a small firm, kept in your own Google Sheet',
        lang: 'en-IN', display: 'standalone', start_url: './', background_color: '#f3f4f8', theme_color: '#262b5c',
        icons: [{ src: 'icon-192.png', sizes: '192x192', ...icon }, { src: 'icon-512.png', sizes: '512x512', ...icon }],
      },
    }),
  ],
  // The browser checks run the built app under the same security rules as the live site.
  preview: { headers: Object.fromEntries(firebase.hosting.headers[0].headers.map((h) => [h.key, h.value])) },
  // The client is in India; tests run in that time zone on every machine.
  test: { env: { TZ: 'Asia/Kolkata' }, include: ['tests/**/*.test.{ts,tsx}'] },
})
