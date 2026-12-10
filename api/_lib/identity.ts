/**
 * ログインした人の確認（パスキーで入ったセッション）。API の処理は Identity インターフェースだけを使うので、テストではモックにできる。
 */
import { SESSION_PREFIX, sessionUser } from './passkeyAuth.js'
import type { SocialDb } from './socialDb.js'

export interface Identity {
  /** セッショントークンを確かめ、ユーザー ID を返す。だめなら null */
  verify(token: string): Promise<string | null>
}

/**
 * 書き込みを受け付けるアプリの場所（Origin）。本番は公開版のアドレスだけ。
 * プレビュー・手元では、その版のアドレスと localhost も受け付ける
 */
export function authorizedParties(env: Record<string, string | undefined>): string[] {
  const parties = ['https://nurse-triage-amber.vercel.app']
  if (env.VERCEL_ENV === 'production') return parties
  // 開発（vite）と e2e（vite preview の 5174）
  parties.push(
    'http://localhost:5173',
    'http://localhost:4173',
    'http://localhost:5174',
    'http://localhost:5175', // e2e のパスキー（/api つきの開発サーバー）
  )
  for (const host of [env.VERCEL_URL, env.VERCEL_BRANCH_URL]) {
    if (host) parties.push(`https://${host}`)
  }
  return parties
}

/** アプリのログイン：Cookie のセッション（nts_…）を確かめる */
export function appIdentity(db: SocialDb): Identity {
  return {
    async verify(token) {
      if (!token.startsWith(SESSION_PREFIX)) return null
      return (await sessionUser(db, token))?.userId ?? null
    },
  }
}
