/**
 * 本物の SQL を、手元の Postgres（PGlite）で動かして確かめる。
 * migrations の SQL を全部実行したときと、新しい SQL をまだ実行していないときの両方。
 */
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { deleteAccount, type SocialDeps } from './account.js'
import { getFriends, postFriends } from './friends.js'
import { pgliteSql } from './pgliteSql.js'
import { getProfile, putProfile } from './profile.js'
import { patchShare, putProgress } from './progress.js'
import { NotReadyError, sqlSocialDb } from './socialDb.js'
import { getData, putData } from './userData.js'

const migration = (name: string) =>
  readFileSync(new URL(`../../migrations/${name}`, import.meta.url), 'utf8')
const ALL = [
  '001_init.sql',
  '002_social.sql',
  '003_blocks.sql',
  '004_rate_limits.sql',
  '005_profile_photo.sql',
  '007_user_data.sql',
  '008_passkeys.sql',
]
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`

async function setup(files: string[], extra = '') {
  const pg = new PGlite()
  for (const f of files) await pg.exec(migration(f))
  if (extra) await pg.exec(extra)
  const deps: SocialDeps = {
    db: sqlSocialDb(pgliteSql(pg)),
    identity: {
      verify: vi.fn(async (t: string) => ({ ta: 'user_a', tb: 'user_b' })[t] ?? null),
      deleteUser: vi.fn(async () => {}),
    },
  }
  const profile = (token: string, nickname: string, photo: string | null = null) =>
    putProfile(token, { nickname, icon: 'cat', grade: null, bio: '', photo }, deps)
  const friends = async (token: string) =>
    (await getFriends(token, deps)).body as Record<
      string,
      { nickname: string; photo?: unknown; progress?: unknown }[]
    >
  /** a と b をフレンドにする */
  const befriend = async () => {
    const b = (await profile('tb', 'ベニ')).body.profile as { friendCode: string }
    await postFriends('ta', { action: 'request', code: b.friendCode }, deps)
    await postFriends('tb', { action: 'accept', userId: 'user_a' }, deps)
  }
  return { pg, deps, profile, friends, befriend }
}

describe('SQL（migrations を全部実行したとき）', () => {
  it('写真つきのプロフィール・フレンド・応援・進み具合・ブロックが動く', async () => {
    const { deps, profile, friends, befriend } = await setup(ALL)
    expect((await profile('ta', 'あおい', JPEG)).body.profile).toMatchObject({ photo: JPEG })
    await befriend()
    await postFriends('ta', { action: 'cheer', userId: 'user_b', stamp: 'erai' }, deps)
    await putProgress('ta', { day: '2026-11-24', doneCount: 2, redCount: 1 }, deps)

    const b = await friends('tb')
    expect(b.friends.map((p) => [p.nickname, p.photo])).toEqual([['あおい', JPEG]])
    expect(b.friends[0]).toMatchObject({
      progress: { day: '2026-11-24', doneCount: 2, redCount: 1 },
    })
    expect(b.cheers).toHaveLength(1)

    await postFriends('tb', { action: 'block', userId: 'user_a' }, deps)
    const after = await friends('tb')
    expect(after.blocked.map((p) => p.nickname)).toEqual(['あおい'])
    expect(after.friends).toEqual([])
    expect(after.cheers).toEqual([]) // ブロックした人の応援は出さない
  })
  it('フレンドがアイコン（写真・絵）を変えたら、次に読み込んだ一覧に新しいアイコンが出る', async () => {
    const { deps, profile, friends, befriend } = await setup(ALL)
    await profile('ta', 'あおい')
    await befriend()
    expect((await friends('tb')).friends[0]).toMatchObject({ icon: 'cat', photo: null })

    // 写真にする
    await profile('ta', 'あおい', JPEG)
    expect((await friends('tb')).friends[0]).toMatchObject({ photo: JPEG })

    // 別の写真に変える
    const JPEG2 = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9]).toString('base64')}`
    await profile('ta', 'あおい', JPEG2)
    expect((await friends('tb')).friends[0]).toMatchObject({ photo: JPEG2 })

    // 写真をやめて絵に戻す
    await putProfile(
      'ta',
      { nickname: 'あおい', icon: 'dog', grade: null, bio: '', photo: null },
      deps,
    )
    expect((await friends('tb')).friends[0]).toMatchObject({ icon: 'dog', photo: null })
  })
})

