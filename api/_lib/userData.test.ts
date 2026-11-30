import { describe, expect, it } from 'vitest'
import { deleteAccount } from './account.js'
import { memoryRateLimiter } from './rateLimit.js'
import { fakeSocial } from './socialFake.js'
import { getData, putData } from './userData.js'

const data = { tasks: [{ id: 't1', title: '関連図' }], done: [] }

describe('課題・予定・せっていの保存', () => {
  it('ログインしていなければ読めない・置けない。形がちがえば 400', async () => {
    const { deps } = fakeSocial({ good: 'user_1' })
    expect((await getData(null, deps)).status).toBe(401)
    expect((await getData('bad', deps)).status).toBe(401)
    expect((await putData(null, { data, baseRev: 0 }, deps)).status).toBe(401)
    expect((await putData('good', { data: [], baseRev: 0 }, deps)).status).toBe(400)
    expect((await putData('good', { data, baseRev: -1 }, deps)).status).toBe(400)
    expect((await putData('good', { data, baseRev: 0, extra: 1 }, deps)).status).toBe(400)
  })

  it('まだなければ空。置くたびに rev が増え、読むと最後に置いたもの', async () => {
    const { deps } = fakeSocial({ good: 'user_1' })
    expect((await getData('good', deps)).body).toEqual({ data: null, rev: 0, updatedAt: null })
    expect((await putData('good', { data, baseRev: 0 }, deps)).body).toEqual({ rev: 1 })
    const next = { ...data, done: [{ id: 't0' }] }
    expect((await putData('good', { data: next, baseRev: 1 }, deps)).body).toEqual({ rev: 2 })
    expect((await getData('good', deps)).body).toMatchObject({ data: next, rev: 2 })
  })

  it('別の端末が先に置いていたら 409 で、上書きしない', async () => {
    const { deps } = fakeSocial({ good: 'user_1' })
    await putData('good', { data, baseRev: 0 }, deps)
    await putData('good', { data: { tasks: [] }, baseRev: 1 }, deps) // 別の端末
    expect((await putData('good', { data, baseRev: 1 }, deps)).status).toBe(409)
    expect((await putData('good', { data, baseRev: 0 }, deps)).status).toBe(409)
    expect((await getData('good', deps)).body).toMatchObject({ data: { tasks: [] }, rev: 2 })
  })

  it('人ごとに分かれている。退会すると消える', async () => {
    const { deps } = fakeSocial({ a: 'user_a', b: 'user_b' })
    await putData('a', { data, baseRev: 0 }, deps)
    expect((await getData('b', deps)).body).toMatchObject({ data: null })
    await deleteAccount('a', deps)
    expect((await getData('a', deps)).body).toMatchObject({ data: null, rev: 0 })
  })

  it('回数を超えたら 429', async () => {
    const { deps } = fakeSocial({ good: 'user_1' })
    const limiter = memoryRateLimiter()
    limiter.counts.set('data:user_1', 600)
    expect((await getData('good', { ...deps, limiter })).status).toBe(429)
  })
})
