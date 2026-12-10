import { describe, expect, it, vi } from 'vitest'
import { deleteAccount } from './account.js'
import { authorizedParties } from './identity.js'
import { fakeSocial } from './socialFake.js'

describe('deleteAccount', () => {
  it('トークンがない・合わなければ 401 で、何も消さない', async () => {
    const { deps, calls } = fakeSocial()
    expect((await deleteAccount(null, deps)).status).toBe(401)
    expect((await deleteAccount('bad', deps)).status).toBe(401)
    expect(calls).toEqual([])
  })

  it('その人のデータを消す', async () => {
    const { deps, calls } = fakeSocial()
    expect(await deleteAccount('good', deps)).toEqual({ status: 200, body: { ok: true } })
    expect(calls).toEqual(['db:user_1'])
  })

  it('DB で失敗したら、エラーにする（もう一度押せば続きから消える）', async () => {
    const { deps } = fakeSocial()
    deps.db.deleteUserData = vi.fn(async () => {
      throw new Error('db down')
    })
    await expect(deleteAccount('good', deps)).rejects.toThrow('db down')
  })
})

describe('authorizedParties', () => {
  it('本番は公開版のアドレスだけ（localhost・プレビューは受け付けない）', () => {
    expect(
      authorizedParties({ VERCEL_ENV: 'production', VERCEL_URL: 'nurse-triage-abc.vercel.app' }),
    ).toEqual(['https://nurse-triage-amber.vercel.app'])
  })

  it('プレビュー・手元では、その版のアドレスと localhost も受け付ける', () => {
    const p = authorizedParties({
      VERCEL_ENV: 'preview',
      VERCEL_URL: 'nurse-triage-abc.vercel.app',
    })
    expect(p).toContain('https://nurse-triage-abc.vercel.app')
    expect(p).toContain('http://localhost:5173')
  })
})
