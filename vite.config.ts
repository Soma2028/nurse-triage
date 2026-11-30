/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

/**
 * pdf.js が PDF を描くときに読むファイル（日本語の文字の対応表 cmaps・PDF に入っていない標準のフォント）を
 * /pdfjs/ に置く。ビルドでは dist/pdfjs/ に書き出し、開発中は node_modules から返す
 */
function pdfjsAssets(): Plugin {
  const root = join(import.meta.dirname, 'node_modules/pdfjs-dist')
  const dirs = ['cmaps', 'standard_fonts']
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0])
        const [dir, name] = path.replace(/^\//, '').split('/')
        if (!dirs.includes(dir) || !name || name.includes('..')) return next()
        try {
          res.end(readFileSync(join(root, dir, name)))
        } catch {
          next()
        }
      })
    },
    generateBundle() {
      for (const dir of dirs) {
        for (const name of readdirSync(join(root, dir))) {
          if (name.startsWith('LICENSE')) continue
          this.emitFile({
            type: 'asset',
            fileName: `pdfjs/${dir}/${name}`,
            source: readFileSync(join(root, dir, name)),
          })
        }
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsAssets()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'api/**/*.test.ts'],
    // 日付の境界をテストするので、どの環境でも日本時間で実行する
    env: { TZ: 'Asia/Tokyo' },
  },
})
