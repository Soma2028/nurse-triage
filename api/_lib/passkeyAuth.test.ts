import { describe, expect, it } from 'vitest'
import {
  authAction,
  normalizeRecoveryCode,
  sessionUser,
  sha256,
  type AuthDeps,
  type Caller,
  type WebAuthn,
} from './passkeyAuth.js'
import { memoryRateLimiter } from './rateLimit.js'
import { fakeSocial } from './socialFake.js'

const ORIGIN = 'https://nurse-triage-amber.vercel.app'
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'

/**
 * にせのパスキー：本物の署名の確かめは @simplewebauthn/server に任せ、ここでは
 * 「challenge・Origin・rpID が合っているか」と「知っているパスキーか」だけを見る
 */
const fakeWebAuthn: WebAuthn = {
  generateRegistrationOptions: (async () => ({
    challenge: `reg-${Math.random()}`,
  })) as unknown as WebAuthn['generateRegistrationOptions'],
  generateAuthenticationOptions: (async () => ({
    challenge: `login-${Math.random()}`,
  })) as unknown as WebAuthn['generateAuthenticationOptions'],
  verifyRegistrationResponse: (async (o: {
    response: { id: string; challenge: string }
    expectedChallenge: string
    expectedOrigin: string
    expectedRPID: string
  }) => {
    const ok =
      o.response.challenge === o.expectedChallenge &&
      o.expectedOrigin === ORIGIN &&
      o.expectedRPID === 'nurse-triage-amber.vercel.app'
    return {
      verified: ok,
      registrationInfo: ok
        ? {
            credential: {
              id: o.response.id,
              publicKey: new Uint8Array([1, 2, 3]),
              counter: 0,
              transports: ['internal'],
            },
          }
        : undefined,
    }
  }) as unknown as WebAuthn['verifyRegistrationResponse'],
  verifyAuthenticationResponse: (async (o: {
    response: { id: string; challenge: string }
    expectedChallenge: string
    credential: { id: string; counter: number }
  }) => ({
    verified: o.response.challenge === o.expectedChallenge && o.credential.id === o.response.id,
    authenticationInfo: { newCounter: o.credential.counter + 1 },
  })) as unknown as WebAuthn['verifyAuthenticationResponse'],
}

function setup() {
  const s = fakeSocial()
  let now = Date.UTC(2026, 11, 1)
  const limiter = memoryRateLimiter()
  const deps = (caller: Caller = { kind: 'none' }, origin: string | null = ORIGIN): AuthDeps => ({
    db: s.db,
    webauthn: fakeWebAuthn,
    origin,
    caller,
    userAgent: IPHONE_UA,
    ip: '1.2.3.4',
    limiter,
    now: () => now,
  })
  /** Cookie のトークンから、ログイン中の人として呼ぶ */
  const asSession = async (token: string): Promise<Caller> => {
    const u = await sessionUser(s.db, token, now)
    return u ? { kind: 'session', ...u } : { kind: 'none' }
  }
  /** パスキーを作る（options → verify）。id は端末のパスキーの id */
  const register = async (caller: Caller, id: string, device?: string) => {
    const o = await authAction('register-options', {}, deps(caller))
    const { challengeId, options } = o.body as {
      challengeId: string
      options: { challenge: string }
    }
    return authAction(
      'register-verify',
      {
        challengeId,
        response: { id, challenge: options.challenge },
        ...(device ? { device } : {}),
      },
      deps(caller),
    )
  }
  const login = async (id: string) => {
    const o = await authAction('login-options', {}, deps())
    const { challengeId, options } = o.body as {
      challengeId: string
      options: { challenge: string }
    }
    return authAction(
      'login-verify',
      { challengeId, response: { id, challenge: options.challenge } },
      deps(),
    )
  }
  return { ...s, deps, asSession, register, login, limiter, tick: (ms: number) => (now += ms) }
}

