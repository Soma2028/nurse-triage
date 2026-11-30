/**
 * 課題・予定・せっていの保存（SPEC-social.md の 9）：/api/data の中身。
 * ログインした人のデータを丸ごと1つ置く。中身の形は端末（toPersisted）で確かめる。
 * rev で、別の端末が先に置いたものを古いもので上書きしないようにする。
 */
import { z } from 'zod'
import { UNAUTHORIZED, type SocialDeps } from './account.js'
import type { Result } from './handlers.js'
import { RATE_LIMITED, allowed } from './rateLimit.js'

/** 置けるデータの大きさ（課題が数千件でも収まる） */
export const MAX_DATA_BYTES = 1_000_000

export const putDataSchema = z.strictObject({
  data: z.record(z.string(), z.unknown()),
  baseRev: z.number().int().min(0),
})

const fail = (status: number, error: string): Result => ({ status, body: { error } })

/** GET /api/data：保存してあるデータ。まだなければ data は null・rev は 0 */
export async function getData(
  token: string | null,
  { db, identity, limiter }: SocialDeps,
): Promise<Result> {
  const me = token ? await identity.verify(token) : null
  if (!me) return UNAUTHORIZED
  if (!(await allowed(limiter, 'data', me))) return RATE_LIMITED
  const saved = await db.getUserData(me)
  return {
    status: 200,
    body: saved
      ? { data: saved.data, rev: saved.rev, updatedAt: saved.updatedAt }
      : { data: null, rev: 0, updatedAt: null },
  }
}

/** PUT /api/data：データを置く。別の端末が先に置いていたら 409（端末が読み直す） */
export async function putData(
  token: string | null,
  input: unknown,
  { db, identity, limiter }: SocialDeps,
): Promise<Result> {
  const me = token ? await identity.verify(token) : null
  if (!me) return UNAUTHORIZED
  if (!(await allowed(limiter, 'data', me))) return RATE_LIMITED
  const parsed = putDataSchema.safeParse(input)
  if (!parsed.success) return fail(400, 'invalid input')
  const rev = await db.saveUserData(me, parsed.data.data, parsed.data.baseRev)
  if (rev === null) return fail(409, 'conflict')
  return { status: 200, body: { rev } }
}
