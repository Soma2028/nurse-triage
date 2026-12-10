/**
 * 2台（iPhone と iPad など）の両方で変えていたときに、前にそろえた分（base）と見くらべて合わせる。
 * - 片方だけが変えた所は、変えたほうを使う（消したのも「変えた」に入る）
 * - 両方が同じ所を変えていたら：課題は完了を優先、ほかはこの端末の分
 * 課題・完了・予定（日ごと）・一問一答（科目・問題ごと）・せってい（項目ごと）・時間割（コマごと）で見る
 */
import type { Card, Deck, DayLog, Task, Timetable } from '../types'
import type { Persisted } from '../store/storage'

/** キーの順に関係なく、中身が同じか */
function stable(v: unknown): string {
  if (v === undefined) return 'u'
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  const o = v as Record<string, unknown>
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
    .join(',')}}`
}
const same = (a: unknown, b: unknown) => stable(a) === stable(b)

/** 1つの値を3つから決める。両方が変えていたら both で決める */
export function pick3<T>(
  b: T | undefined,
  l: T | undefined,
  s: T | undefined,
  both: (l: T | undefined, s: T | undefined) => T | undefined = (l) => l,
): T | undefined {
  if (same(l, s)) return l
  if (same(l, b)) return s
  if (same(s, b)) return l
  return both(l, s)
}

/** キーごとに pick3（なくなったキーは消す） */
function mergeRecord<T>(
  b: Record<string, T> | undefined,
  l: Record<string, T> | undefined,
  s: Record<string, T> | undefined,
  both?: (key: string, l: T | undefined, s: T | undefined) => T | undefined,
): Record<string, T> {
  const out: Record<string, T> = {}
  const keys = new Set([...Object.keys(l ?? {}), ...Object.keys(s ?? {})])
  for (const k of keys) {
    const v = pick3(b?.[k], l?.[k], s?.[k], both && ((x, y) => both(k, x, y)))
    if (v !== undefined) out[k] = v
  }
  return out
}

/** 並び：この端末の順に、サーバーにだけあるものをサーバーの順で後ろに */
function order(localIds: string[], serverIds: string[], keep: Set<string>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const id of [...localIds, ...serverIds]) {
    if (keep.has(id) && !seen.has(id)) {
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

/** 両方が同じものを変えていたら、項目ごとに見る（それでも両方なら both） */
function mergeFields<T extends object>(
  b: T | undefined,
  l: T | undefined,
  s: T | undefined,
  both: (k: string, l: unknown, s: unknown) => unknown = (_k, l) => l,
): T | undefined {
  if (!l || !s) return l ?? s // 片方が消して、もう片方が変えた：変えたほうを残す
  return mergeRecord(
    b as Record<string, unknown> | undefined,
    l as Record<string, unknown>,
    s as Record<string, unknown>,
    both,
  ) as T
}

type Where = 'tasks' | 'done'
interface Entry {
  where: Where
  task: Task
}

function entries(d: Persisted | undefined): Map<string, Entry> {
  const m = new Map<string, Entry>()
  for (const task of d?.tasks ?? []) m.set(task.id, { where: 'tasks', task })
  for (const task of d?.done ?? []) m.set(task.id, { where: 'done', task })
  return m
}

function mergeTasks(b: Persisted | undefined, l: Persisted, s: Persisted) {
  const [mb, ml, ms] = [entries(b), entries(l), entries(s)]
  const result = new Map<string, Entry>()
  for (const id of new Set([...ml.keys(), ...ms.keys()])) {
    const [eb, el, es] = [mb.get(id), ml.get(id), ms.get(id)]
    const e = pick3(eb, el, es, (x, y) => {
      if (!x || !y) return x ?? y
      // 片方で完了・片方で進めた：完了を優先
      const where = pick3(eb?.where, x.where, y.where, () => 'done' as const) ?? 'done'
      const task = mergeFields(eb?.task, x.task, y.task)!
      const done = where === 'done' ? (x.where === 'done' ? x : y) : x.where === 'tasks' ? x : y
      if (where === 'done' && task.doneAt === undefined) task.doneAt = done.task.doneAt
      if (where === 'tasks') delete task.doneAt
      return { where, task }
    })
    if (e) result.set(id, e)
  }
  const list = (where: Where) => {
    const keep = new Set([...result].filter(([, e]) => e.where === where).map(([id]) => id))
    const ids = (d: Persisted) => [...d.tasks, ...d.done].map((t) => t.id)
    return order(ids(l), ids(s), keep).map((id) => result.get(id)!.task)
  }
  // 完了は新しい順
  const done = list('done').sort((x, y) => (y.doneAt ?? 0) - (x.doneAt ?? 0))
  return { tasks: list('tasks'), done }
}

function mergeCards(b: Card[] | undefined, l: Card[], s: Card[]): Card[] {
  const byId = (cs: Card[] | undefined) => Object.fromEntries((cs ?? []).map((c) => [c.id, c]))
  const m = mergeRecord(byId(b), byId(l), byId(s), (_k, x, y) => mergeFields(undefined, x, y))
  const keep = new Set(Object.keys(m))
  return order(
    l.map((c) => c.id),
    s.map((c) => c.id),
    keep,
  ).map((id) => m[id])
}

function mergeDecks(b: Deck[] | undefined, l: Deck[] | undefined, s: Deck[] | undefined): Deck[] {
  const byId = (ds: Deck[] | undefined) => Object.fromEntries((ds ?? []).map((d) => [d.id, d]))
  const bb = byId(b)
  const m = mergeRecord(bb, byId(l), byId(s), (k, x, y) => {
    if (!x || !y) return x ?? y
    const name = pick3(bb[k]?.name, x.name, y.name) ?? x.name
    return { id: k, name, cards: mergeCards(bb[k]?.cards, x.cards, y.cards) }
  })
  const keep = new Set(Object.keys(m))
  return order(
    (l ?? []).map((d) => d.id),
    (s ?? []).map((d) => d.id),
    keep,
  ).map((id) => m[id])
}

function mergeToday(b?: DayLog, l?: DayLog, s?: DayLog): DayLog | undefined {
  return pick3(b, l, s, (x, y) => {
    if (!x || !y) return x ?? y
    if (x.day !== y.day) return x.day > y.day ? x : y
    return x.hours >= y.hours ? x : y
  })
}

function mergeTimetable(b?: Timetable, l?: Timetable, s?: Timetable): Timetable | undefined {
  if (!l || !s) return pick3(b, l, s)
  return {
    periods: pick3(b?.periods, l.periods, s.periods) ?? l.periods,
    saturday: pick3(b?.saturday, l.saturday, s.saturday) ?? l.saturday,
    classes: mergeRecord(b?.classes, l.classes, s.classes),
  }
}

/** base（前にそろえた分）・この端末の分・サーバーの分から、合わせた分を作る */
export function mergeData(base: Persisted, local: Persisted, server: Persisted): Persisted {
  const out: Persisted = {
    ...mergeTasks(base, local, server),
    settings: mergeFields(base.settings, local.settings, server.settings)!,
    schedule: mergeRecord(base.schedule, local.schedule, server.schedule),
  }
  const today = mergeToday(base.today, local.today, server.today)
  if (today) out.today = today
  const timetable = mergeTimetable(base.timetable, local.timetable, server.timetable)
  if (timetable) out.timetable = timetable
  if (local.decks || server.decks) out.decks = mergeDecks(base.decks, local.decks, server.decks)
  return out
}
