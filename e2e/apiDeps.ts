/**
 * e2e 用：/api の関数を、手元の Postgres（PGlite・メモリの中）で動かす。
 * vite.config.ts の e2eApi が、E2E_API=1 の開発サーバーでだけ読み込む（本番には入らない）。
 * http.ts の getSocialDeps は、globalThis.__nurseTriageSocialDeps があればそれを使う
 */
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { appIdentity } from '../api/_lib/identity.js'
import { pgliteSql } from '../api/_lib/pgliteSql.js'
import { memoryRateLimiter } from '../api/_lib/rateLimit.js'
import { sqlSocialDb } from '../api/_lib/socialDb.js'

export async function installE2eDeps(root: string) {
  const g = globalThis as { __nurseTriageSocialDeps?: unknown }
  if (g.__nurseTriageSocialDeps) return
  const pg = new PGlite()
  const dir = join(root, 'migrations')
  for (const f of readdirSync(dir)
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    await pg.exec(readFileSync(join(dir, f), 'utf8'))
  }
  const db = sqlSocialDb(pgliteSql(pg))
  g.__nurseTriageSocialDeps = {
    db,
    clerk: null,
    identity: appIdentity(db, null),
    limiter: memoryRateLimiter(),
  }
}
