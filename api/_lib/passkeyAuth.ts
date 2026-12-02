/**
 * パスキーでのログイン（SPEC-social.md の 10）：/api/auth の中身。
 * パスキーの秘密の鍵は端末の中だけ。サーバーには公開鍵・セッションと復元コードのハッシュだけを置く。
 * ログインの証は Cookie（http.ts が出し入れする）。ここでは「出す・消す」を Result で伝えるだけ。
 */
import { createHash, randomBytes, randomInt } from 'node:crypto'
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { z } from 'zod'
import { allowed, RATE_LIMITED, type RateLimiter } from './rateLimit.js'
import type { SocialDb } from './socialDb.js'

/** @simplewebauthn/server の関数（テストでは差し替える） */
export interface WebAuthn {
  generateRegistrationOptions: typeof generateRegistrationOptions
  verifyRegistrationResponse: typeof verifyRegistrationResponse
  generateAuthenticationOptions: typeof generateAuthenticationOptions
  verifyAuthenticationResponse: typeof verifyAuthenticationResponse
}

/** だれがログインしているか（Cookie のセッション、または引き継ぎの間の Clerk） */
export type Caller =
  | { kind: 'none' }
  | { kind: 'session'; userId: string; tokenHash: string; passkeyId: string | null }
  | { kind: 'clerk'; userId: string }

export interface AuthDeps {
  db: SocialDb
  webauthn: WebAuthn
  /** 確かめ済みの Origin（書き込みのとき）。パスキーの rpID はここのホスト名 */
  origin: string | null
  caller: Caller
  userAgent: string
  ip: string
  limiter?: RateLimiter
  now?: () => number
}

/** Cookie をどうするか：token を出す（ログイン）・null で消す（ログアウト）・なし（そのまま） */
export interface AuthResult {
  status: number
  body: Record<string, unknown>
  setSession?: string | null
}

export const SESSION_PREFIX = 'nts_'
/** セッションの期限（使うたびにのばす） */
export const SESSION_DAYS = 365
const DAY_MS = 24 * 60 * 60 * 1000
const CHALLENGE_MS = 5 * 60 * 1000
const RP_NAME = '看護トリアージ'

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
const base64url = (b: Uint8Array) => Buffer.from(b).toString('base64url')

export function newSessionToken(): string {
  return SESSION_PREFIX + base64url(randomBytes(32))
}

/** 復元コードの文字（まぎらわしい 0・O・1・I は使わない）。12文字で約60ビット */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function newRecoveryCode(): string {
  const chars = Array.from({ length: 12 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)])
  return [0, 4, 8].map((i) => chars.slice(i, i + 4).join('')).join('-')
}

/** 入れ方のちがい（小文字・ハイフン・空白）をそろえる */
export const normalizeRecoveryCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

/** パスキーの名前（作った端末から。端末が知らせてきた名前を優先し、なければ User-Agent から） */
export const DEVICE_NAMES = ['iPhone', 'iPad', 'Mac', 'Android', 'パソコン'] as const

export function deviceName(userAgent: string): string {
  if (/iPhone/.test(userAgent)) return 'iPhone'
  if (/iPad/.test(userAgent)) return 'iPad'
  if (/Android/.test(userAgent)) return 'Android'
  if (/Macintosh/.test(userAgent)) return 'Mac'
  return 'パソコン'
}

const fail = (status: number, error: string): AuthResult => ({ status, body: { error } })
const UNAUTHORIZED = fail(401, 'unauthorized')
/** パスキーはもうある（1人1つまで。なくしたら復元コードで入って作り直す） */
const PASSKEY_EXISTS = fail(409, 'passkey_exists')

/** 復元コードで入った（パスキーなしの）セッション。新しいパスキーで、なくしたパスキーを置きかえられる */
const recovering = (c: Caller) => c.kind === 'session' && c.passkeyId === null

const registerVerifySchema = z.object({
  challengeId: z.string().min(1).max(100),
  response: z.record(z.string(), z.unknown()),
  device: z.enum(DEVICE_NAMES).optional(),
})
const loginVerifySchema = z.object({
  challengeId: z.string().min(1).max(100),
  response: z.record(z.string(), z.unknown()),
})
const recoverSchema = z.object({ code: z.string().min(1).max(40) })
const passkeyIdSchema = z.object({ id: z.string().min(1).max(1000) })

/**
 * セッションのトークンから、だれかを調べる（期限切れは null）。1日以上たっていれば期限をのばす
 */
export async function sessionUser(
  db: SocialDb,
  token: string,
  now = Date.now(),
): Promise<{ userId: string; tokenHash: string; passkeyId: string | null } | null> {
  if (!token.startsWith(SESSION_PREFIX)) return null
  const tokenHash = sha256(token)
  const s = await db.getSession(tokenHash)
  if (!s || s.expiresAt <= now) return null
  if (now - s.touchedAt > DAY_MS) await db.touchSession(tokenHash, now + SESSION_DAYS * DAY_MS, now)
  return { userId: s.userId, tokenHash, passkeyId: s.passkeyId }
}

