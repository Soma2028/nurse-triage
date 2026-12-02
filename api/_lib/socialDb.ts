/**
 * ログイン・プロフィール・フレンド・課題の保存の DB（SPEC-social.md）。通知の db.ts とは分けておく。
 * 課題名・課題の中身は user_data にだけ入れる（ログインした人の保存のため）。
 */
import { neon, type NeonQueryFunction } from '@neondatabase/serverless'
import type { PushTarget } from './db.js'
import type { Profile, ProfileIcon, ProfileInput } from './profile.js'

export interface SocialDb {
  getProfile(userId: string): Promise<Profile | null>
  /**
   * プロフィールを作る・直す。friendCode は初めて作るときだけ使う（直すときはいまのコードのまま）。
   * そのコードがほかの人と重なったら null（呼ぶ側が別のコードでやり直す）
   */
  saveProfile(userId: string, input: ProfileInput, friendCode: string): Promise<Profile | null>
  /**
   * 退会：その人のデータをまとめて消す。profiles を消すと、フレンド・申請・応援・進み具合も
   * on delete cascade で消える。端末に付けたユーザー ID も外す
   */
  deleteUserData(userId: string): Promise<void>

  // ---- フレンド ----
  /** フレンドコードの持ち主。いなければ null */
  findUserByCode(code: string): Promise<string | null>
  /** その人から見た、フレンド・届いた申請・送った申請・ブロックした人 */
  friendLists(userId: string): Promise<FriendLists>
  /** a から見た b との関係 */
  relation(a: string, b: string): Promise<Relation>
  countFriends(userId: string): Promise<number>
  addRequest(from: string, to: string): Promise<void>
  deleteRequest(from: string, to: string): Promise<void>
  /** フレンドにする（2人の間の申請はどちら向きも消す） */
  makeFriends(a: string, b: string): Promise<void>
  removeFriend(a: string, b: string): Promise<void>
  /** ブロックする（フレンドと、2人の間の申請も消す） */
  block(blocker: string, blocked: string): Promise<void>
  unblock(blocker: string, blocked: string): Promise<void>
  /** フレンドコードを作り直す。ほかの人と重なったら false */
  setFriendCode(userId: string, code: string): Promise<boolean>

  // ---- 今日の進み具合 ----
  saveProgress(userId: string, p: ProgressInput): Promise<void>
  /** 見せるのをやめたら、置いてある進み具合も消す */
  setShareProgress(userId: string, share: boolean): Promise<void>

  // ---- 応援 ----
  /** from から to へ、since 以降に送った応援の数（1日の上限を見るため） */
  countCheers(from: string, to: string, since: number): Promise<number>
  addCheer(from: string, to: string, stamp: Stamp): Promise<void>

  // ---- 端末（応援を通知で届けるため） ----
  /** 通知の端末の secret の SHA-256。端末がなければ null */
  deviceSecretHash(deviceId: string): Promise<string | null>
  /** 端末にユーザー ID を付ける（同じ端末で別の人がログインしたら付け替える） */
  linkDevice(deviceId: string, userId: string): Promise<void>
  /** その人の端末なら、ユーザー ID を外す */
  unlinkDevice(deviceId: string, userId: string): Promise<void>
  /** その人の端末すべての通知の宛先 */
  userSubscriptions(userId: string): Promise<PushTarget[]>
  deleteSubscriptionByEndpoint(endpoint: string): Promise<void>

  // ---- 課題・予定・せっていの保存 ----
  /** 保存してあるデータ。まだなければ null */
  getUserData(userId: string): Promise<UserData | null>
  /**
   * データを置く。いまの rev が baseRev のときだけ置き、新しい rev を返す（まだなければ baseRev は 0）。
   * 別の端末が先に置いていて rev がちがう・行がないのに baseRev が 0 でない、ときは null
   */
  saveUserData(userId: string, data: unknown, baseRev: number): Promise<number | null>

