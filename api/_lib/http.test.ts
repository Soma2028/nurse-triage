import { describe, expect, it, vi } from 'vitest'
import {
  allowedOrigin,
  handle,
  handleAuth,
  handleAuthed,
  readCookie,
  SESSION_COOKIE,
  sessionCookie,
} from './http.js'

const post = (body: string) =>
  new Request('https://example.test/api/sync', { method: 'POST', body })

describe('handle', () => {
  it('JSON でなければ 400', async () => {
    const run = vi.fn()
    const res = await handle(post('{oops'), run)
    expect(res.status).toBe(400)
    expect(run).not.toHaveBeenCalled()
  })

  it('大きすぎる本文は 413', async () => {
    const res = await handle(post(JSON.stringify({ x: 'a'.repeat(200_001) })), vi.fn())
    expect(res.status).toBe(413)
  })

  it('環境変数がなければ 500「server not configured」（中身は漏らさない）', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await handle(post('{}'), vi.fn())
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'server not configured' })
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})

describe('ログインの Cookie と Origin', () => {
  const req = (method: string, headers: Record<string, string> = {}) =>
    new Request('https://nurse-triage-amber.vercel.app/api/data', { method, headers })

  it('Cookie の値を読む（ほかの Cookie と並んでいても）', () => {
    const r = req('GET', { cookie: 'a=1; __Host-nts=nts_abc; b=2' })
    expect(readCookie(r, SESSION_COOKIE)).toBe('nts_abc')
    expect(readCookie(req('GET'), SESSION_COOKIE)).toBeNull()
  })

  it('セッションの Cookie は HttpOnly・Secure・SameSite=Strict・Path=/。消すときは Max-Age=0', () => {
    const set = sessionCookie('nts_abc')
    expect(set).toMatch(/^__Host-nts=nts_abc; /)
    for (const a of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) expect(set).toContain(a)
    expect(set).toMatch(/Max-Age=31536000/)
    expect(sessionCookie(null)).toMatch(/^__Host-nts=; .*Max-Age=0$/)
  })

  it('このアプリの Origin だけを通す（開発用の localhost は本番では通さない）', () => {
    const prod = { VERCEL_ENV: 'production' }
    expect(
      allowedOrigin(req('POST', { origin: 'https://nurse-triage-amber.vercel.app' }), prod),
    ).toBe('https://nurse-triage-amber.vercel.app')
    expect(allowedOrigin(req('POST', { origin: 'https://evil.example' }), prod)).toBeNull()
    expect(allowedOrigin(req('POST', { origin: 'http://localhost:5173' }), prod)).toBeNull()
    expect(allowedOrigin(req('POST'), prod)).toBeNull()
    expect(allowedOrigin(req('POST', { origin: 'http://localhost:5173' }), {})).toBe(
      'http://localhost:5173',
    )
  })

  it('書き込みは、Origin がなければ・ちがえば 403（読み込み・処理の前に断る）', async () => {
    const run = vi.fn()
    expect((await handleAuthed(req('PUT', { origin: 'https://evil.example' }), run)).status).toBe(
      403,
    )
    expect((await handleAuthed(req('DELETE'), run)).status).toBe(403)
    expect(
      (await handleAuth(new Request('https://x/api/auth?action=logout', { method: 'POST' })))
        .status,
    ).toBe(403)
    expect(run).not.toHaveBeenCalled()
  })

  it('/api/auth：読み込みの操作は GET、書き込みの操作は POST だけ', async () => {
    expect((await handleAuth(new Request('https://x/api/auth?action=logout'))).status).toBe(405)
    expect(
      (await handleAuth(new Request('https://x/api/auth?action=me', { method: 'POST' }))).status,
    ).toBe(405)
  })
})
