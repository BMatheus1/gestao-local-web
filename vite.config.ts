import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [react(), tailwind(), VitePWA({
    registerType: 'prompt',
    manifest: {
      id: '/',
      name: 'Gestão Local',
      short_name: 'Gestão Local',
      description: 'Gestão financeira e empresarial',
      lang: 'pt-BR',
      start_url: '/',
      display: 'standalone',
      theme_color: '#173c36',
      background_color: '#f6f7f4',
      icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
    },
  })],
})
