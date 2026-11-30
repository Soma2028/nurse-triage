/**
 * ログインした人の確認（Clerk）。API の処理は Identity インターフェースだけを使うので、テストではモックにできる。
 */
import { createClerkClient, verifyToken } from '@clerk/backend'
import { SESSION_PREFIX, sessionUser } from './passkeyAuth.js'
import type { SocialDb } from './socialDb.js'

export interface Identity {
  /** セッショントークンを確かめ、ユーザー ID を返す。だめなら null */
  verify(token: string): Promise<string | null>
  /** Clerk のアカウントを消す。もうなければ何もしない */
  deleteUser(userId: string): Promise<void>
}

/**
 * トークンを受け付けるアプリの場所。本番は公開版のアドレスだけ。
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

/** Authorization: Bearer <token> からトークンを取り出す */
export function bearerToken(header: string | null): string | null {
  if (!header?.startsWith('Bearer ')) return null
  const token = header.slice('Bearer '.length).trim()
  return token || null
}

export function clerkIdentity(
  secretKey: string,
  env: Record<string, string | undefined> = process.env,
): Identity {
  const client = createClerkClient({ secretKey })
  const parties = authorizedParties(env)
  return {
    async verify(token) {
      try {
        const payload = await verifyToken(token, { secretKey, authorizedParties: parties })
        return typeof payload.sub === 'string' ? payload.sub : null
      } catch {
        return null
      }
    },
    async deleteUser(userId) {
      try {
        await client.users.deleteUser(userId)
      } catch (e) {
        // すでに消えているときは成功とみなす
        if ((e as { status?: number }).status === 404) return
        throw e
      }
    },
  }
}

/**
 * アプリのログイン：Cookie のセッション（nts_…）なら自前で、ほかは Clerk（引き継ぎの間だけ。なければ断る）。
 * 退会のとき、Clerk の ID（user_…）なら Clerk のアカウントも消す
 */
export function appIdentity(db: SocialDb, clerk: Identity | null): Identity {
  return {
    async verify(token) {
      if (token.startsWith(SESSION_PREFIX)) return (await sessionUser(db, token))?.userId ?? null
      return clerk ? clerk.verify(token) : null
    },
    async deleteUser(userId) {
      if (clerk && userId.startsWith('user_')) await clerk.deleteUser(userId)
    },
  }
}
