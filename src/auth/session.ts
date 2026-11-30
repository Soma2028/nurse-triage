/**
 * パスキーでのログインの状態（SPEC-social.md の 10）。
 * ログインの証は HttpOnly の Cookie なので、プログラムからは読めない。ログイン中かと自分の ID は /api/auth の me で聞く。
 * 次の起動ですぐ出せるよう、ID だけを localStorage に覚えておく（証ではないので、盗まれても入れない）
 */
import { useEffect, useSyncExternalStore } from 'react'

const CACHE_KEY = 'nurse-triage-auth'

export interface AuthState {
  /** 一度でも状態がわかった（覚えていた ID か、me の答え） */
  isLoaded: boolean
  userId: string | null
}

function readCache(): AuthState {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw === null) return { isLoaded: false, userId: null }
    const v = JSON.parse(raw) as { userId?: unknown }
    return { isLoaded: true, userId: typeof v.userId === 'string' ? v.userId : null }
  } catch {
    return { isLoaded: false, userId: null }
  }
}

let state: AuthState = readCache()
const listeners = new Set<() => void>()

function setState(next: AuthState) {
  state = next
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ userId: next.userId }))
  } catch {
    // 覚えられなくても、次の起動で me を聞くだけ
  }
  listeners.forEach((l) => l())
}

/** ログインした（パスキーを作った・ログインした・復元コードで入った） */
export function setSignedIn(userId: string) {
  setState({ isLoaded: true, userId })
}

let refreshing: Promise<void> | null = null

/** サーバーにログイン中か聞き直す。つながらないときは、覚えていた状態のまま */
export function refreshAuth(): Promise<void> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch('/api/auth?action=me', { credentials: 'same-origin' })
        if (res.ok) {
          const data = (await res.json()) as { userId?: unknown }
          setState({ isLoaded: true, userId: typeof data.userId === 'string' ? data.userId : null })
        } else if (!state.isLoaded) {
          // サーバーの準備ができていない（503）などのときは、ログインしていないものとして始める
          setState({ isLoaded: true, userId: null })
        }
      } catch {
        if (!state.isLoaded) setState({ isLoaded: true, userId: null })
      } finally {
        refreshing = null
      }
    })()
  }
  return refreshing
}

/** ログアウト：サーバーのセッションと Cookie を消してから、端末の状態も消す */
export async function signOut(): Promise<void> {
  try {
    await fetch('/api/auth?action=logout', { method: 'POST', credentials: 'same-origin' })
  } catch {
    // つながらなくても、この端末ではログアウトしたことにする（Cookie は次に入ったときに置きかわる）
  }
  setState({ isLoaded: true, userId: null })
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

let checked = false

/**
 * いまのログインの状態。Clerk の useAuth と同じ形（isLoaded・isSignedIn・userId・getToken）。
 * Cookie は自動で送られるので、getToken は null を返す（authedCall はトークンなしで送る）
 */
export function useAuth() {
  const s = useSyncExternalStore(subscribe, () => state)
  useEffect(() => {
    // 起動して最初に使われたときに一度だけ、サーバーに聞き直す
    if (!checked) {
      checked = true
      void refreshAuth()
    }
  }, [])
  return {
    isLoaded: s.isLoaded,
    isSignedIn: s.userId !== null,
    userId: s.userId,
    getToken: getNoToken,
  }
}

const getNoToken = async (): Promise<string | null> => null
