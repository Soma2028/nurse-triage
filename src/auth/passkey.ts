/**
 * パスキーの操作（端末側）。/api/auth を呼び、パスキーを作る・使うのは @simplewebauthn/browser に任せる。
 * ログインの証は Cookie（サーバーが出す）。画面の「ログイン中」は、呼ぶ側が終わったときに setSignedIn で変える
 * （先に変えると、ログインのシートが閉じてしまい、復元コードを見せられないため）
 */
import { startAuthentication, startRegistration } from '@simplewebauthn/browser'

export interface PasskeyInfo {
  id: string
  name: string
  createdAt: number
  lastUsedAt: number | null
}

/** うまくいかなかったときの理由（画面の言葉は呼ぶ側で） */
export type AuthError =
  | 'cancelled' // パスキーの画面を閉じた
  | 'unsupported' // この端末ではパスキーを使えない
  | 'unknown_passkey' // 消したパスキー・ほかのアプリのパスキー
  | 'wrong_code' // 復元コードがちがう
  | 'passkey_exists' // パスキーはもうある（1人1つまで）
  | 'rate_limited'
  | 'not_ready' // サーバーの準備中（SQL をまだ実行していない）
  | 'offline'
  | 'failed'

export type AuthResult<T> = { ok: true; value: T } | { ok: false; error: AuthError }

/** 引き継ぎの間の Clerk のトークンを取る関数（Clerk のトークンは1分ほどで切れるので、送るたびに取る） */
export type ClerkToken = () => Promise<string | null>