  // ---- パスキーでのログイン（008） ----
  /** アカウントがなければ作る */
  ensureUser(userId: string): Promise<void>
  addPasskey(p: NewPasskey): Promise<void>
  getPasskey(id: string): Promise<StoredPasskey | null>
  listPasskeys(userId: string): Promise<PasskeyInfo[]>
  /** ログインに使った：counter と最後に使った日を書く */
  usePasskey(id: string, counter: number, at: number): Promise<void>
  /** その人のパスキーを消す。最後の1つは消さない（'last'）。その人のものでなければ 'missing' */
  deletePasskey(userId: string, id: string): Promise<'ok' | 'last' | 'missing'>
  /** keepId 以外のパスキーを消す（復元のあと「ほかを無効にする」） */
  deleteOtherPasskeys(userId: string, keepId: string): Promise<void>
  createSession(s: NewSession): Promise<void>
  getSession(tokenHash: string): Promise<StoredSession | null>
  /** セッションの期限をのばす */
  touchSession(tokenHash: string, expiresAt: number, at: number): Promise<void>
  deleteSession(tokenHash: string): Promise<void>
  /** keepHash 以外のセッションを消す（ほかの端末のログインを無効にする） */
  deleteOtherSessions(userId: string, keepHash: string): Promise<void>
  saveChallenge(c: AuthChallenge): Promise<void>
  /** challenge を取り出して消す（1回だけ使える）。なければ null */
  takeChallenge(id: string): Promise<AuthChallenge | null>
  /** 復元コードを置く（前のものは置きかわる） */
  setRecoveryCode(userId: string, codeHash: string): Promise<void>
  /** 復元コードを使う：持ち主の ID を返して消す。なければ null */
  takeRecoveryCode(codeHash: string): Promise<string | null>
}

export interface NewPasskey {
  id: string // credential id（base64url）
  userId: string
  name: string
  publicKey: string // base64url
  counter: number
  transports: string[]
}

export interface StoredPasskey extends NewPasskey {
  createdAt: number
  lastUsedAt: number | null
}

/** アカウントのページに出すパスキー（公開鍵などは出さない） */
export interface PasskeyInfo {
  id: string
  name: string
  createdAt: number
  lastUsedAt: number | null
}

export interface NewSession {
  tokenHash: string
  userId: string
  passkeyId: string | null
  expiresAt: number
}

export interface StoredSession extends NewSession {
  touchedAt: number
}

export interface AuthChallenge {
  id: string
  challenge: string
  kind: 'register' | 'login'
  userId: string | null
  expiresAt: number
}

/** 保存してあるデータ（端末の nurse-triage-v1 と同じ形の JSON） */
export interface UserData {
  data: unknown
  rev: number
  updatedAt: number // epoch ms
}

/** 応援のスタンプ */
export const STAMPS = ['ganbare', 'otsukare', 'issho', 'erai'] as const
export type Stamp = (typeof STAMPS)[number]

/** 届いた応援（送った人と、いつ・どのスタンプか） */
export interface Cheer {
  id: number
  from: Person
  stamp: Stamp
  createdAt: number // epoch ms
}

/** 今日の進み具合（課題名・種類・締切は含まない。数だけ） */
export interface ProgressInput {
  day: string // 端末の日付 YYYY-MM-DD
  doneCount: number // その日に完了にした課題の数
  redCount: number // いまの赤の課題の数
}

export interface Progress extends ProgressInput {
  updatedAt: number // epoch ms
}

/** フレンドの一覧などに出す人（課題のことは何も含まない） */
export interface Person {
  userId: string
  nickname: string
  icon: ProfileIcon
  grade: number | null
  bio: string
  photo: string | null // 写真のアイコン（なければ絵のアイコン）
  /** フレンドの一覧でだけ入る。見せない設定・まだ送っていなければ null */
  progress?: Progress | null
}

export interface FriendLists {
  cheers: Cheer[] // 届いた応援（新しい順・最近の分だけ）
  friends: Person[]
  incoming: Person[] // 届いた申請
  outgoing: Person[] // 送った申請
  blocked: Person[] // ブロックした人
}

export interface Relation {
  friends: boolean
  requested: boolean // a → b の申請がある
  requestedBy: boolean // b → a の申請がある
  blocked: boolean // a が b をブロックしている
  blockedBy: boolean // b が a をブロックしている
}

/** friendships は user_a < user_b の1行で1組 */
export const pair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a])

/** まだ作られていないテーブルや列を使う操作をしたとき（503 にする） */
export class NotReadyError extends Error {
  readonly what: string
  constructor(what: string) {
    super(`${what} がまだない（migrations の SQL を実行する）`)
    this.what = what
  }
}

/** neon() の返す、タグ付きテンプレートで SQL を送る関数（テストでは PGlite に差し替える） */
export type SqlTag = NeonQueryFunction<false, false>

