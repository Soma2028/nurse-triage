import { describe, expect, it } from 'vitest'
import { DAY_MS, HOUR_MS } from '../constants'
import type { Deck, Schedule, Settings, Task } from '../types'
import { dayNote, homeView, NEXT_MAX, studyNudge, studyNudgeText } from './home'
import { buildPlan } from './plan'
import { analyse } from './priority'
import { addDays, dayKey } from './schedule'

const NOW = new Date('2026-11-24T09:00:00+09:00').getTime()
const S: Settings = { practiceMode: false, hoursPractice: 2.5, hoursNormal: 4 }

let seq = 0
const task = (dueIn: number, estHours: number, over: Partial<Task> = {}): Task => ({
  id: `h${++seq}`,
  title: `課題${seq}`,
  type: 'report',
  due: NOW + dueIn,
  estHours,
  progress: 0,
  importance: 2,
  ...over,
})

describe('homeView', () => {
  it('つぎにやるは黒・赤・黄を並び順に。ほかの急ぎは、つぎにやるにも今日のプランにも入らなかった黒・赤', () => {
    const late = task(-HOUR_MS, 1) // 黒
    const red1 = task(5 * HOUR_MS, 2) // 赤（24時間以内）
    const red2 = task(10 * HOUR_MS, 3) // 赤
    const green = task(20 * DAY_MS, 1)
    const analysed = analyse([green, red2, red1, late], S, NOW)
    const v = homeView(analysed, buildPlan(analysed, 4))
    expect(v.next.map((a) => a.task.id)).toEqual([late.id, red1.id, red2.id])
    expect(v.urgent).toEqual([])
  })

  it('つぎにやるは5件まで。あふれた黒・赤で、今日のプランにもないものはほかの急ぎに', () => {
    const reds = Array.from({ length: 7 }, (_, i) => task((2 + i) * HOUR_MS, 3))
    const analysed = analyse(reds, S, NOW)
    const v = homeView(analysed, buildPlan(analysed, 1))
    expect(v.next).toHaveLength(NEXT_MAX)
    expect(v.urgent.map((a) => a.task.id)).toEqual(analysed.slice(5).map((a) => a.task.id))
  })

  it('黄色しかなければ、黄色をつぎにやるに出す（急ぎには入れない）', () => {
    const yellow = task(2 * DAY_MS, 1) // 黄（3日以内）
    const green = task(20 * DAY_MS, 1)
    const analysed = analyse([green, yellow], S, NOW)
    expect(analysed[0].triage).toBe('yellow')
    const v = homeView(analysed, buildPlan(analysed, 4))
    expect(v.next.map((a) => a.task.id)).toEqual([yellow.id])
    expect(v.urgent).toEqual([])
  })

  it('緑だけなら、つぎにやるも急ぎもない（プランだけ）', () => {
    const analysed = analyse([task(10 * DAY_MS, 1), task(20 * DAY_MS, 1)], S, NOW)
    expect(homeView(analysed, buildPlan(analysed, 4))).toEqual({ next: [], urgent: [] })
  })

  it('課題がなければ空', () => {
    expect(homeView([], buildPlan([], 4))).toEqual({ next: [], urgent: [] })
  })
})

describe('dayNote：今日使える時間の理由', () => {
  const today = dayKey(NOW)
  const later = addDays(today, 3)

  it('スケジュールがなければ、設定の「実習期間中」で決まる', () => {
    expect(dayNote(S, {}, NOW)).toBeNull()
    expect(dayNote({ ...S, practiceMode: true }, {}, NOW)).toBe('今日は実習日')
  })

  it('スケジュールの印で決まる（実習・休み・印なし）', () => {
    const practice: Schedule = { [today]: 'practice' }
    const off: Schedule = { [today]: 'off', [later]: 'practice' }
    const plain: Schedule = { [later]: 'practice' }
    const test: Schedule = { [today]: 'test' }
    expect(dayNote(S, practice, NOW)).toBe('今日は実習日')
    expect(dayNote(S, off, NOW)).toBe('今日は休み')
    expect(dayNote(S, test, NOW)).toBe('今日はテスト')
    expect(dayNote(S, plain, NOW)).toBeNull()
  })

  it('今日だけ手で切り替えたときは、それに合わせる', () => {
    const off: Schedule = { [today]: 'off' }
    const on = { ...S, practiceOverride: { date: today, on: true } }
    const offOverride = { ...S, practiceOverride: { date: today, on: false } }
    expect(dayNote(on, off, NOW)).toBe('今日は実習日')
    // 休みの日を手でふだんの日に戻したら、休みとは出さない
    expect(dayNote(offOverride, off, NOW)).toBeNull()
  })
})

describe('ホームの暗記のお知らせ', () => {
  const today = dayKey(NOW)
  const decks: Deck[] = [
    {
      id: 'a',
      name: '呼吸',
      cards: [
        { id: '1', q: 'q', a: 'a' },
        { id: '2', q: 'q', a: 'a', known: true },
      ],
    },
    { id: 'b', name: '循環', cards: [{ id: '3', q: 'q', a: 'a' }] },
  ]

  it('7日以内のいちばん近いテストの日と、まだおぼえていない問題の数', () => {
    const s: Schedule = { [addDays(today, 3)]: 'test', [addDays(today, 5)]: 'test' }
    expect(studyNudge(s, decks, NOW)).toEqual({ days: 3, unknown: 2 })
    expect(studyNudge({ [today]: 'test' }, decks, NOW)).toEqual({ days: 0, unknown: 2 })
    expect(studyNudge({ [addDays(today, 7)]: 'test' }, decks, NOW)?.days).toBe(7)
  })

  it('テストが8日より先・実習や休みだけ・全部おぼえた・問題がない、なら出さない', () => {
    expect(studyNudge({ [addDays(today, 8)]: 'test' }, decks, NOW)).toBeNull()
    expect(studyNudge({ [addDays(today, 1)]: 'practice' }, decks, NOW)).toBeNull()
    const known = decks.map((d) => ({ ...d, cards: d.cards.map((c) => ({ ...c, known: true })) }))
    expect(studyNudge({ [today]: 'test' }, known, NOW)).toBeNull()
    expect(studyNudge({ [today]: 'test' }, [], NOW)).toBeNull()
  })

  it('文は短く、読み上げはくわしく', () => {
    expect(studyNudgeText({ days: 3, unknown: 12 }).text).toBe('テストまであと3日・まだ12問')
    expect(studyNudgeText({ days: 0, unknown: 1 }).text).toBe('今日はテスト・まだ1問')
    expect(studyNudgeText({ days: 3, unknown: 12 }).label).toContain('おぼえていない問題が12問')
  })
})