/** 新しいセッションを作って、Cookie に置くトークンを返す */
async function startSession(db: SocialDb, userId: string, passkeyId: string | null, now: number) {
  const token = newSessionToken()
  await db.createSession({
    tokenHash: sha256(token),
    userId,
    passkeyId,
    expiresAt: now + SESSION_DAYS * DAY_MS,
  })
  return token
}

async function issueRecoveryCode(db: SocialDb, userId: string) {
  const code = newRecoveryCode()
  await db.setRecoveryCode(userId, sha256(normalizeRecoveryCode(code)))
  return code
}

/** 書き込みには確かめ済みの Origin が要る（http.ts が確かめる。ここでは、ないものは断るだけ） */
function rp(origin: string | null) {
  if (!origin) return null
  return { origin, rpID: new URL(origin).hostname }
}

const callerUser = (c: Caller) => (c.kind === 'none' ? null : c.userId)

export async function authAction(
  action: string,
  input: unknown,
  deps: AuthDeps,
): Promise<AuthResult> {
  const { db, webauthn, caller } = deps
  const now = deps.now?.() ?? Date.now()
  const me = callerUser(caller)

  switch (action) {
    case 'me':
      return { status: 200, body: { userId: me } }

    case 'register-options': {
      const site = rp(deps.origin)
      if (!site) return fail(403, 'forbidden')
      if (!(await allowed(deps.limiter, 'auth', deps.ip))) return RATE_LIMITED
      // ログイン中ならその人のパスキーを作る。していなければ新しいアカウント
      const userId = me ?? `u_${base64url(randomBytes(12))}`
      const existing = me ? await db.listPasskeys(me) : []
      // パスキーは1人1つまで。作り直せるのは、復元コードで入ったとき（なくしたパスキーと置きかえる）だけ
      if (existing.length > 0 && !recovering(caller)) return PASSKEY_EXISTS
      const options = await webauthn.generateRegistrationOptions({
        rpName: RP_NAME,
        rpID: site.rpID,
        userName: RP_NAME,
        userID: new TextEncoder().encode(userId),
        attestationType: 'none',
        excludeCredentials: existing.map((p) => ({ id: p.id })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
      })
      const challengeId = base64url(randomBytes(16))
      await db.saveChallenge({
        id: challengeId,
        challenge: options.challenge,
        kind: 'register',
        userId,
        expiresAt: now + CHALLENGE_MS,
      })
      return { status: 200, body: { challengeId, options } }
    }

    case 'register-verify': {
      const site = rp(deps.origin)
      if (!site) return fail(403, 'forbidden')
      if (!(await allowed(deps.limiter, 'auth', deps.ip))) return RATE_LIMITED
      const parsed = registerVerifySchema.safeParse(input)
      if (!parsed.success) return fail(400, 'invalid input')
      const ch = await db.takeChallenge(parsed.data.challengeId)
      if (!ch || ch.kind !== 'register' || ch.expiresAt <= now || !ch.userId) {
        return fail(400, 'challenge')
      }
      // ログイン中なら、その人の challenge でなければ断る（ほかの人のアカウントにパスキーを足させない）
      if (me && ch.userId !== me) return fail(400, 'challenge')
      if (!me && ch.userId.startsWith('user_')) return fail(400, 'challenge')
      let verified
      try {
        verified = await webauthn.verifyRegistrationResponse({
          response: parsed.data.response as unknown as RegistrationResponseJSON,
          expectedChallenge: ch.challenge,
          expectedOrigin: site.origin,
          expectedRPID: site.rpID,
          requireUserVerification: false,
        })
      } catch {
        return fail(400, 'verify')
      }
      if (!verified.verified || !verified.registrationInfo) return fail(400, 'verify')
      const { credential } = verified.registrationInfo
      const userId = ch.userId
      // options のあとに別の端末で作っていたときも断る
      if (!recovering(caller) && (await db.listPasskeys(userId)).length > 0) return PASSKEY_EXISTS
      await db.ensureUser(userId)
      await db.addPasskey({
        id: credential.id,
        userId,
        name: parsed.data.device ?? deviceName(deps.userAgent),
        publicKey: base64url(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports ?? [],
      })
      // 復元コードで入ったとき：なくしたパスキーと置きかえる（パスキーは1人1つまで）
      if (recovering(caller)) await db.deleteOtherPasskeys(userId, credential.id)
      // 新しいアカウント・Clerk からの引き継ぎ・復元コードで入ったあと：復元コードを出す
      // （ログイン中にパスキーを作るのは、この3つのときだけ。1つまでなので、ほかにはない）
      const recoveryCode = await issueRecoveryCode(db, userId)
      // まだ自前のセッションがなければ（新しいアカウント・引き継ぎ）、ログインさせる
      const token =
        caller.kind === 'session' ? undefined : await startSession(db, userId, credential.id, now)
      return {
        status: 200,
        body: { userId, passkeyId: credential.id, recoveryCode },
        ...(token ? { setSession: token } : {}),
      }
    }

    case 'login-options': {
      const site = rp(deps.origin)
      if (!site) return fail(403, 'forbidden')
      if (!(await allowed(deps.limiter, 'auth', deps.ip))) return RATE_LIMITED
      // 端末に入っているパスキーを選んでもらう（ID は聞かない）
      const options = await webauthn.generateAuthenticationOptions({
        rpID: site.rpID,
        userVerification: 'preferred',
      })
      const challengeId = base64url(randomBytes(16))
      await db.saveChallenge({
        id: challengeId,
        challenge: options.challenge,
        kind: 'login',
        userId: null,
        expiresAt: now + CHALLENGE_MS,
      })
      return { status: 200, body: { challengeId, options } }
    }

    case 'login-verify': {
      const site = rp(deps.origin)
      if (!site) return fail(403, 'forbidden')
      if (!(await allowed(deps.limiter, 'auth', deps.ip))) return RATE_LIMITED
      const parsed = loginVerifySchema.safeParse(input)
      if (!parsed.success) return fail(400, 'invalid input')
      const ch = await db.takeChallenge(parsed.data.challengeId)
      if (!ch || ch.kind !== 'login' || ch.expiresAt <= now) return fail(400, 'challenge')
      const response = parsed.data.response as unknown as AuthenticationResponseJSON
      const passkey = typeof response.id === 'string' ? await db.getPasskey(response.id) : null
      // 消したパスキー・ほかのサイトのパスキー
      if (!passkey) return fail(401, 'unknown_passkey')
      let verified
      try {
        verified = await webauthn.verifyAuthenticationResponse({
          response,
          expectedChallenge: ch.challenge,
          expectedOrigin: site.origin,
          expectedRPID: site.rpID,
          credential: {
            id: passkey.id,
            publicKey: new Uint8Array(Buffer.from(passkey.publicKey, 'base64url')),
            counter: passkey.counter,
            transports: passkey.transports,
          },
          requireUserVerification: false,
        })
      } catch {
        return fail(401, 'verify')
      }
      if (!verified.verified) return fail(401, 'verify')
      await db.usePasskey(passkey.id, verified.authenticationInfo.newCounter, now)
      const token = await startSession(db, passkey.userId, passkey.id, now)
      return { status: 200, body: { userId: passkey.userId }, setSession: token }
    }

    case 'recover': {
      if (!deps.origin) return fail(403, 'forbidden')
      // 総当たりで探されないよう、接続元ごとに少なく
      if (!(await allowed(deps.limiter, 'recover', deps.ip))) return RATE_LIMITED
      const parsed = recoverSchema.safeParse(input)
      if (!parsed.success) return fail(400, 'invalid input')
      const code = normalizeRecoveryCode(parsed.data.code)
      if (code.length !== 12) return fail(401, 'wrong_code')
      const userId = await db.takeRecoveryCode(sha256(code))
      if (!userId) return fail(401, 'wrong_code')
      // パスキーなしのセッション：続けて新しいパスキーを作ると、新しい復元コードが出る
      const token = await startSession(db, userId, null, now)
      return { status: 200, body: { userId }, setSession: token }
    }

    case 'revoke-others': {
      if (!deps.origin) return fail(403, 'forbidden')
      if (caller.kind !== 'session') return UNAUTHORIZED
      const parsed = passkeyIdSchema.safeParse(input)
      if (!parsed.success) return fail(400, 'invalid input')
      const keep = await db.getPasskey(parsed.data.id)
      if (!keep || keep.userId !== caller.userId) return fail(400, 'invalid input')
      await db.deleteOtherPasskeys(caller.userId, keep.id)
      await db.deleteOtherSessions(caller.userId, caller.tokenHash)
      return { status: 200, body: { ok: true } }
    }

    case 'passkeys':
      if (!me) return UNAUTHORIZED
      return { status: 200, body: { passkeys: await db.listPasskeys(me) } }

    case 'delete-passkey': {
      if (!deps.origin) return fail(403, 'forbidden')
      if (!me) return UNAUTHORIZED
      const parsed = passkeyIdSchema.safeParse(input)
      if (!parsed.success) return fail(400, 'invalid input')
      const r = await db.deletePasskey(me, parsed.data.id)
      if (r === 'last') return fail(409, 'last_passkey')
      if (r === 'missing') return fail(404, 'not_found')
      return { status: 200, body: { passkeys: await db.listPasskeys(me) } }
    }

    case 'new-recovery-code': {
      if (!deps.origin) return fail(403, 'forbidden')
      if (caller.kind !== 'session') return UNAUTHORIZED
      return { status: 200, body: { recoveryCode: await issueRecoveryCode(db, caller.userId) } }
    }

    case 'logout': {
      if (!deps.origin) return fail(403, 'forbidden')
      if (caller.kind === 'session') await db.deleteSession(caller.tokenHash)
      return { status: 200, body: { ok: true }, setSession: null }
    }

    default:
      return fail(404, 'unknown action')
  }
}