/** あとから足したテーブル・列があるか。ないものは、ないものとして読む（読み込みを止めない） */
interface Schema {
  photo: boolean // profiles.photo（005）
  shareProgress: boolean // profiles.share_progress（002）
  progress: boolean // progress（002）
  cheers: boolean // cheers（002）
  blocks: boolean // blocks（003）
  deviceUser: boolean // devices.user_id（002）
  userData: boolean // user_data（007）
  auth: boolean // users・passkeys・sessions・auth_challenges・recovery_codes（008）
}

/** テーブルの有る無しを調べ直す間隔 */
const SCHEMA_TTL_MS = 5 * 60 * 1000

/** テーブルや列がないときのエラー（SQLSTATE） */
const MISSING = new Set(['42P01', '42703'])

export function neonSocialDb(databaseUrl: string): SocialDb {
  return sqlSocialDb(neon(databaseUrl))
}

export function sqlSocialDb(sql: SqlTag): SocialDb {
  let cache: { at: number; value: Promise<Schema> } | null = null

  const probe = async (): Promise<Schema> => {
    const rows = await sql`
      select
        exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'profiles' and column_name = 'photo') as photo,
        exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'profiles' and column_name = 'share_progress') as share_progress,
        exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'devices' and column_name = 'user_id') as device_user,
        to_regclass('public.progress') is not null as progress,
        to_regclass('public.cheers') is not null as cheers,
        to_regclass('public.blocks') is not null as blocks,
        to_regclass('public.user_data') is not null as user_data,
        (to_regclass('public.users') is not null and to_regclass('public.passkeys') is not null
          and to_regclass('public.sessions') is not null and to_regclass('public.auth_challenges') is not null
          and to_regclass('public.recovery_codes') is not null) as auth`
    const r = rows[0]
    return {
      photo: r.photo,
      shareProgress: r.share_progress,
      progress: r.progress,
      cheers: r.cheers,
      blocks: r.blocks,
      deviceUser: r.device_user,
      userData: r.user_data,
      auth: r.auth,
    }
  }

  /** いまのテーブルの有る無し（5分ごとに調べ直す。調べられなければ次にまた調べる） */
  const schema = (): Promise<Schema> => {
    if (!cache || Date.now() - cache.at > SCHEMA_TTL_MS) {
      const value = probe().catch((e) => {
        cache = null
        throw e
      })
      cache = { at: Date.now(), value }
    }
    return cache.value
  }

  /** テーブルや列がないエラーが出たら、次は調べ直す（覚えている有る無しが古いかもしれない） */
  const run = async <T>(f: (s: Schema) => Promise<T>): Promise<T> => {
    // 覚えている有る無しを使うか（調べたばかりなら、断っても調べ直さない）
    const remembered = cache !== null && Date.now() - cache.at <= SCHEMA_TTL_MS
    try {
      return await f(await schema())
    } catch (e) {
      if (e instanceof NotReadyError) {
        cache = null
        // 「ない」と覚えていたせいで断った：SQL を実行した直後かもしれないので、調べ直して1回だけやり直す
        // （NotReadyError はどの操作でも書き込みの前に出すので、やり直しても二重にならない）
        if (remembered) return run(f)
      } else if (MISSING.has((e as { code?: string }).code ?? '')) {
        cache = null
      }
      throw e
    }
  }

  /** パスキーのテーブル（008）を使う操作。まだなければ 503 にする */
  const needAuth = <T>(f: () => Promise<T>): Promise<T> =>
    run(async (s) => {
      if (!s.auth) throw new NotReadyError('users・passkeys・sessions（008）')
      return f()
    })

  /** フレンドの一覧などに出す人の列（写真の列がなければ null） */
  const personCols = (s: Schema) =>
    s.photo
      ? sql`p.user_id, p.nickname, p.icon, p.grade, p.bio, p.photo`
      : sql`p.user_id, p.nickname, p.icon, p.grade, p.bio, null::text as photo`

  const profileCols = (s: Schema) =>
    sql`nickname, icon, grade, bio, ${s.photo ? sql`photo` : sql`null::text as photo`},
        friend_code, ${s.shareProgress ? sql`share_progress` : sql`true as share_progress`}`

  return {
    getProfile: (userId) =>
      run(async (s) => {
        const rows = await sql`select ${profileCols(s)} from profiles where user_id = ${userId}`
        return rows[0] ? toProfile(rows[0]) : null
      }),

    saveProfile: (userId, p, friendCode) =>
      run(async (s) => {
        try {
          // 写真の列がまだなければ、写真だけ置かない（ほかは保存する）
          const rows = s.photo
            ? await sql`
                insert into profiles (user_id, nickname, icon, grade, bio, photo, friend_code)
                values (${userId}, ${p.nickname}, ${p.icon}, ${p.grade}, ${p.bio}, ${p.photo}, ${friendCode})
                on conflict (user_id) do update
                  set nickname = excluded.nickname, icon = excluded.icon,
                      grade = excluded.grade, bio = excluded.bio, photo = excluded.photo
                returning ${profileCols(s)}`
            : await sql`
                insert into profiles (user_id, nickname, icon, grade, bio, friend_code)
                values (${userId}, ${p.nickname}, ${p.icon}, ${p.grade}, ${p.bio}, ${friendCode})
                on conflict (user_id) do update
                  set nickname = excluded.nickname, icon = excluded.icon,
                      grade = excluded.grade, bio = excluded.bio
                returning ${profileCols(s)}`
          return toProfile(rows[0])
        } catch (e) {
          // フレンドコードがほかの人と重なった
          if ((e as { code?: string }).code === '23505') return null
          throw e
        }
      }),

    async findUserByCode(code) {
      const rows = await sql`select user_id from profiles where friend_code = ${code}`
      return (rows[0]?.user_id as string | undefined) ?? null
    },

    friendLists: (userId) =>
      run(async (s) => {
        const cols = personCols(s)
        const withProgress = s.progress && s.shareProgress
        const [cheers, friends, incoming, outgoing, blocked] = await Promise.all([
          // 届いた応援：14日以内の30件。ブロックした人からのものは出さない
          s.cheers
            ? sql`select c.id, c.stamp, c.created_at, ${cols}
                  from cheers c join profiles p on p.user_id = c.from_user
                  where c.to_user = ${userId}
                    and c.created_at > now() - interval '14 days'
                    ${
                      s.blocks
                        ? sql`and not exists (select 1 from blocks b
                                              where b.blocker = ${userId} and b.blocked = c.from_user)`
                        : sql``
                    }
                  order by c.created_at desc limit 30`
            : Promise.resolve([]),
          withProgress
            ? sql`select ${cols}, pr.day::text as day, pr.done_count, pr.red_count, pr.updated_at
                  from friendships f
                  join profiles p on p.user_id = case when f.user_a = ${userId} then f.user_b else f.user_a end
                  left join progress pr on pr.user_id = p.user_id and p.share_progress
                  where f.user_a = ${userId} or f.user_b = ${userId}
                  order by p.nickname`
            : sql`select ${cols}, null::text as day
                  from friendships f
                  join profiles p on p.user_id = case when f.user_a = ${userId} then f.user_b else f.user_a end
                  where f.user_a = ${userId} or f.user_b = ${userId}
                  order by p.nickname`,
          sql`select ${cols} from friend_requests r join profiles p on p.user_id = r.from_user
              where r.to_user = ${userId} order by r.created_at desc`,
          sql`select ${cols} from friend_requests r join profiles p on p.user_id = r.to_user
              where r.from_user = ${userId} order by r.created_at desc`,
          s.blocks
            ? sql`select ${cols} from blocks b join profiles p on p.user_id = b.blocked
                  where b.blocker = ${userId} order by b.created_at desc`
            : Promise.resolve([]),
        ])
        return {
          cheers: cheers.map((r) => ({
            id: Number(r.id),
            from: toPerson(r),
            stamp: r.stamp as Stamp,
            createdAt: new Date(r.created_at as string | Date).getTime(),
          })),
          friends: friends.map((r) => ({ ...toPerson(r), progress: toProgress(r) })),
          incoming: incoming.map(toPerson),
          outgoing: outgoing.map(toPerson),
          blocked: blocked.map(toPerson),
        }
      }),

    relation: (a, b) =>
      run(async (s) => {
        const [x, y] = pair(a, b)
        const rows = await sql`
          select
            exists (select 1 from friendships where user_a = ${x} and user_b = ${y}) as friends,
            exists (select 1 from friend_requests where from_user = ${a} and to_user = ${b}) as requested,
            exists (select 1 from friend_requests where from_user = ${b} and to_user = ${a}) as requested_by,
            ${
              s.blocks
                ? sql`exists (select 1 from blocks where blocker = ${a} and blocked = ${b}) as blocked,
                      exists (select 1 from blocks where blocker = ${b} and blocked = ${a}) as blocked_by`
                : sql`false as blocked, false as blocked_by`
            }`
        const r = rows[0]
        return {
          friends: r.friends,
          requested: r.requested,
          requestedBy: r.requested_by,
          blocked: r.blocked,
          blockedBy: r.blocked_by,
        }
      }),

    async countFriends(userId) {
      const rows = await sql`
        select count(*)::int as n from friendships where user_a = ${userId} or user_b = ${userId}`
      return rows[0].n as number
    },

    async addRequest(from, to) {
      await sql`
        insert into friend_requests (from_user, to_user) values (${from}, ${to})
        on conflict do nothing`
    },

    async deleteRequest(from, to) {
      await sql`delete from friend_requests where from_user = ${from} and to_user = ${to}`
    },

    async makeFriends(a, b) {
      const [x, y] = pair(a, b)
      await sql.transaction([
        sql`insert into friendships (user_a, user_b) values (${x}, ${y}) on conflict do nothing`,
        sql`delete from friend_requests
            where (from_user = ${a} and to_user = ${b}) or (from_user = ${b} and to_user = ${a})`,
      ])
    },

    async removeFriend(a, b) {
      const [x, y] = pair(a, b)
      await sql`delete from friendships where user_a = ${x} and user_b = ${y}`
    },

    block: (blocker, blocked) =>
      run(async (s) => {
        if (!s.blocks) throw new NotReadyError('blocks')
        const [x, y] = pair(blocker, blocked)
        await sql.transaction([
          sql`insert into blocks (blocker, blocked) values (${blocker}, ${blocked}) on conflict do nothing`,
          sql`delete from friendships where user_a = ${x} and user_b = ${y}`,
          sql`delete from friend_requests
              where (from_user = ${blocker} and to_user = ${blocked})
                 or (from_user = ${blocked} and to_user = ${blocker})`,
        ])
      }),

    unblock: (blocker, blocked) =>
      run(async (s) => {
        if (!s.blocks) return // ブロックのテーブルがなければ、外すものもない
        await sql`delete from blocks where blocker = ${blocker} and blocked = ${blocked}`
      }),

    async setFriendCode(userId, code) {
      try {
        await sql`update profiles set friend_code = ${code} where user_id = ${userId}`
        return true
      } catch (e) {
        if ((e as { code?: string }).code === '23505') return false
        throw e
      }
    },

    saveProgress: (userId, p) =>
      run(async (s) => {
        if (!s.progress) throw new NotReadyError('progress')
        await sql`
          insert into progress (user_id, day, done_count, red_count, updated_at)
          values (${userId}, ${p.day}::date, ${p.doneCount}, ${p.redCount}, now())
          on conflict (user_id) do update
            set day = excluded.day, done_count = excluded.done_count,
                red_count = excluded.red_count, updated_at = now()`
      }),

    setShareProgress: (userId, share) =>
      run(async (s) => {
        if (!s.shareProgress || !s.progress) throw new NotReadyError('progress')
        await sql.transaction([
          sql`update profiles set share_progress = ${share} where user_id = ${userId}`,
          ...(share ? [] : [sql`delete from progress where user_id = ${userId}`]),
        ])
      }),

    countCheers: (from, to, since) =>
      run(async (s) => {
        if (!s.cheers) throw new NotReadyError('cheers')
        const rows = await sql`
          select count(*)::int as n from cheers
          where from_user = ${from} and to_user = ${to}
            and created_at >= ${new Date(since).toISOString()}::timestamptz`
        return rows[0].n as number
      }),

    addCheer: (from, to, stamp) =>
      run(async (s) => {
        if (!s.cheers) throw new NotReadyError('cheers')
        await sql`insert into cheers (from_user, to_user, stamp) values (${from}, ${to}, ${stamp})`
      }),

    async deviceSecretHash(deviceId) {
      const rows = await sql`select secret_hash from devices where id = ${deviceId}`
      return (rows[0]?.secret_hash as string | undefined) ?? null
    },

    linkDevice: (deviceId, userId) =>
      run(async (s) => {
        if (!s.deviceUser) throw new NotReadyError('devices.user_id')
        await sql`update devices set user_id = ${userId} where id = ${deviceId}`
      }),

    unlinkDevice: (deviceId, userId) =>
      run(async (s) => {
        if (!s.deviceUser) return
        await sql`update devices set user_id = null where id = ${deviceId} and user_id = ${userId}`
      }),

    userSubscriptions: (userId) =>
      run(async (s) => {
        if (!s.deviceUser) return [] // 端末にユーザーを付けられなければ、通知は届けない
        const rows = await sql`
          select s.endpoint, s.p256dh, s.auth from subscriptions s
          join devices d on d.id = s.device_id
          where d.user_id = ${userId}`
        return rows.map((r) => ({ endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth }))
      }),

    async deleteSubscriptionByEndpoint(endpoint) {
      await sql`delete from subscriptions where endpoint = ${endpoint}`
    },

    getUserData: (userId) =>
      run(async (s) => {
        if (!s.userData) return null // まだテーブルがなければ、何も保存していないのと同じ
        const rows =
          await sql`select data, rev, updated_at from user_data where user_id = ${userId}`
        const r = rows[0]
        return r
          ? { data: r.data, rev: r.rev as number, updatedAt: new Date(r.updated_at).getTime() }
          : null
      }),

    saveUserData: (userId, data, baseRev) =>
      run(async (s) => {
        if (!s.userData) throw new NotReadyError('user_data')
        const json = JSON.stringify(data)
        // baseRev が 0 なら、まだ行がないときだけ作る。ほかは rev が同じときだけ置き換える
        const rows =
          baseRev === 0
            ? await sql`
                insert into user_data (user_id, data, rev, updated_at)
                values (${userId}, ${json}::jsonb, 1, now())
                on conflict (user_id) do nothing
                returning rev`
            : await sql`
                update user_data set data = ${json}::jsonb, rev = rev + 1, updated_at = now()
                where user_id = ${userId} and rev = ${baseRev}
                returning rev`
        return (rows[0]?.rev as number | undefined) ?? null
      }),

    ensureUser: (userId) =>
      needAuth(async () => {
        await sql`insert into users (id) values (${userId}) on conflict (id) do nothing`
      }),

    addPasskey: (p) =>
      needAuth(async () => {
        await sql`
          insert into passkeys (id, user_id, name, public_key, counter, transports)
          values (${p.id}, ${p.userId}, ${p.name}, ${p.publicKey}, ${p.counter}, ${p.transports})`
      }),

    getPasskey: (id) =>
      needAuth(async () => {
        const rows = await sql`
          select id, user_id, name, public_key, counter, transports, created_at, last_used_at
          from passkeys where id = ${id}`
        const r = rows[0]
        return r
          ? {
              id: r.id,
              userId: r.user_id,
              name: r.name,
              publicKey: r.public_key,
              counter: Number(r.counter),
              transports: (r.transports as string[]) ?? [],
              createdAt: new Date(r.created_at).getTime(),
              lastUsedAt: r.last_used_at ? new Date(r.last_used_at).getTime() : null,
            }
          : null
      }),

    listPasskeys: (userId) =>
      needAuth(async () => {
        const rows = await sql`
          select id, name, created_at, last_used_at from passkeys
          where user_id = ${userId} order by created_at`
        return rows.map((r) => ({
          id: r.id as string,
          name: r.name as string,
          createdAt: new Date(r.created_at).getTime(),
          lastUsedAt: r.last_used_at ? new Date(r.last_used_at).getTime() : null,
        }))
      }),

    usePasskey: (id, counter, at) =>
      needAuth(async () => {
        await sql`update passkeys set counter = ${counter}, last_used_at = ${new Date(at).toISOString()}::timestamptz
                  where id = ${id}`
      }),

    deletePasskey: (userId, id) =>
      needAuth(async () => {
        // 最後の1つは消さない（数えるのと消すのを1つの文で）
        const rows = await sql`
          delete from passkeys
          where id = ${id} and user_id = ${userId}
            and (select count(*) from passkeys where user_id = ${userId}) > 1
          returning id`
        if (rows[0]) return 'ok'
        const mine = await sql`select 1 from passkeys where id = ${id} and user_id = ${userId}`
        return mine[0] ? 'last' : 'missing'
      }),

    deleteOtherPasskeys: (userId, keepId) =>
      needAuth(async () => {
        await sql`delete from passkeys where user_id = ${userId} and id <> ${keepId}`
      }),

    createSession: (x) =>
      needAuth(async () => {
        await sql`
          insert into sessions (token_hash, user_id, passkey_id, expires_at)
          values (${x.tokenHash}, ${x.userId}, ${x.passkeyId}, ${new Date(x.expiresAt).toISOString()}::timestamptz)`
      }),

    getSession: (tokenHash) =>
      needAuth(async () => {
        const rows = await sql`
          select token_hash, user_id, passkey_id, expires_at, touched_at from sessions
          where token_hash = ${tokenHash}`
        const r = rows[0]
        return r
          ? {
              tokenHash: r.token_hash,
              userId: r.user_id,
              passkeyId: r.passkey_id ?? null,
              expiresAt: new Date(r.expires_at).getTime(),
              touchedAt: new Date(r.touched_at).getTime(),
            }
          : null
      }),

    touchSession: (tokenHash, expiresAt, at) =>
      needAuth(async () => {
        await sql`update sessions set expires_at = ${new Date(expiresAt).toISOString()}::timestamptz,
                    touched_at = ${new Date(at).toISOString()}::timestamptz
                  where token_hash = ${tokenHash}`
      }),

    deleteSession: (tokenHash) =>
      needAuth(async () => {
        await sql`delete from sessions where token_hash = ${tokenHash}`
      }),

    deleteOtherSessions: (userId, keepHash) =>
      needAuth(async () => {
        await sql`delete from sessions where user_id = ${userId} and token_hash <> ${keepHash}`
      }),

    saveChallenge: (c) =>
      needAuth(async () => {
        await sql.transaction([
          // 期限の切れた challenge は、ついでに掃除する
          sql`delete from auth_challenges where expires_at < now()`,
          sql`insert into auth_challenges (id, challenge, kind, user_id, expires_at)
              values (${c.id}, ${c.challenge}, ${c.kind}, ${c.userId}, ${new Date(c.expiresAt).toISOString()}::timestamptz)`,
        ])
      }),

    takeChallenge: (id) =>
      needAuth(async () => {
        const rows = await sql`
          delete from auth_challenges where id = ${id}
          returning id, challenge, kind, user_id, expires_at`
        const r = rows[0]
        return r
          ? {
              id: r.id,
              challenge: r.challenge,
              kind: r.kind,
              userId: r.user_id ?? null,
              expiresAt: new Date(r.expires_at).getTime(),
            }
          : null
      }),

    setRecoveryCode: (userId, codeHash) =>
      needAuth(async () => {
        await sql`
          insert into recovery_codes (user_id, code_hash) values (${userId}, ${codeHash})
          on conflict (user_id) do update set code_hash = excluded.code_hash, created_at = now()`
      }),

    takeRecoveryCode: (codeHash) =>
      needAuth(async () => {
        const rows =
          await sql`delete from recovery_codes where code_hash = ${codeHash} returning user_id`
        return (rows[0]?.user_id as string | undefined) ?? null
      }),

    deleteUserData: (userId) =>
      run(async (s) => {
        // profiles を消すと、フレンド・申請・応援・進み具合・ブロックも on delete cascade で消える
        await sql.transaction([
          sql`delete from profiles where user_id = ${userId}`,
          ...(s.userData ? [sql`delete from user_data where user_id = ${userId}`] : []),
          // パスキー・セッション・復元コードも on delete cascade で消える
          ...(s.auth ? [sql`delete from users where id = ${userId}`] : []),
          ...(s.deviceUser
            ? [sql`update devices set user_id = null where user_id = ${userId}`]
            : []),
        ])
      }),
  }
}

function toProfile(row: Record<string, unknown>): Profile {
  return {
    nickname: row.nickname as string,
    icon: row.icon as ProfileIcon,
    grade: row.grade === null ? null : Number(row.grade),
    bio: row.bio as string,
    photo: (row.photo as string | null) ?? null,
    friendCode: row.friend_code as string,
    shareProgress: row.share_progress !== false,
  }
}

function toPerson(row: Record<string, unknown>): Person {
  return {
    userId: row.user_id as string,
    nickname: row.nickname as string,
    icon: row.icon as ProfileIcon,
    grade: row.grade === null ? null : Number(row.grade),
    bio: row.bio as string,
    photo: (row.photo as string | null) ?? null,
  }
}

function toProgress(row: Record<string, unknown>): Progress | null {
  if (row.day === null || row.day === undefined) return null
  return {
    day: String(row.day),
    doneCount: Number(row.done_count),
    redCount: Number(row.red_count),
    updatedAt: new Date(row.updated_at as string | Date).getTime(),
  }
}
