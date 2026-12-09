import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

export default defineConfig(({ mode }) => {
  const backendTarget = loadEnv(mode, '.', '').PREBI_G1_BACKEND_URL || 'http://127.0.0.1:8000'
  return {
    plugins: [
      react(),
      ...(mode === 'demo' ? [{
        name: 'prebi-demo-entry',
        transformIndexHtml: {
          order: 'pre' as const,
          handler: (html: string) => html.replace('/src/main.tsx', '/src/demoEntry.tsx').replace(
            '<meta charset="UTF-8" />',
            `<meta charset="UTF-8" /><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' data:; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'">`,
          ),
        },
        generateBundle() {
          for (const [source, fileName] of [
            ['public/PReBi_Logo.png', 'PReBi_Logo.png'],
            ['public/ph-ludwigsburg-logo.png', 'ph-ludwigsburg-logo.png'],
            ['public/fonts/Figtree/Figtree-Regular.ttf', 'fonts/Figtree/Figtree-Regular.ttf'],
            ['public/fonts/Figtree/OFL.txt', 'fonts/Figtree/OFL.txt'],
            ['licenses/JSZip-LICENSE.markdown', 'licenses/JSZip-LICENSE.markdown'],
            ['licenses/THIRD_PARTY_NOTICES.txt', 'THIRD_PARTY_NOTICES.txt'],
          ]) this.emitFile({ type: 'asset', fileName, source: readFileSync(source) })
        },
      } satisfies Plugin] : []),
    ],
    base: './',
    define: { __PREBI_DEMO__: JSON.stringify(mode === 'demo') },
    build: { copyPublicDir: mode !== 'demo' },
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