/**
 * ログインした人の課題・予定・せっていの保存（/api/data）で、端末が覚えておくことと、
 * 読んだサーバーの分とこの端末の分のどちらを使うかの決め方。
 */
import type { AuthedResult } from '../social/api'
import type { State } from '../store/reducer'
import { toPersisted, type Persisted } from '../store/storage'
import { mergeData } from './merge'

/** 最後にサーバーとそろえたときの、だれの・どの rev か・この端末のデータの指紋 */
export interface CloudMeta {
  userId: string
  rev: number
  hash: string
}

const META_KEY = 'nurse-triage-cloud'
/** サーバーに置ける大きさ（api/_lib/userData.ts の MAX_DATA_BYTES と同じ。送る本文全体で数える） */
export const MAX_DATA_BYTES = 1_000_000
/** 最後にそろえたときのデータ（2台の両方で変えたとき、見くらべて合わせるため） */
const BASE_KEY = 'nurse-triage-cloud-base'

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

/** そろえた：だれの・どの rev か・そのときのデータを覚える */
export function saveSynced(userId: string, rev: number, data: Persisted): void {
  const hash = hashData(data)
  try {
    localStorage.setItem(BASE_KEY, JSON.stringify({ hash, data }))
  } catch {
    // 覚えられなければ、両方で変えたときに合わせずにたずねるだけ
    try {
      localStorage.removeItem(BASE_KEY)
    } catch {
      // 何もできない
    }
  }
  saveMeta({ userId, rev, hash })
}

/** 最後にそろえたときのデータ（覚えた指紋と合うときだけ） */
export function readBase(hash: string): Persisted | null {
  try {
    const b = JSON.parse(localStorage.getItem(BASE_KEY) ?? 'null') as {
      hash?: unknown
      data?: unknown
    } | null
    if (!b || b.hash !== hash) return null
    return toPersisted(b.data)
  } catch {
    return null
  }
}

/** 退会したとき：次にログインした人とは、そろえ直す */
export function forgetMeta(): void {
  try {
    localStorage.removeItem(META_KEY)
    localStorage.removeItem(BASE_KEY)
  } catch {
    // 消せなくても、ほかの人がログインすれば userId がちがうので、そろえ直す
  }
}

/** 保存する分だけを取り出す（localStorage の nurse-triage-v1 と同じ形） */
export function dataOf(state: State): Persisted {
  const { tasks, done, settings, schedule, today, timetable, decks } = state
  return { tasks, done, settings, schedule, today, timetable, decks }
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

/** この端末に、まだ課題を何も入れていないか（初めて開いた・入れ直した） */
export function isUntouched(data: Persisted): boolean {
  return data.tasks.length === 0 && data.done.length === 0
}

export type Step =
  | { kind: 'none' } // そろっている
  | { kind: 'push'; baseRev: number } // この端末の分を置く
  | { kind: 'adopt' } // サーバーの分を使う
  | { kind: 'merge' } // どちらも変わっている：前にそろえた分と見くらべて合わせる
  | { kind: 'ask' } // どちらも変わっていて、合わせられない：どっちを使うか、たずねる

/**
 * サーバーを読んだあと、どうするか。
 * - サーバーにまだなければ、この端末の分を置く
 * - この人とそろえたことがない端末（初めてログインした・別の人だった）：
 *   この端末にまだ課題がなければサーバーの分を使い、入れていればたずねる
 * - そろえたことがある端末：変わったほうを使う。どちらも変わっていれば、前にそろえた分（base）が
 *   あれば合わせ、なければたずねる
 */
export function decide(input: {
  meta: CloudMeta | null
  userId: string
  localHash: string
  localUntouched: boolean
  serverRev: number
  serverHasData: boolean
  /** 前にそろえたときのデータを覚えているか */
  hasBase?: boolean
}): Step {
  const { meta, userId, localHash, localUntouched, serverRev, serverHasData, hasBase } = input
  if (!serverHasData) return { kind: 'push', baseRev: 0 }
  const linked = meta !== null && meta.userId === userId
  const localChanged = linked ? localHash !== meta.hash : !localUntouched
  const serverChanged = linked ? serverRev !== meta.rev : true
  if (!serverChanged) return localChanged ? { kind: 'push', baseRev: serverRev } : { kind: 'none' }
  if (!localChanged) return { kind: 'adopt' }
  return linked && hasBase ? { kind: 'merge' } : { kind: 'ask' }
}

/** 読む・置くのに使うもの（DataSync が store から作る。テストでは差し替える） */
export interface SyncIO {
  userId: string
  call: (method: 'GET' | 'PUT', body?: unknown) => Promise<AuthedResult>
  /** いまのこの端末のデータと指紋 */
  local: () => { data: Persisted; hash: string }
  /** サーバーの分を使う（置き換えて、指紋を覚える） */
  adopt: (server: Persisted, rev: number) => void
  /** どっちを使うか、たずねる */
  ask: (server: Persisted, rev: number) => void
  /** 大きすぎて置けなかった（この端末には残っている） */
  tooLarge?: () => void
  /** 合わせた分をこの端末に入れる（入れたあとのデータを返す。古い印を消すので、渡したものと同じとは限らない） */
  apply: (data: Persisted) => Persisted
}

/**
 * この端末の分を置く。置けたら true、別の端末が先に置いていたら false、
 * つながらない・大きすぎて置けなければ null（大きすぎたら io.tooLarge で知らせる）
 */
export async function pushLocal(
  io: SyncIO,
  baseRev: number,
  data: Persisted = io.local().data,
): Promise<boolean | null> {
  const body = { data, baseRev }
  if (new TextEncoder().encode(JSON.stringify(body)).length > MAX_DATA_BYTES) {
    io.tooLarge?.()
    return null
  }
  const r = await io.call('PUT', body)
  if (r.status === 413) {
    io.tooLarge?.()
    return null
  }
  if (r.ok && typeof r.data?.rev === 'number') {
    saveSynced(io.userId, r.data.rev, data)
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
    const meta = readMeta()
    const base = meta && meta.userId === io.userId ? readBase(meta.hash) : null
    const step = decide({
      meta,
      hasBase: base !== null,
      userId: io.userId,
      localHash: hash,
      localUntouched: isUntouched(data),
      serverRev: rev,
      serverHasData: server !== null,
    })
    if (step.kind === 'none') return
    if (step.kind === 'adopt' && server) return io.adopt(server, rev)
    if (step.kind === 'ask' && server) return io.ask(server, rev)
    if (step.kind === 'merge' && server && base) {
      const merged = io.apply(mergeData(base, data, server))
      if ((await pushLocal(io, rev, merged)) !== false) return
      continue
    }
    if (step.kind === 'push' && (await pushLocal(io, step.baseRev)) !== false) return
  }
}
