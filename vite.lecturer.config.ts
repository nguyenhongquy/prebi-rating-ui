import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const root = process.cwd()
const frontendCommit = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
}).trim()
const frontendWorktreeClean = execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], {
  cwd: root,
  encoding: 'utf8',
}).trim() === ''

if (!/^[0-9a-f]{40}$/.test(frontendCommit)) {
  throw new Error('Could not establish the frontend Git revision for the lecturer build manifest.')
}

function lecturerBuildAssets(): Plugin {
  return {
    name: 'prebi-lecturer-build-assets',
    generateBundle() {
      for (const asset of ['PReBi_Logo.png', 'ph-ludwigsburg-logo.png']) {
        this.emitFile({
          type: 'asset',
          fileName: asset,
          source: readFileSync(resolve(root, 'public', asset)),
        })
      }
      this.emitFile({
        type: 'asset',
        fileName: 'fonts/Figtree/Figtree-Regular.ttf',
        source: readFileSync(resolve(root, 'public/fonts/Figtree/Figtree-Regular.ttf')),
      })
      this.emitFile({
        type: 'asset',
        fileName: 'prebi-build-manifest.json',
        source: JSON.stringify({
          build_variant: 'lecturer-pilot',
          frontend_commit: frontendCommit,
          frontend_worktree_clean: frontendWorktreeClean,
        }, null, 2),
      })
    },
  }
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react(), lecturerBuildAssets()],
  resolve: {
    alias: [{
      find: /^\.\/AppShell$/,
      replacement: resolve(root, 'src/LecturerPilotAppShell.tsx'),
    }],
  },
  build: {
    outDir: 'dist-lecturer-pilot',
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(root, 'lecturer.html'),
    },
  },
})
