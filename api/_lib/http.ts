/**
 * Vercel Functions の入口で使う共通処理：JSON の読み取り・依存の用意・エラー時の 500。
 */
import type { SocialDeps } from './account.js'
import { neonDb } from './db.js'
import { MissingEnvError, readEnv, readSocialEnv } from './env.js'
import * as simpleWebAuthn from '@simplewebauthn/server'
import {
  appIdentity,
  authorizedParties,
  bearerToken,
  clerkIdentity,
  type Identity,
} from './identity.js'
import { authAction, sessionUser, SESSION_DAYS, type Caller } from './passkeyAuth.js'
import { NotReadyError, neonSocialDb } from './socialDb.js'
import type { Deps, Result } from './handlers.js'
import { webPushSender } from './push.js'
import { neon } from '@neondatabase/serverless'
import { sqlErrorLog, type ErrorLog } from './errorLog.js'
import { RATE_LIMITED, allowed, clientIp, neonRateLimiter, type LimitName } from './rateLimit.js'

/** 受け取る JSON の大きさの上限（課題200件でも余裕がある大きさ） */
const MAX_BODY_BYTES = 200_000

let deps: Deps | undefined

/** 同じインスタンスで続けて呼ばれたときは使い回す */
export function getDeps(): Deps {
  if (!deps) {
    const env = readEnv()
    deps = {
      db: neonDb(env.DATABASE_URL),
      limiter: neonRateLimiter(env.DATABASE_URL),
      sendPush: webPushSender({
        subject: env.VAPID_SUBJECT,
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
      }),
    }
  }
  return deps
}

let errorLog: ErrorLog | null | undefined

/** エラーの記録先（DATABASE_URL がなければ null） */
function getErrorLog(): ErrorLog | null {
  if (errorLog === undefined) {
    const url = process.env.DATABASE_URL
    errorLog = url ? sqlErrorLog(neon(url)) : null
  }
  return errorLog
}

/**
 * 500 を返すときに、ログに「[api-error]」の印つきで1行出し、api_errors に残す（持ち主に知らせるため）。
 * ユーザーの入力や課題の中身は残さない（どの API か・番号・DB のエラーの種類だけ）
 */
async function reportError(request: Request, status: number, e: unknown, code?: string) {
  const route = new URL(request.url).pathname
  console.error(`[api-error] ${request.method} ${route} ${status}${code ? ` ${code}` : ''}`, e)
  await getErrorLog()?.record(route, status, code)
}

export function json(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

/** POST・DELETE の本文（JSON）を読んで処理に渡す */
export async function handle(
  request: Request,
  run: (input: unknown, deps: Deps) => Promise<Result>,
  /** 接続元ごとに数える回数制限（ログインのない通知の API 用） */
  limit?: LimitName,
): Promise<Response> {
  const text = await request.text()
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return json(413, { error: 'too large' })
  }
  let input: unknown
  try {
    input = JSON.parse(text)
  } catch {
    return json(400, { error: 'invalid json' })
  }

  try {
    const deps = getDeps()
    if (limit && !(await allowed(deps.limiter, limit, `ip:${clientIp(request.headers)}`))) {
      return json(RATE_LIMITED.status, RATE_LIMITED.body)
    }
    const result = await run(input, deps)
    return json(result.status, result.body)
  } catch (e) {
    if (e instanceof MissingEnvError) {
      console.error(e.message)
      await reportError(request, 500, e, 'env')
      return json(500, { error: 'server not configured' })
    }
    await reportError(request, 500, e)
    return json(500, { error: 'server error' })
  }
}

let socialDeps: (SocialDeps & { clerk: Identity | null }) | undefined

function getSocialDeps(): SocialDeps & { clerk: Identity | null } {
  // e2e（e2e/apiDeps.ts）だけ：手元の Postgres を使う。本番では入らない
  const e2e = (globalThis as { __nurseTriageSocialDeps?: typeof socialDeps }).__nurseTriageSocialDeps
  if (e2e) return e2e
  if (!socialDeps) {
    const env = readSocialEnv()
    const { VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CLERK_SECRET_KEY } = process.env
    const db = neonSocialDb(env.DATABASE_URL)
    // Clerk は引き継ぎの間だけ（鍵がなければ、パスキーのログインだけ）
    const clerk = CLERK_SECRET_KEY ? clerkIdentity(CLERK_SECRET_KEY) : null
    socialDeps = {
      db,
      clerk,
      identity: appIdentity(db, clerk),
      limiter: neonRateLimiter(env.DATABASE_URL),
      sendPush:
        VAPID_SUBJECT && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY
          ? webPushSender({
              subject: VAPID_SUBJECT,
              publicKey: VAPID_PUBLIC_KEY,
              privateKey: VAPID_PRIVATE_KEY,
            })
          : undefined,
    }
  }
  return socialDeps
}

/** ログインの証の Cookie。__Host- を付け、ほかのアドレスと共有されないようにする */
export const SESSION_COOKIE = '__Host-nts'

/** Cookie の値（なければ null） */
export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null
  }
  return null
}

