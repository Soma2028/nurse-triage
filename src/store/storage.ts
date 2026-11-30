import { DEFAULT_SETTINGS, TASK_TYPES } from '../constants'
import { isDayKey } from '../logic/schedule'
import { toTimetable } from '../logic/timetable'
import type { Card, DayKind, DayLog, Deck, Schedule, Settings, Task, Timetable } from '../types'

export const STORAGE_KEY = 'nurse-triage-v1'

/** localStorage に保存する形（schedule は後から追加。古いデータには無いので {} で補う） */
export interface Persisted {
  tasks: Task[]
  done: Task[]
  settings: Settings
  schedule: Schedule
  /** 今日進めた時間（後から追加。古いデータには無い） */
  today?: DayLog
  /** 毎週の時間割（後から追加。古いデータには無いので空の時間割で補う） */
  timetable?: Timetable
  /** 一問一答（後から追加。古いデータには無いので [] で補う） */
  decks?: Deck[]
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): StorageLike | undefined {
  try {
    return globalThis.localStorage
  } catch {
    // アクセス自体が例外になる環境（プライベートモード・Cookie 無効など）
    return undefined
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function toTask(v: unknown): Task | null {
  if (!v || typeof v !== 'object') return null
  const t = v as Record<string, unknown>
  if (typeof t.id !== 'string' || typeof t.title !== 'string') return null
  if (typeof t.type !== 'string' || !(t.type in TASK_TYPES)) return null
  if (!isNum(t.due) || !isNum(t.estHours) || !isNum(t.progress)) return null
  if (t.importance !== 1 && t.importance !== 2 && t.importance !== 3) return null
  const task: Task = {
    id: t.id,
    title: t.title,
    type: t.type as Task['type'],
    due: t.due,
    estHours: Math.max(0, t.estHours),
    progress: Math.min(100, Math.max(0, t.progress)),
    importance: t.importance,
  }
  if (isNum(t.doneAt)) task.doneAt = t.doneAt
  return task
}

function toTasks(v: unknown): Task[] {
  return Array.isArray(v) ? v.map(toTask).filter((t): t is Task => t !== null) : []
}

function toSettings(v: unknown): Settings {
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const hours = (x: unknown, fallback: number) => (isNum(x) && x >= 0 && x <= 24 ? x : fallback)
  const settings: Settings = {
    practiceMode:
      typeof s.practiceMode === 'boolean' ? s.practiceMode : DEFAULT_SETTINGS.practiceMode,
    hoursPractice: hours(s.hoursPractice, DEFAULT_SETTINGS.hoursPractice),
    hoursNormal: hours(s.hoursNormal, DEFAULT_SETTINGS.hoursNormal),
  }
  const o = s.practiceOverride as Record<string, unknown> | undefined
  if (
    o &&
    typeof o === 'object' &&
    typeof o.date === 'string' &&
    isDayKey(o.date) &&
    typeof o.on === 'boolean'
  ) {
    settings.practiceOverride = { date: o.date, on: o.on }
  }
  return settings
}

const DAY_KINDS: readonly unknown[] = ['practice', 'off', 'test'] satisfies DayKind[]

function toSchedule(v: unknown): Schedule {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  return Object.fromEntries(
    Object.entries(v).filter(([k, kind]) => isDayKey(k) && DAY_KINDS.includes(kind)),
  ) as Schedule
}

function toDayLog(v: unknown): DayLog | undefined {
  const l = v as Record<string, unknown> | null
  if (!l || typeof l !== 'object') return undefined
  if (typeof l.day !== 'string' || !isDayKey(l.day) || !isNum(l.hours) || l.hours < 0)
    return undefined
  return { day: l.day, hours: l.hours }
}

function toCard(v: unknown): Card | null {
  const c = v as Record<string, unknown> | null
  if (!c || typeof c !== 'object') return null
  if (typeof c.id !== 'string' || typeof c.q !== 'string' || typeof c.a !== 'string') return null
  const card: Card = { id: c.id, q: c.q, a: c.a }
  if (c.known === true) card.known = true
  return card
}

function toDecks(v: unknown): Deck[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((d: Record<string, unknown> | null) => {
    if (!d || typeof d !== 'object' || typeof d.id !== 'string' || typeof d.name !== 'string')
      return []
    const cards = Array.isArray(d.cards)
      ? d.cards.map(toCard).filter((c): c is Card => c !== null)
      : []
    return [{ id: d.id, name: d.name, cards }]
  })
}

/** 保存の形のデータを確かめて読む。おかしなところは捨てたり初期値で補ったりする（サーバーに保存してある分を読むときも使う） */
export function toPersisted(data: unknown): Persisted | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const d = data as Record<string, unknown>
  return {
    tasks: toTasks(d.tasks),
    done: toTasks(d.done),
    settings: toSettings(d.settings),
    schedule: toSchedule(d.schedule),
    today: toDayLog(d.today),
    timetable: toTimetable(d.timetable),
    decks: toDecks(d.decks),
  }
}

/** 保存データを読む。ない・壊れている・読めないときは null */
export function load(storage: StorageLike | undefined = defaultStorage()): Persisted | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (!raw) return null
    return toPersisted(JSON.parse(raw))
  } catch {
    return null
  }
}

/** 保存する。失敗しても例外は投げない（成功したら true） */
export function save(
  data: Persisted,
  storage: StorageLike | undefined = defaultStorage(),
): boolean {
  try {
    if (!storage) return false
    const { tasks, done, settings, schedule, today, timetable, decks } = data
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ tasks, done, settings, schedule, today, timetable, decks }),
    )
    return true
  } catch {
    return false
  }
}