describe('パスキーでアカウントを作る', () => {
  it('Origin がなければ断る', async () => {
    const t = setup()
    expect((await authAction('register-options', {}, t.deps({ kind: 'none' }, null))).status).toBe(
      403,
    )
  })

  it('作ると、Cookie に置くセッションと、一度だけの復元コードが返る。名前は端末から', async () => {
    const t = setup()
    const r = await t.register({ kind: 'none' }, 'pk1')
    expect(r.status).toBe(200)
    expect(r.setSession).toMatch(/^nts_/)
    expect(r.body.recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    const userId = r.body.userId as string
    expect(userId).toMatch(/^u_/)
    expect(t.passkeys.get('pk1')).toMatchObject({ userId, name: 'iPhone', counter: 0 })
    // サーバーにはハッシュだけ
    expect([...t.sessions.keys()][0]).toBe(sha256(r.setSession!))
    expect(t.recovery.get(userId)).toBe(
      sha256(normalizeRecoveryCode(r.body.recoveryCode as string)),
    )
    // そのセッションで、自分の ID がわかる
    const me = await authAction('me', undefined, t.deps(await t.asSession(r.setSession!)))
    expect(me.body).toEqual({ userId })
  })

  it('端末が知らせた名前（iPad など）を使う', async () => {
    const t = setup()
    await t.register({ kind: 'none' }, 'pk1', 'iPad')
    expect(t.passkeys.get('pk1')?.name).toBe('iPad')
  })

  it('同じ challenge は2回使えない。期限が切れたら使えない', async () => {
    const t = setup()
    const o = await authAction('register-options', {}, t.deps())
    const { challengeId, options } = o.body as {
      challengeId: string
      options: { challenge: string }
    }
    const body = { challengeId, response: { id: 'pk1', challenge: options.challenge } }
    expect((await authAction('register-verify', body, t.deps())).status).toBe(200)
    expect((await authAction('register-verify', body, t.deps())).body).toEqual({
      error: 'challenge',
    })

    const o2 = await authAction('login-options', {}, t.deps())
    t.tick(6 * 60 * 1000)
    const b2 = o2.body as { challengeId: string; options: { challenge: string } }
    const r = await authAction(
      'login-verify',
      { challengeId: b2.challengeId, response: { id: 'pk1', challenge: b2.options.challenge } },
      t.deps(),
    )
    expect(r.body).toEqual({ error: 'challenge' })
  })
})

describe('パスキーでログイン', () => {
  it('知っているパスキーならログインでき、counter と最後に使った日が書かれる', async () => {
    const t = setup()
    const created = await t.register({ kind: 'none' }, 'pk1')
    const r = await t.login('pk1')
    expect(r.status).toBe(200)
    expect(r.body.userId).toBe(created.body.userId)
    expect(r.setSession).toMatch(/^nts_/)
    expect(t.passkeys.get('pk1')).toMatchObject({ counter: 1, lastUsedAt: expect.any(Number) })
  })

  it('知らないパスキー（消したもの）では入れない', async () => {
    const t = setup()
    expect((await t.login('nope')).body).toEqual({ error: 'unknown_passkey' })
  })

  it('ログアウトするとセッションが消え、Cookie も消す', async () => {
    const t = setup()
    const r = await t.register({ kind: 'none' }, 'pk1')
    const caller = await t.asSession(r.setSession!)
    const out = await authAction('logout', {}, t.deps(caller))
    expect(out.setSession).toBeNull()
    expect(await t.asSession(r.setSession!)).toEqual({ kind: 'none' })
  })

  it('期限の切れたセッションは使えない。1日以上たっていれば期限をのばす', async () => {
    const t = setup()
    const r = await t.register({ kind: 'none' }, 'pk1')
    const before = t.sessions.get(sha256(r.setSession!))!.expiresAt
    t.tick(2 * 24 * 60 * 60 * 1000)
    await t.asSession(r.setSession!)
    expect(t.sessions.get(sha256(r.setSession!))!.expiresAt).toBeGreaterThan(before)
    t.tick(400 * 24 * 60 * 60 * 1000)
    expect(await t.asSession(r.setSession!)).toEqual({ kind: 'none' })
  })
})

describe('パスキーの一覧と削除', () => {
  it('パスキーは1人1つまで。ログイン中に2つ目は作れない', async () => {
    const t = setup()
    const r = await t.register({ kind: 'none' }, 'pk1')
    const caller = await t.asSession(r.setSession!)
    const o = await authAction('register-options', {}, t.deps(caller))
    expect(o).toMatchObject({ status: 409, body: { error: 'passkey_exists' } })
    const list = await authAction('passkeys', undefined, t.deps(caller))
    expect((list.body.passkeys as { id: string }[]).map((p) => p.id)).toEqual(['pk1'])
  })

  it('options のあとに別の端末でパスキーを作っていたら、あとの方は断る', async () => {
    const t = setup()
    const caller: Caller = { kind: 'clerk', userId: 'user_abc' }
    const o1 = await authAction('register-options', {}, t.deps(caller))
    expect((await t.register(caller, 'pkA')).status).toBe(200)
    const b = o1.body as { challengeId: string; options: { challenge: string } }
    const r = await authAction(
      'register-verify',
      { challengeId: b.challengeId, response: { id: 'pkB', challenge: b.options.challenge } },
      t.deps(caller),
    )
    expect(r).toMatchObject({ status: 409, body: { error: 'passkey_exists' } })
    expect([...t.passkeys.keys()]).toEqual(['pkA'])
  })

  it('ほかの人の challenge で、自分のアカウントにパスキーは足せない', async () => {
    const t = setup()
    const a = await t.register({ kind: 'none' }, 'pkA')
    const b = await t.register({ kind: 'none' }, 'pkB')
    const callerA = await t.asSession(a.setSession!)
    // B は復元コードで入った（パスキーを作り直せる）
    const recB = await authAction('recover', { code: b.body.recoveryCode }, t.deps())
    const callerB = await t.asSession(recB.setSession!)
    const o = await authAction('register-options', {}, t.deps(callerB))
    const { challengeId, options } = o.body as {
      challengeId: string
      options: { challenge: string }
    }
    const r = await authAction(
      'register-verify',
      { challengeId, response: { id: 'evil', challenge: options.challenge } },
      t.deps(callerA),
    )
    expect(r.body).toEqual({ error: 'challenge' })
  })

  it('（1つまでにする前に2つ作った人）消せる。最後の1つは消せない。ほかの人のものは消せない', async () => {
    const t = setup()
    const r = await t.register({ kind: 'none' }, 'pk1')
    const caller = await t.asSession(r.setSession!)
    await t.db.addPasskey({
      id: 'pk2',
      userId: r.body.userId as string,
      name: 'Mac',
      publicKey: 'AQID',
      counter: 0,
      transports: [],
    })
    const other = await t.register({ kind: 'none' }, 'pkX')
    expect((await authAction('delete-passkey', { id: 'pkX' }, t.deps(caller))).status).toBe(404)
    expect((await authAction('delete-passkey', { id: 'pk1' }, t.deps(caller))).status).toBe(200)
    const last = await authAction('delete-passkey', { id: 'pk2' }, t.deps(caller))
    expect(last).toMatchObject({ status: 409, body: { error: 'last_passkey' } })
    expect(other.status).toBe(200)
  })

  it('ログインしていなければ、一覧も削除もできない', async () => {
    const t = setup()
    expect((await authAction('passkeys', undefined, t.deps())).status).toBe(401)
    expect((await authAction('delete-passkey', { id: 'x' }, t.deps())).status).toBe(401)
  })
})

describe('復元コード', () => {
  it('復元コードで入り、新しいパスキーを作ると新しい復元コード。古いコードは2回使えない', async () => {
    const t = setup()
    const r = await t.register({ kind: 'none' }, 'pk1')
    const code = r.body.recoveryCode as string
    // 小文字・ハイフンなしでも同じ
    const rec = await authAction(
      'recover',
      { code: code.toLowerCase().replace(/-/g, '') },
      t.deps(),
    )
    expect(rec).toMatchObject({ status: 200, body: { userId: r.body.userId } })
    const caller = await t.asSession(rec.setSession!)
    expect(caller).toMatchObject({ kind: 'session', passkeyId: null })
    const fresh = await t.register(caller, 'pkNew')
    expect(fresh.body.recoveryCode).toMatch(/^[A-Z2-9-]{14}$/)
    expect(fresh.body.recoveryCode).not.toBe(code)
    expect((await authAction('recover', { code }, t.deps())).status).toBe(401)
  })

  it('入って新しいパスキーを作ると、なくしたパスキーと置きかわる。「ほかを無効にする」と、ほかの端末のセッションが消える', async () => {
    const t = setup()
    const r = await t.register({ kind: 'none' }, 'pkLost')
    const lostPhone = r.setSession!
    const rec = await authAction('recover', { code: r.body.recoveryCode }, t.deps())
    const caller = await t.asSession(rec.setSession!)
    expect((await t.register(caller, 'pkNew')).status).toBe(200)
    // パスキーは1つまでなので、なくした方はもう使えない
    expect([...t.passkeys.keys()]).toEqual(['pkNew'])
    expect((await t.login('pkLost')).body).toEqual({ error: 'unknown_passkey' })
    // なくした iPhone のログインは、まだ残っている（選べば切れる）
    expect(await t.asSession(lostPhone)).toMatchObject({ kind: 'session' })
    // 自分のものでないパスキーは「残す」に選べない
    expect((await authAction('revoke-others', { id: 'nope' }, t.deps(caller))).status).toBe(400)
    expect((await authAction('revoke-others', { id: 'pkNew' }, t.deps(caller))).status).toBe(200)
    expect([...t.passkeys.keys()]).toEqual(['pkNew'])
    expect(await t.asSession(lostPhone)).toEqual({ kind: 'none' })
    expect(await t.asSession(rec.setSession!)).toMatchObject({ kind: 'session' })
  })

  it('作り直すと、古いコードは使えない', async () => {
    const t = setup()
    const r = await t.register({ kind: 'none' }, 'pk1')
    const caller = await t.asSession(r.setSession!)
    const again = await authAction('new-recovery-code', {}, t.deps(caller))
    expect((await authAction('recover', { code: r.body.recoveryCode }, t.deps())).status).toBe(401)
    expect((await authAction('recover', { code: again.body.recoveryCode }, t.deps())).status).toBe(
      200,
    )
  })

  it('まちがいは1時間に10回まで（総当たりを防ぐ）', async () => {
    const t = setup()
    for (let i = 0; i < 10; i++) {
      expect((await authAction('recover', { code: 'AAAA-AAAA-AAAA' }, t.deps())).status).toBe(401)
    }
    expect((await authAction('recover', { code: 'AAAA-AAAA-AAAA' }, t.deps())).status).toBe(429)
  })
})

describe('Clerk からの引き継ぎ', () => {
  it('Clerk でログイン中にパスキーを作ると、同じ ID のアカウントになり、セッションと復元コードが出る', async () => {
    const t = setup()
    const r = await t.register({ kind: 'clerk', userId: 'user_abc' }, 'pk1')
    expect(r.body).toMatchObject({ userId: 'user_abc', recoveryCode: expect.any(String) })
    expect(r.setSession).toMatch(/^nts_/)
    expect(t.users.has('user_abc')).toBe(true)
    expect((await t.login('pk1')).body.userId).toBe('user_abc')
  })

  it('別の端末で引き継ぎ済み（パスキーがある）なら、もう作れない', async () => {
    const t = setup()
    await t.register({ kind: 'clerk', userId: 'user_abc' }, 'pk1')
    const o = await authAction(
      'register-options',
      {},
      t.deps({ kind: 'clerk', userId: 'user_abc' }),
    )
    expect(o).toMatchObject({ status: 409, body: { error: 'passkey_exists' } })
  })

  it('ログインしていない人は、Clerk の ID のアカウントを作れない', async () => {
    const t = setup()
    await t.db.saveChallenge({
      id: 'c1',
      challenge: 'x',
      kind: 'register',
      userId: 'user_abc',
      expiresAt: Date.UTC(2027, 0, 1),
    })
    const r = await authAction(
      'register-verify',
      { challengeId: 'c1', response: { id: 'pk', challenge: 'x' } },
      t.deps(),
    )
    expect(r.body).toEqual({ error: 'challenge' })
  })
})
