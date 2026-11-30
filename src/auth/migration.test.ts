import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clerkUserOnDevice, markMigrated, needsMigration } from './migration'

describe('Clerk からの引き継ぎを案内するか', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('前の Clerk のアカウント（user_…）を覚えていて、パスキーでログインしていなければ案内する', () => {
    store.set('nurse-triage-profile', JSON.stringify({ userId: 'user_abc', profile: null }))
    expect(clerkUserOnDevice()).toBe('user_abc')
    expect(needsMigration(false)).toBe(true)
    // パスキーでログインしていれば聞かない
    expect(needsMigration(true)).toBe(false)
  })

  it('保存・通知の端末に覚えている ID でも見つける', () => {
    store.set('nurse-triage-cloud', JSON.stringify({ userId: 'user_x', rev: 1, hash: 'h' }))
    expect(clerkUserOnDevice()).toBe('user_x')
    store.clear()
    store.set('nurse-triage-device-link', 'user_y:device-1')
    expect(clerkUserOnDevice()).toBe('user_y')
  })

  it('パスキーで作った人（u_…）・何もない端末・引き継ぎ終わった端末には聞かない', () => {
    expect(needsMigration(false)).toBe(false)
    store.set('nurse-triage-profile', JSON.stringify({ userId: 'u_new', profile: null }))
    expect(needsMigration(false)).toBe(false)
    store.set('nurse-triage-cloud', JSON.stringify({ userId: 'user_abc', rev: 1, hash: 'h' }))
    expect(needsMigration(false)).toBe(true)
    markMigrated()
    expect(needsMigration(false)).toBe(false)
  })
})