describe('SQL（新しい SQL をまだ実行していないとき）', () => {
  it('写真の列（005）・ブロック（003）がなくても、プロフィールとフレンドは読める', async () => {
    const { deps, profile, friends, befriend } = await setup(['001_init.sql', '002_social.sql'])
    // 写真は置けないが、ほかは保存できる
    expect((await profile('ta', 'あおい', JPEG)).body.profile).toMatchObject({
      nickname: 'あおい',
      photo: null,
    })
    expect((await getProfile('ta', deps)).body).toMatchObject({ profile: { nickname: 'あおい' } })
    await befriend()
    await postFriends('ta', { action: 'cheer', userId: 'user_b', stamp: 'erai' }, deps)
    const b = await friends('tb')
    expect(b.friends.map((p) => p.nickname)).toEqual(['あおい'])
    expect(b.blocked).toEqual([])
    expect(b.cheers).toHaveLength(1)
    // ブロックだけは「まだ準備中」で断る
    await expect(postFriends('tb', { action: 'block', userId: 'user_a' }, deps)).rejects.toThrow(
      NotReadyError,
    )
  })

  it('応援・進み具合のテーブルがなくても、フレンドは読める（その操作だけ断る）', async () => {
    const { deps, profile, friends, befriend } = await setup(
      ALL,
      'drop table cheers; drop table progress;',
    )
    await profile('ta', 'あおい')
    await befriend()
    const b = await friends('tb')
    expect(b.friends.map((p) => [p.nickname, p.progress])).toEqual([['あおい', null]])
    expect(b.cheers).toEqual([])
    await expect(
      putProgress('ta', { day: '2026-11-24', doneCount: 1, redCount: 0 }, deps),
    ).rejects.toThrow(NotReadyError)
    await expect(patchShare('ta', { share: false }, deps)).rejects.toThrow(NotReadyError)
    await expect(
      postFriends('ta', { action: 'cheer', userId: 'user_b', stamp: 'erai' }, deps),
    ).rejects.toThrow(NotReadyError)
  })

  it('あとから SQL を実行すれば、次の操作からすぐ使える', async () => {
    const { pg, deps, profile, befriend, friends } = await setup(['001_init.sql', '002_social.sql'])
    await profile('ta', 'あおい')
    await befriend()
    await expect(postFriends('tb', { action: 'block', userId: 'user_a' }, deps)).rejects.toThrow(
      NotReadyError,
    )
    await pg.exec(migration('003_blocks.sql'))
    expect((await postFriends('tb', { action: 'block', userId: 'user_a' }, deps)).status).toBe(200)
    expect((await friends('tb')).blocked.map((p) => p.nickname)).toEqual(['あおい'])
  })

  it('「ない」と覚えている間に SQL を実行しても、最初の操作から断らない', async () => {
    const { pg, deps, profile, befriend } = await setup(['001_init.sql', '002_social.sql'])
    await profile('ta', 'あおい')
    await befriend() // ここで有る無しを調べて「ブロックのテーブルはない」と覚える
    await pg.exec(migration('003_blocks.sql'))
    expect((await postFriends('tb', { action: 'block', userId: 'user_a' }, deps)).status).toBe(200)
  })
})

describe('SQL（課題・予定・せっていの保存）', () => {
  const data = { tasks: [{ id: 't1', title: '関連図' }], schedule: { '2026-12-01': 'practice' } }

  it('置く・読む・rev がちがえば断る・退会で消える', async () => {
    const { deps, profile } = await setup(ALL)
    expect((await getData('ta', deps)).body).toEqual({ data: null, rev: 0, updatedAt: null })
    expect((await putData('ta', { data, baseRev: 0 }, deps)).body).toEqual({ rev: 1 })
    expect((await putData('ta', { data, baseRev: 0 }, deps)).status).toBe(409)
    expect((await putData('ta', { data: { tasks: [] }, baseRev: 1 }, deps)).body).toEqual({
      rev: 2,
    })
    expect((await putData('ta', { data, baseRev: 1 }, deps)).status).toBe(409)
    expect((await getData('ta', deps)).body).toMatchObject({ data: { tasks: [] }, rev: 2 })
    expect((await getData('tb', deps)).body).toMatchObject({ data: null })
    // プロフィールがなくても置ける。退会すると消える
    await profile('ta', 'あおい')
    await deleteAccount('ta', deps)
    expect((await getData('ta', deps)).body).toMatchObject({ data: null, rev: 0 })
  })

  it('テーブル（007）がなくても読める（空として）。置くのは断る。あとで作ればすぐ使える', async () => {
    const { pg, deps } = await setup(ALL.filter((f) => f !== '007_user_data.sql'))
    expect((await getData('ta', deps)).body).toMatchObject({ data: null, rev: 0 })
    await expect(deleteAccount('ta', deps)).resolves.toMatchObject({ status: 200 })
    await expect(putData('ta', { data, baseRev: 0 }, deps)).rejects.toThrow(NotReadyError)
    await pg.exec(migration('007_user_data.sql'))
    expect((await putData('ta', { data, baseRev: 0 }, deps)).body).toEqual({ rev: 1 })
  })
})

