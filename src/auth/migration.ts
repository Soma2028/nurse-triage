/**
 * Clerk（メールの6桁コード）からパスキーへの引き継ぎ（SPEC-social.md の 10）。
 * この端末で前に Clerk のアカウント（ID が user_…）を使っていたかを、覚えている ID から調べる。
 * 引き継ぎ終わったら印を付け、もう聞かない
 */
const DONE_KEY = 'nurse-triage-migrated'

/** この端末で覚えている、前のアカウントの ID（プロフィール・保存・フレンド・通知の端末） */
const ID_KEYS = ['nurse-triage-profile', 'nurse-triage-cloud', 'nurse-triage-friends']

function storedIds(): string[] {
  const ids: string[] = []
  try {
    for (const key of ID_KEYS) {
      const v = JSON.parse(localStorage.getItem(key) ?? 'null') as { userId?: unknown } | null
      if (v && typeof v.userId === 'string') ids.push(v.userId)
    }
    // 通知の端末に付けた人は「ID:端末」の形
    const link = localStorage.getItem('nurse-triage-device-link')
    if (link) ids.push(link.split(':')[0])
  } catch {
    // 読めなければ、引き継ぎは聞かない
  }
  return ids
}

/** 前の Clerk のアカウントの ID（なければ null） */
export function clerkUserOnDevice(): string | null {
  return storedIds().find((id) => id.startsWith('user_')) ?? null
}

export function migrationDone(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === '1'
  } catch {
    return true
  }
}

export function markMigrated(): void {
  try {
    localStorage.setItem(DONE_KEY, '1')
  } catch {
    // 覚えられなければ、次に開いたときにまた聞く（パスキーでログインしていれば聞かない）
  }
}

/** 引き継ぎを案内するか：前に Clerk のアカウントを使っていて、まだパスキーでログインしていない */
export function needsMigration(signedInWithPasskey: boolean): boolean {
  return !signedInWithPasskey && !migrationDone() && clerkUserOnDevice() !== null
}
