import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  // Só nos testes de tela o Supabase é trocado por um backend em memória.
  resolve: mode === 'e2e' ? { alias: [{ find: /^\.\/backend$/, replacement: fileURLToPath(new URL('./tests/e2e/backendMemoria.ts', import.meta.url)) }] } : {},
  build: mode === 'e2e' ? { outDir: 'dist-e2e' } : {},
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Casa Trama · Serviços',
        short_name: 'Casa Trama',
        description: 'Acompanhamento de lavagem, impermeabilização e reparo de tapetes e móveis.',
        lang: 'pt-BR',
        theme_color: '#c4683a',
        background_color: '#f6efe2',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // O app inteiro fica guardado no aparelho para abrir sem internet.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
      },
    }),
  ],
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
}));
