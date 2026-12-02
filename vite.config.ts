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

/**
 * e2e のパスキーのテスト用（E2E_API=1 の開発サーバーだけ）：/api/* を api/*.ts の関数で答える。
 * DB は手元の Postgres（PGlite）。本番のビルドには関係しない
 */
function e2eApi(): Plugin {
  return {
    name: 'e2e-api',
    apply: 'serve',
    configureServer(server) {
      if (process.env.E2E_API !== '1') return
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
        if (!url.pathname.startsWith('/api/')) return next()
        try {
          const deps = await server.ssrLoadModule('/e2e/apiDeps.ts')
          await deps.installE2eDeps(import.meta.dirname)
          const mod = await server.ssrLoadModule(`/api/${url.pathname.slice('/api/'.length)}.ts`)
          const handler = mod[req.method ?? 'GET']
          if (!handler) {
            res.statusCode = 405
            return res.end()
          }
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const headers = new Headers()
          for (const [k, v] of Object.entries(req.headers))
            if (typeof v === 'string') headers.set(k, v)
          const response: Response = await handler(
            new Request(url, {
              method: req.method,
              headers,
              body:
                req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
            }),
          )
          res.statusCode = response.status
          response.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (e) {
          console.error('[e2e-api]', e)
          res.statusCode = 500
          res.end()
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsAssets(), e2eApi()],
  build: {
    rolldownOptions: {
      output: {
        // main の JS を 500kB 未満に保つため、大きなライブラリを別のファイルに分ける
        // （Vite 8.4 から、何も決めないと framer-motion が main に入るようになった）
        codeSplitting: {
          groups: [
            { name: 'motion', test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'api/**/*.test.ts'],
    // 日付の境界をテストするので、どの環境でも日本時間で実行する
    env: { TZ: 'Asia/Tokyo' },
  },
})
