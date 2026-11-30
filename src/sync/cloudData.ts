/**
 * ログインした人の課題・予定・せっていの保存（/api/data）で、端末が覚えておくことと、
 * 読んだサーバーの分とこの端末の分のどちらを使うかの決め方。
 */
import type { AuthedResult } from '../social/api'
import type { State } from '../store/reducer'
import { toPersisted, type Persisted } from '../store/storage'

/** 最後にサーバーとそろえたときの、だれの・どの rev か・この端末のデータの指紋 */
export interface CloudMeta {
  userId: string
  rev: number
  hash: string
}

const META_KEY = 'nurse-triage-cloud'
/** 初めて開いてサンプルの課題で始めたときの指紋（まだ何も変えていないかを見るため） */
const PRISTINE_KEY = 'nurse-triage-pristine'

export function readMeta(): CloudMeta | null {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? 'null') as Partial<CloudMeta> | null
    if (!m || typeof m.userId !== 'string' || typeof m.rev !== 'number') return null
    if (typeof m.hash !== 'string') return null
    return { userId: m.userId, rev: m.rev, hash: m.hash }
  } catch {
    return null
  }
}

export function saveMeta(meta: CloudMeta): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta))
  } catch {
    // 覚えられなくても、次に開いたときにまたそろえるだけ
  }
}

/** 退会したとき：次にログインした人とは、そろえ直す */
export function forgetMeta(): void {
  try {
    localStorage.removeItem(META_KEY)
  } catch {
    // 消せなくても、ほかの人がログインすれば userId がちがうので、そろえ直す
  }
}

export function markPristine(hash: string): void {
  try {
    localStorage.setItem(PRISTINE_KEY, hash)
  } catch {
    // 覚えられなければ、ログインしたときに「どっちを使う？」とたずねるだけ
  }
}

function pristineHash(): string | null {
  try {
    return localStorage.getItem(PRISTINE_KEY)
  } catch {
    return null
  }
}

/** 保存する分だけを取り出す（localStorage の nurse-triage-v1 と同じ形） */
export function dataOf(state: State): Persisted {
  const { tasks, done, settings, schedule, today, timetable } = state
  return { tasks, done, settings, schedule, today, timetable }
}

/** データの指紋（変わったかどうかを見るだけ。cyrb53） */
export function hashData(data: Persisted): string {
  const text = JSON.stringify(data)
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** この端末のデータが、まだ何も入れていない（サンプルのまま・空）か */
export function isUntouched(data: Persisted, hash: string, pristine = pristineHash()): boolean {
  return hash === pristine || (data.tasks.length === 0 && data.done.length === 0)
}

export type Step =
  | { kind: 'none' } // そろっている
  | { kind: 'push'; baseRev: number } // この端末の分を置く
  | { kind: 'adopt' } // サーバーの分を使う
  | { kind: 'ask' } // どちらも変わっている：どっちを使うか、たずねる

/**
 * サーバーを読んだあと、どうするか。
 * - サーバーにまだなければ、この端末の分を置く
 * - この人とそろえたことがない端末（初めてログインした・別の人だった）：
 *   この端末がまだ何も入れていなければサーバーの分を使い、入れていればたずねる
 * - そろえたことがある端末：変わったほうを使う。どちらも変わっていればたずねる
 */
export function decide(input: {
  meta: CloudMeta | null
  userId: string
  localHash: string
  localUntouched: boolean
  serverRev: number
  serverHasData: boolean
}): Step {
  const { meta, userId, localHash, localUntouched, serverRev, serverHasData } = input
  if (!serverHasData) return { kind: 'push', baseRev: 0 }
  const linked = meta !== null && meta.userId === userId
  const localChanged = linked ? localHash !== meta.hash : !localUntouched
  const serverChanged = linked ? serverRev !== meta.rev : true
  if (!serverChanged) return localChanged ? { kind: 'push', baseRev: serverRev } : { kind: 'none' }
  return localChanged ? { kind: 'ask' } : { kind: 'adopt' }
}

/** 読む・置くのに使うもの（DataSync が Clerk のトークンと store から作る。テストでは差し替える） */
export interface SyncIO {
  userId: string
  call: (method: 'GET' | 'PUT', body?: unknown) => Promise<AuthedResult>
  /** いまのこの端末のデータと指紋 */
  local: () => { data: Persisted; hash: string }
  /** サーバーの分を使う（置き換えて、指紋を覚える） */
  adopt: (server: Persisted, rev: number) => void
  /** どっちを使うか、たずねる */
  ask: (server: Persisted, rev: number) => void
}

/** この端末の分を置く。置けたら true、別の端末が先に置いていたら false、つながらなければ null */
export async function pushLocal(io: SyncIO, baseRev: number): Promise<boolean | null> {
  const { data } = io.local()
  const r = await io.call('PUT', { data, baseRev })
  if (r.ok && typeof r.data?.rev === 'number') {
    saveMeta({ userId: io.userId, rev: r.data.rev, hash: hashData(data) })
    return true
  }
  return r.status === 409 ? false : null
}

/**
 * サーバーを読んで、そろえる。置こうとして別の端末が先に置いていたら、読み直してもう一度決める。
 * つながらなければ何もしない（次に変えたときか、アプリに戻ってきたときにまた）
 */
export async function syncOnce(io: SyncIO): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const r = await io.call('GET')
    if (!r.ok || !r.data) return
    const rev = typeof r.data.rev === 'number' ? r.data.rev : 0
    const server = r.data.data ? toPersisted(r.data.data) : null
    const { data, hash } = io.local()
    const step = decide({
      meta: readMeta(),
      userId: io.userId,
      localHash: hash,
      localUntouched: isUntouched(data, hash),
      serverRev: rev,
      serverHasData: server !== null,
    })
    if (step.kind === 'none') return
    if (step.kind === 'adopt' && server) return io.adopt(server, rev)
    if (step.kind === 'ask' && server) return io.ask(server, rev)
    if (step.kind === 'push' && (await pushLocal(io, step.baseRev)) !== false) return
  }
}
