import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../constants'
import type { Persisted } from '../store/storage'
import {
  decide,
  hashData,
  isUntouched,
  pushLocal,
  readMeta,
  saveSynced,
  syncOnce,
  type SyncIO,
} from './cloudData'

const base = { userId: 'u1', localHash: 'h1', localUntouched: false }
const linked = { userId: 'u1', rev: 3, hash: 'h1' }

describe('サーバーの分と端末の分のどちらを使うか', () => {
  it('サーバーにまだなければ、この端末の分を置く', () => {
    for (const meta of [null, linked]) {
      expect(decide({ ...base, meta, serverRev: 0, serverHasData: false })).toEqual({
        kind: 'push',
        baseRev: 0,
      })
    }
  })

  it('そろえたことがない端末：何も入れていなければサーバーの分、入れていればたずねる', () => {
    const s = { meta: null, serverRev: 5, serverHasData: true }
    expect(decide({ ...base, ...s, localUntouched: true })).toEqual({ kind: 'adopt' })
    expect(decide({ ...base, ...s })).toEqual({ kind: 'ask' })
    // 別の人とそろえた端末も同じ
    const other = { ...linked, userId: 'u2' }
    expect(decide({ ...base, ...s, meta: other, localUntouched: true })).toEqual({
      kind: 'adopt',
    })
  })

  it('そろえたことがある端末：変わったほうを使う。どちらも変わっていればたずねる', () => {
    const s = { meta: linked, serverHasData: true }
    expect(decide({ ...base, ...s, serverRev: 3 })).toEqual({ kind: 'none' })
    expect(decide({ ...base, ...s, serverRev: 3, localHash: 'h2' })).toEqual({
      kind: 'push',
      baseRev: 3,
    })
    expect(decide({ ...base, ...s, serverRev: 4 })).toEqual({ kind: 'adopt' })
    expect(decide({ ...base, ...s, serverRev: 4, localHash: 'h2' })).toEqual({ kind: 'ask' })
    // 前にそろえた分を覚えていれば、合わせる
    expect(decide({ ...base, ...s, serverRev: 4, localHash: 'h2', hasBase: true })).toEqual({
      kind: 'merge',
    })
    // そろえたことがない端末は、覚えていても合わせずにたずねる
    expect(
      decide({ ...base, meta: null, serverHasData: true, serverRev: 4, hasBase: true }),
    ).toEqual({ kind: 'ask' })
  })
})

describe('指紋と「まだ何も入れていない」', () => {
  const data = (n: number): Persisted => ({
    tasks: Array.from({ length: n }, (_, i) => ({
      id: `t${i}`,
      title: '記録',
      type: 'rec',
      due: 1,
      estHours: 1,
      progress: 0,
      importance: 2,
    })),
    done: [],
    settings: { ...DEFAULT_SETTINGS },
    schedule: {},
  })

  it('中身が同じなら同じ指紋、ちがえばちがう指紋', () => {
    expect(hashData(data(2))).toBe(hashData(data(2)))
    expect(hashData(data(2))).not.toBe(hashData(data(3)))
  })

  it('課題も完了した課題もなければ、まだ何も入れていない', () => {
    expect(isUntouched(data(0))).toBe(true)
    expect(isUntouched(data(2))).toBe(false)
    expect(isUntouched({ ...data(0), done: data(1).tasks })).toBe(false)
  })
})