/** セッションの Cookie を出す（token）・消す（null）。プログラムからは読めない・https だけ・同じサイトからだけ */
export function sessionCookie(token: string | null): string {
  const base = `${SESSION_COOKIE}=${token ?? ''}; Path=/; HttpOnly; Secure; SameSite=Strict`
  return token ? `${base}; Max-Age=${SESSION_DAYS * 24 * 60 * 60}` : `${base}; Max-Age=0`
}

/**
 * 書き込み（POST・PUT・PATCH・DELETE）の Origin が、このアプリのものか。よければその Origin、だめなら null。
 * Cookie を使う攻撃（CSRF）を、SameSite=Strict と二重に防ぐ
 */
export function allowedOrigin(request: Request, env = process.env): string | null {
  const origin = request.headers.get('origin')
  return origin && authorizedParties(env).includes(origin) ? origin : null
}

/** ログインの証：Cookie のセッション、なければ Authorization: Bearer（引き継ぎの間の Clerk） */
function requestToken(request: Request): string | null {
  return readCookie(request, SESSION_COOKIE) ?? bearerToken(request.headers.get('authorization'))
}

/** 例外を、ログに残して 500・503 にする（handleAuthed・handleAuth で共通） */
async function errorResponse(request: Request, e: unknown): Promise<Response> {
  if (e instanceof MissingEnvError) {
    console.error(e.message)
    await reportError(request, 500, e, 'env')
    return json(500, { error: 'server not configured' })
  }
  if (e instanceof NotReadyError) {
    // まだテーブルや列がない機能を使おうとした（読み込みは止めず、その操作だけ断る）
    console.error(e.message)
    return json(503, { error: 'not_ready' })
  }
  // データベースのエラーなら、その種類（SQLSTATE の5文字。中身は出さない）だけ返して、原因を探せるようにする
  const code = (e as { code?: unknown }).code
  const dbCode = typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : undefined
  await reportError(request, 500, e, dbCode)
  return json(500, dbCode ? { error: 'server error', dbCode } : { error: 'server error' })
}

/** 本文を JSON として読む（大きすぎる・JSON でない、なら Response を返す） */
async function readBody(
  request: Request,
  maxBytes: number,
): Promise<{ input: unknown } | Response> {
  if (request.method === 'GET') return { input: undefined }
  const text = await request.text()
  if (new TextEncoder().encode(text).length > maxBytes) return json(413, { error: 'too large' })
  if (text.trim() === '') return { input: undefined }
  try {
    return { input: JSON.parse(text) }
  } catch {
    return json(400, { error: 'invalid json' })
  }
}

/**
 * ログインした人向けの API。ログインの証（Cookie のセッション、または引き継ぎの間の Clerk のトークン）と、
 * 本文の JSON を処理に渡す。書き込みは Origin がこのアプリのものでなければ 403
 */
export async function handleAuthed(
  request: Request,
  run: (token: string | null, input: unknown, deps: SocialDeps) => Promise<Result>,
  maxBytes = MAX_BODY_BYTES,
): Promise<Response> {
  if (request.method !== 'GET' && !allowedOrigin(request)) return json(403, { error: 'forbidden' })
  const body = await readBody(request, maxBytes)
  if (body instanceof Response) return body
  try {
    const result = await run(requestToken(request), body.input, getSocialDeps())
    return json(result.status, result.body)
  } catch (e) {
    return errorResponse(request, e)
  }
}

/** だれがログインしているか（Cookie のセッション、なければ引き継ぎの間の Clerk） */
async function currentCaller(
  request: Request,
  deps: SocialDeps & { clerk: Identity | null },
): Promise<Caller> {
  const cookie = readCookie(request, SESSION_COOKIE)
  if (cookie) {
    const s = await sessionUser(deps.db, cookie)
    if (s) return { kind: 'session', ...s }
  }
  const bearer = bearerToken(request.headers.get('authorization'))
  if (bearer && deps.clerk) {
    const userId = await deps.clerk.verify(bearer)
    if (userId) return { kind: 'clerk', userId }
  }
  return { kind: 'none' }
}

/** GET で使える /api/auth の操作 */
const AUTH_GET = new Set(['me', 'passkeys'])

/**
 * /api/auth（パスキーでのログイン）。?action= で分ける。ログイン・ログアウトでは Cookie を出す・消す
 */
export async function handleAuth(request: Request): Promise<Response> {
  const action = new URL(request.url).searchParams.get('action') ?? ''
  const isGet = request.method === 'GET'
  if (isGet !== AUTH_GET.has(action)) return json(405, { error: 'method not allowed' })
  const origin = isGet ? null : allowedOrigin(request)
  if (!isGet && !origin) return json(403, { error: 'forbidden' })
  const body = await readBody(request, 50_000)
  if (body instanceof Response) return body
  try {
    const deps = getSocialDeps()
    const result = await authAction(action, body.input, {
      db: deps.db,
      webauthn: simpleWebAuthn,
      origin,
      caller: await currentCaller(request, deps),
      userAgent: request.headers.get('user-agent') ?? '',
      ip: clientIp(request.headers),
      limiter: deps.limiter,
    })
    const headers: Record<string, string> = { 'cache-control': 'no-store' }
    if (result.setSession !== undefined) headers['set-cookie'] = sessionCookie(result.setSession)
    return Response.json(result.body, { status: result.status, headers })
  } catch (e) {
    return errorResponse(request, e)
  }
}