/** /api/auth を呼ぶ。clerk があれば、Clerk のトークンも付ける（なければ Cookie だけ） */
async function call(
  action: string,
  body?: unknown,
  clerk?: ClerkToken,
): Promise<AuthResult<Record<string, unknown>>> {
  try {
    const token = clerk ? await clerk() : null
    const res = await fetch(`/api/auth?action=${action}`, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>
    if (res.ok) return { ok: true, value: data }
    const e = data.error
    if (res.status === 429) return { ok: false, error: 'rate_limited' }
    if (res.status === 503) return { ok: false, error: 'not_ready' }
    if (e === 'unknown_passkey' || e === 'wrong_code' || e === 'passkey_exists') {
      return { ok: false, error: e }
    }
    return { ok: false, error: 'failed' }
  } catch {
    return { ok: false, error: 'offline' }
  }
}

/** パスキーの画面での失敗（閉じた・使えない）を見分ける */
function passkeyError(e: unknown): AuthError {
  const name = (e as { name?: string } | null)?.name
  if (name === 'NotAllowedError' || name === 'AbortError') return 'cancelled'
  if (name === 'NotSupportedError' || name === 'SecurityError') return 'unsupported'
  return 'failed'
}

export const passkeysSupported = () =>
  typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function'

/** この端末の呼び名（パスキーの一覧に出す） */
export function deviceName(): string {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  // iPad は Mac と同じ名乗りなので、指で操作できるかで見分ける
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad'
  if (/Android/.test(ua)) return 'Android'
  if (/Macintosh/.test(ua)) return 'Mac'
  return 'パソコン'
}

export interface Created {
  userId: string
  passkeyId: string
  /** 新しいアカウント・引き継ぎ・復元のあとだけ（一度だけ見せる） */
  recoveryCode?: string
}

/** 先にサーバーから受け取っておく challenge（iPhone は、押してすぐパスキーの画面を出さないと断るため） */
export interface Prepared {
  kind: 'register' | 'login'
  challengeId: string
  options: unknown
  at: number
}

/** challenge の期限（サーバーは5分。少し早めに取り直す） */
const FRESH_MS = 4 * 60 * 1000

/** パスキーを作る・ログインするための challenge を先に受け取る */
export async function prepare(
  kind: 'register' | 'login',
  clerk?: ClerkToken,
): Promise<AuthResult<Prepared>> {
  const o = await call(kind === 'register' ? 'register-options' : 'login-options', {}, clerk)
  if (!o.ok) return o
  return {
    ok: true,
    value: {
      kind,
      challengeId: String(o.value.challengeId),
      options: o.value.options,
      at: Date.now(),
    },
  }
}

/** 受け取っておいた challenge がまだ使えればそれを、古ければ取り直す */
async function fresh(p: Prepared | null, kind: Prepared['kind'], clerk?: ClerkToken) {
  if (p && p.kind === kind && Date.now() - p.at < FRESH_MS) return { ok: true as const, value: p }
  return prepare(kind, clerk)
}

/**
 * パスキーを作る。ログインしていなければ新しいアカウント。Clerk からの引き継ぎ・復元コードで入ったあとは、その人のパスキー（1人1つまで）。
 * clerk は Clerk からの引き継ぎのときだけ。prepared は先に受け取っておいた challenge
 */
export async function createPasskey(
  prepared: Prepared | null,
  clerk?: ClerkToken,
): Promise<AuthResult<Created>> {
  if (!passkeysSupported()) return { ok: false, error: 'unsupported' }
  const o = await fresh(prepared, 'register', clerk)
  if (!o.ok) return o
  let response
  try {
    response = await startRegistration({ optionsJSON: o.value.options as never })
  } catch (e) {
    return { ok: false, error: passkeyError(e) }
  }
  const v = await call(
    'register-verify',
    { challengeId: o.value.challengeId, response, device: deviceName() },
    clerk,
  )
  if (!v.ok) return v
  const userId = String(v.value.userId)
  return {
    ok: true,
    value: {
      userId,
      passkeyId: String(v.value.passkeyId),
      recoveryCode: typeof v.value.recoveryCode === 'string' ? v.value.recoveryCode : undefined,
    },
  }
}

/** パスキーでログイン（端末に入っているパスキーを選ぶ） */
export async function loginWithPasskey(prepared: Prepared | null): Promise<AuthResult<string>> {
  if (!passkeysSupported()) return { ok: false, error: 'unsupported' }
  const o = await fresh(prepared, 'login')
  if (!o.ok) return o
  let response
  try {
    response = await startAuthentication({ optionsJSON: o.value.options as never })
  } catch (e) {
    return { ok: false, error: passkeyError(e) }
  }
  const v = await call('login-verify', { challengeId: o.value.challengeId, response })
  if (!v.ok) return v
  const userId = String(v.value.userId)
  return { ok: true, value: userId }
}

/** 復元コードでログイン（続けて createPasskey で新しいパスキーを作る） */
export async function recoverWithCode(code: string): Promise<AuthResult<string>> {
  const v = await call('recover', { code })
  if (!v.ok) return v
  const userId = String(v.value.userId)
  return { ok: true, value: userId }
}

/** この端末以外のログインを切る（keepPasskeyId 以外のパスキーがあれば、それも消す） */
export async function revokeOthers(keepPasskeyId: string): Promise<boolean> {
  return (await call('revoke-others', { id: keepPasskeyId })).ok
}

export async function listPasskeys(): Promise<PasskeyInfo[] | null> {
  const r = await call('passkeys')
  return r.ok ? ((r.value.passkeys as PasskeyInfo[]) ?? []) : null
}

/** パスキーを消す。最後の1つなら 'last' */
export async function deletePasskey(id: string): Promise<PasskeyInfo[] | 'last' | null> {
  try {
    const res = await fetch('/api/auth?action=delete-passkey', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    if (res.status === 409) return 'last'
    if (!res.ok) return null
    return ((await res.json()) as { passkeys: PasskeyInfo[] }).passkeys
  } catch {
    return null
  }
}

export async function newRecoveryCode(): Promise<string | null> {
  const r = await call('new-recovery-code', {})
  return r.ok && typeof r.value.recoveryCode === 'string' ? r.value.recoveryCode : null
}

/** うまくいかなかったときの一言 */
export const AUTH_ERROR_TEXT: Record<AuthError, string | null> = {
  cancelled: null, // 自分で閉じたときは何も言わない
  unsupported: 'この端末ではパスキーを使えないみたい。iPhone はホーム画面のアプリから試してね。',
  unknown_passkey: 'このパスキーは使えなくなっているよ。復元コードで入ってね。',
  wrong_code: '復元コードがちがうみたい。もう一度確かめてね。',
  passkey_exists: 'パスキーはもう作ってあるよ。パスキーでログインしてね。',
  rate_limited: '何度も試したので、少し時間をおいてからにしてね。',
  not_ready: 'いまは準備中だよ。少し時間をおいて試してね。',
  offline: 'つながらなかったよ。電波のいいところで、もう一度試してね。',
  failed: 'うまくいかなかったよ。もう一度試してね。',
}