describe('サーバーとそろえる流れ', () => {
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

  const persisted = (titles: string[]): Persisted => ({
    tasks: titles.map((title, i) => ({
      id: `t${i}`,
      title,
      type: 'rec',
      due: 1,
      estHours: 1,
      progress: 0,
      importance: 2,
    })),
    done: [],
    settings: { ...DEFAULT_SETTINGS },
    schedule: {},
  })

  /** メモリのサーバー（rev がちがえば 409）と、端末 */
  function setup(local: Persisted, server: { data: Persisted | null; rev: number }) {
    const device = { data: local }
    const asked: number[] = []
    const calls: string[] = []
    const io: SyncIO = {
      userId: 'u1',
      call: async (method, body) => {
        calls.push(method)
        if (method === 'GET')
          return { ok: true, status: 200, data: { data: server.data, rev: server.rev } }
        const b = body as { data: Persisted; baseRev: number }
        if (b.baseRev !== server.rev) return { ok: false, status: 409, data: null }
        server.data = b.data
        server.rev += 1
        return { ok: true, status: 200, data: { rev: server.rev } }
      },
      local: () => ({ data: device.data, hash: hashData(device.data) }),
      adopt: (s, rev) => {
        device.data = s
        saveSynced('u1', rev, s)
      },
      ask: (_s, rev) => void asked.push(rev),
      apply: (d) => (device.data = d),
    }
    return { io, device, server, asked, calls }
  }

  it('初めてログインして、サーバーが空なら、この端末の分を置く', async () => {
    const t = setup(persisted(['記録']), { data: null, rev: 0 })
    await syncOnce(t.io)
    expect(t.server).toMatchObject({ rev: 1, data: { tasks: [{ title: '記録' }] } })
    expect(readMeta()).toEqual({ userId: 'u1', rev: 1, hash: hashData(t.device.data) })
  })

  it('別の端末で入れ直してログイン（課題なし）：保存してある課題が戻る', async () => {
    const t = setup(persisted([]), { data: persisted(['関連図', '記録']), rev: 7 })
    await syncOnce(t.io)
    expect(t.device.data.tasks.map((x) => x.title)).toEqual(['関連図', '記録'])
    expect(t.calls).toEqual(['GET'])
  })

  it('ゲストで課題を入れてからログインし、サーバーにも課題があれば、たずねる', async () => {
    const t = setup(persisted(['自分で入れた']), { data: persisted(['関連図']), rev: 2 })
    await syncOnce(t.io)
    expect(t.asked).toEqual([2])
    expect(t.server.rev).toBe(2) // まだどちらも上書きしない
    // 「この端末の課題」を選んだ
    expect(await pushLocal(t.io, 2)).toBe(true)
    expect(t.server).toMatchObject({ rev: 3, data: { tasks: [{ title: '自分で入れた' }] } })
  })

  it('そろえたあと、この端末で変えたら置き、別の端末で変えたら読む', async () => {
    const t = setup(persisted(['記録']), { data: null, rev: 0 })
    await syncOnce(t.io)
    t.device.data = persisted(['記録', '看護計画'])
    await syncOnce(t.io)
    expect(t.server.rev).toBe(2)
    // 別の端末が置いた
    t.server.data = persisted(['看護計画'])
    t.server.rev = 3
    await syncOnce(t.io)
    expect(t.device.data.tasks.map((x) => x.title)).toEqual(['看護計画'])
    expect(t.asked).toEqual([])
    // 何も変わっていなければ読むだけ
    t.calls.length = 0
    await syncOnce(t.io)
    expect(t.calls).toEqual(['GET'])
  })

  it('どちらの端末でも変えていたら、前にそろえた分と見くらべて両方の変更を残す', async () => {
    const t = setup(persisted(['記録']), { data: null, rev: 0 })
    await syncOnce(t.io)
    const first = t.device.data.tasks[0]
    // この端末で足した
    t.device.data = {
      ...t.device.data,
      tasks: [first, { ...first, id: 'a', title: 'この端末で足した' }],
    }
    // 別の端末で足した（rev が進む）
    t.server.data = {
      ...t.server.data!,
      tasks: [first, { ...first, id: 'b', title: '別の端末で足した' }],
    }
    t.server.rev = 5
    await syncOnce(t.io)
    expect(t.asked).toEqual([])
    const titles = ['記録', 'この端末で足した', '別の端末で足した']
    expect(t.device.data.tasks.map((x) => x.title)).toEqual(titles)
    expect(t.server).toMatchObject({ rev: 6 })
    expect(t.server.data?.tasks.map((x) => x.title)).toEqual(titles)
    expect(readMeta()).toEqual({ userId: 'u1', rev: 6, hash: hashData(t.device.data) })
  })

  it('前にそろえた分を覚えていなければ、上書きせずにたずねる', async () => {
    const t = setup(persisted(['記録']), { data: null, rev: 0 })
    await syncOnce(t.io)
    store.delete('nurse-triage-cloud-base')
    t.device.data = persisted(['この端末で足した'])
    t.server.data = persisted(['別の端末で足した'])
    t.server.rev = 5
    await syncOnce(t.io)
    expect(t.asked).toEqual([5])
    expect(t.server.data?.tasks[0].title).toBe('別の端末で足した')
  })

  it('大きすぎて置けなければ、送らずに知らせる（この端末の分はそのまま）', async () => {
    const t = setup(persisted(['記録']), { data: null, rev: 0 })
    let told = 0
    t.io.tooLarge = () => void told++
    t.device.data = persisted(['あ'.repeat(400_000)])
    await syncOnce(t.io)
    expect(told).toBe(1)
    expect(t.calls).toEqual(['GET'])
    expect(t.server.rev).toBe(0)
    // サーバーが 413 を返したときも
    t.device.data = persisted(['記録'])
    t.io.call = async (method) =>
      method === 'GET'
        ? { ok: true, status: 200, data: { data: null, rev: 0 } }
        : { ok: false, status: 413, data: null }
    await syncOnce(t.io)
    expect(told).toBe(2)
    expect(readMeta()).toBeNull()
  })

  it('つながらなければ何もしない', async () => {
    const t = setup(persisted(['記録']), { data: null, rev: 0 })
    t.io.call = async () => ({ ok: false, status: 0, data: null })
    await syncOnce(t.io)
    expect(readMeta()).toBeNull()
  })
})