describe('SQL（パスキーでのログイン 008）', () => {
  const pk = (id: string, userId: string) => ({
    id,
    userId,
    name: 'iPhone',
    publicKey: 'AQID',
    counter: 0,
    transports: ['internal', 'hybrid'],
  })

  it('パスキー：足す・読む・一覧・使う・最後の1つは消せない・ほかの人のは消せない', async () => {
    const { deps } = await setup(ALL)
    const db = deps.db
    await db.ensureUser('u_a')
    await db.ensureUser('u_a') // 2回目は何もしない
    await db.ensureUser('u_b')
    await db.addPasskey(pk('p1', 'u_a'))
    await db.addPasskey(pk('p2', 'u_a'))
    await db.addPasskey(pk('pb', 'u_b'))
    expect(await db.getPasskey('p1')).toMatchObject({
      userId: 'u_a',
      publicKey: 'AQID',
      counter: 0,
      transports: ['internal', 'hybrid'],
      lastUsedAt: null,
    })
    await db.usePasskey('p1', 5, Date.UTC(2026, 11, 1))
    expect(await db.getPasskey('p1')).toMatchObject({
      counter: 5,
      lastUsedAt: Date.UTC(2026, 11, 1),
    })
    expect((await db.listPasskeys('u_a')).map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(await db.deletePasskey('u_a', 'pb')).toBe('missing')
    expect(await db.deletePasskey('u_a', 'p1')).toBe('ok')
    expect(await db.deletePasskey('u_a', 'p2')).toBe('last')
    await db.addPasskey(pk('p3', 'u_a'))
    await db.deleteOtherPasskeys('u_a', 'p3')
    expect((await db.listPasskeys('u_a')).map((p) => p.id)).toEqual(['p3'])
  })

  it('セッション・challenge・復元コード', async () => {
    const { deps } = await setup(ALL)
    const db = deps.db
    await db.ensureUser('u_a')
    const exp = Date.UTC(2027, 0, 1)
    await db.createSession({ tokenHash: 'h1', userId: 'u_a', passkeyId: null, expiresAt: exp })
    await db.createSession({ tokenHash: 'h2', userId: 'u_a', passkeyId: 'p1', expiresAt: exp })
    expect(await db.getSession('h1')).toMatchObject({
      userId: 'u_a',
      passkeyId: null,
      expiresAt: exp,
    })
    await db.touchSession('h1', exp + 1000, Date.UTC(2026, 11, 2))
    expect(await db.getSession('h1')).toMatchObject({
      expiresAt: exp + 1000,
      touchedAt: Date.UTC(2026, 11, 2),
    })
    await db.deleteOtherSessions('u_a', 'h1')
    expect(await db.getSession('h2')).toBeNull()
    await db.deleteSession('h1')
    expect(await db.getSession('h1')).toBeNull()

    await db.saveChallenge({
      id: 'c1',
      challenge: 'xyz',
      kind: 'login',
      userId: null,
      expiresAt: exp,
    })
    expect(await db.takeChallenge('c1')).toMatchObject({
      challenge: 'xyz',
      kind: 'login',
      userId: null,
    })
    expect(await db.takeChallenge('c1')).toBeNull() // 1回だけ

    await db.setRecoveryCode('u_a', 'code1')
    await db.setRecoveryCode('u_a', 'code2') // 作り直すと古いのは使えない
    expect(await db.takeRecoveryCode('code1')).toBeNull()
    expect(await db.takeRecoveryCode('code2')).toBe('u_a')
    expect(await db.takeRecoveryCode('code2')).toBeNull()
  })

  it('退会すると、アカウント・パスキー・セッション・復元コードも消える', async () => {
    const { deps } = await setup(ALL)
    const db = deps.db
    await db.ensureUser('u_a')
    await db.addPasskey(pk('p1', 'u_a'))
    await db.createSession({
      tokenHash: 'h1',
      userId: 'u_a',
      passkeyId: 'p1',
      expiresAt: Date.UTC(2027, 0, 1),
    })
    await db.setRecoveryCode('u_a', 'code')
    await deleteAccount('nobody', deps) // ログインしていなければ何も消さない
    await db.deleteUserData('u_a')
    expect(await db.getPasskey('p1')).toBeNull()
    expect(await db.getSession('h1')).toBeNull()
    expect(await db.takeRecoveryCode('code')).toBeNull()
  })

  it('008 をまだ実行していなければ、ログインの操作だけ断る（ほかは動く・退会もできる）', async () => {
    const { pg, deps, profile } = await setup(ALL.filter((f) => f !== '008_passkeys.sql'))
    expect((await profile('ta', 'あおい')).status).toBe(200)
    await expect(deps.db.deleteUserData('user_a')).resolves.toBeUndefined()
    await expect(deps.db.getSession('h')).rejects.toThrow(NotReadyError)
    await expect(deps.db.ensureUser('u_a')).rejects.toThrow(NotReadyError)
    // あとから実行すれば、すぐ使える
    await pg.exec(migration('008_passkeys.sql'))
    await expect(deps.db.ensureUser('u_a')).resolves.toBeUndefined()
  })
})
