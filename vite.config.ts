import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const backendTarget = loadEnv(mode, '.', '').PREBI_G1_BACKEND_URL || 'http://127.0.0.1:8000'
  return {
    plugins: [
      react(),
      ...(mode === 'demo' ? [{
        name: 'prebi-demo-entry',
        transformIndexHtml: {
          order: 'pre' as const,
          handler: (html: string) => html.replace('/src/main.tsx', '/src/demoEntry.tsx'),
        },
      }] : []),
    ],
    base: './',
    define: { __PREBI_DEMO__: JSON.stringify(mode === 'demo') },
    server: {
      host: '127.0.0.1',
      port: 5174,
      proxy: {
        '/api/g1.1': { target: backendTarget },
        '/api/g1': { target: backendTarget },
        '/api/v2/feedback': { target: backendTarget },
        '/api': { target: 'http://127.0.0.1:8000', rewrite: path => path.replace(/^\/api/, '') },
      },
    },
  }
})