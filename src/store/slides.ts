/**
 * スライドの保存（端末の IndexedDB だけ。画像は大きいので localStorage・サーバーには置かない）。
 * sets：束の情報（名前・ページの大きさ・帯）、images：ページごとの JPEG（キーはページの id）。
 * 画像は Blob ではなく ArrayBuffer で置く（WebKit のプライベートブラウズなどでは Blob を置けないため）
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { SlideSet } from '../types'

const DB_NAME = 'nurse-triage-slides'
const SETS = 'sets'
const IMAGES = 'images'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(SETS)) db.createObjectStore(SETS, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => {
        dbPromise = null
        reject(req.error)
      }
    })
  }
  return dbPromise
}

/** 1つのトランザクションで読み書きし、終わったら（書き込みも済んだら）値を返す */
async function run<T>(
  stores: string[],
  mode: IDBTransactionMode,
  f: (tx: IDBTransaction) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode)
    const req = f(tx)
    tx.oncomplete = () => resolve(req ? req.result : undefined)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

// ---- 束の一覧（画面に出すために、メモリにも持つ） ----

let sets: SlideSet[] | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

async function loadSets() {
  const all =
    (await run<SlideSet[]>([SETS], 'readonly', (tx) => tx.objectStore(SETS).getAll())) ?? []
  sets = all.sort((a, b) => b.createdAt - a.createdAt)
  notify()
}

function subscribeSets(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** 読み込んだ束の一覧（新しい順）。読み込み中は null */
export function useSlideSets(): SlideSet[] | null {
  const value = useSyncExternalStore(subscribeSets, () => sets)
  useEffect(() => {
    if (sets === null)
      void loadSets().catch(() => {
        sets = []
        notify()
      })
  }, [])
  return value
}

/** 束を新しく置く（画像と一緒に）。端末の保存を消されにくくするよう頼む */
export async function addSet(set: SlideSet, images: Map<string, Blob>): Promise<void> {
  // 先に読んでおく（トランザクションの中で待つと、トランザクションが閉じてしまう）
  const stored = await Promise.all(
    [...images].map(
      async ([id, blob]) => [id, { type: blob.type, data: await blob.arrayBuffer() }] as const,
    ),
  )
  await run([SETS, IMAGES], 'readwrite', (tx) => {
    for (const [id, image] of stored) tx.objectStore(IMAGES).put(image, id)
    tx.objectStore(SETS).put(set)
  })
  void requestPersist()
  await loadSets()
}

/** 束の情報（名前・帯）を置き直す */
export async function saveSet(set: SlideSet): Promise<void> {
  // 画面にはすぐ出し、保存はあとで
  sets = (sets ?? []).map((s) => (s.id === set.id ? set : s))
  notify()
  await run([SETS], 'readwrite', (tx) => {
    tx.objectStore(SETS).put(set)
  })
}

/** 束を消す（ページの画像も） */
export async function removeSet(set: SlideSet): Promise<void> {
  await run([SETS, IMAGES], 'readwrite', (tx) => {
    for (const p of set.pages) tx.objectStore(IMAGES).delete(p.id)
    tx.objectStore(SETS).delete(set.id)
  })
  await loadSets()
}

/** ページの画像 */
export async function getImage(pageId: string): Promise<Blob | undefined> {
  const image = await run<StoredImage>([IMAGES], 'readonly', (tx) =>
    tx.objectStore(IMAGES).get(pageId),
  )
  return image ? new Blob([image.data], { type: image.type }) : undefined
}

/** IndexedDB に置く画像の形 */
interface StoredImage {
  type: string
  data: ArrayBuffer
}

/** ページの画像を <img> に出す URL（使い終わったら消す） */
export function useImageUrl(pageId: string | undefined): string | null {
  // 毎回ちがう関数を渡すと、React が登録し直して URL を作り直してしまうので、ページごとに1つにする
  const subscribe = useCallback(
    (l: () => void) => {
      if (!pageId) return () => {}
      const entry = acquire(pageId, l)
      return () => release(pageId, entry, l)
    },
    [pageId],
  )
  return useSyncExternalStore(subscribe, () => (pageId ? (urls.get(pageId)?.url ?? null) : null))
}

// ページの画像の URL を、使っている部品の数だけ持つ（同じページを一覧とビューアで使っても1つ）
const urls = new Map<string, { url: string | null; users: Set<() => void> }>()

function acquire(pageId: string, listener: () => void) {
  let entry = urls.get(pageId)
  if (!entry) {
    const created = { url: null as string | null, users: new Set<() => void>() }
    entry = created
    urls.set(pageId, created)
    void getImage(pageId).then((blob) => {
      if (!blob || urls.get(pageId) !== created) return
      created.url = URL.createObjectURL(blob)
      created.users.forEach((l) => l())
    })
  }
  entry.users.add(listener)
  return entry
}

function release(
  pageId: string,
  entry: { url: string | null; users: Set<() => void> },
  l: () => void,
) {
  entry.users.delete(l)
  if (entry.users.size > 0) return
  if (entry.url) URL.revokeObjectURL(entry.url)
  urls.delete(pageId)
}

/** 端末の保存を、ほかのデータを消すときに消されにくくする（iPhone ではホーム画面のアプリなら通りやすい） */
export async function requestPersist(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
