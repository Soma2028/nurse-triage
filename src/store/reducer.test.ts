import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../constants'
import { emptyTimetable } from '../logic/timetable'
import type { Task } from '../types'
import { initState, reducer, type State } from './reducer'

const NOW = new Date('2026-11-23T21:00:00+09:00').getTime()

const t = (id: string, progress = 0): Task => ({
  id,
  title: `課題${id}`,
  type: 'report',
  due: NOW + 1e8,
  estHours: 2,
  progress,
  importance: 2,
})

const base = (): State => ({
  tasks: [t('a', 50), t('b', 80)],
  done: [],
  settings: { ...DEFAULT_SETTINGS },
  schedule: {},
  timetable: emptyTimetable(),
  decks: [],
  undo: null,
})

describe('reducer', () => {
  it('add / update', () => {
    let s = reducer(base(), { type: 'add', task: t('c') })
    expect(s.tasks.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    s = reducer(s, { type: 'update', task: { ...t('c'), title: '変更' }, now: NOW })
    expect(s.tasks[2].title).toBe('変更')
  })

  it('完了すると done に移り、元に戻せる', () => {
    const before = base()
    const s = reducer(before, { type: 'complete', id: 'a', now: NOW })
    expect(s.tasks.map((x) => x.id)).toEqual(['b'])
    expect(s.done[0]).toMatchObject({ id: 'a', doneAt: NOW, progress: 50 })
    expect(s.undo?.kind).toBe('complete')
    const u = reducer(s, { type: 'undo' })
    expect(u).toEqual(before)
  })

  it('スライダーで進捗を変え、100%にしたら自動で完了', () => {
    let s = reducer(base(), { type: 'setProgress', id: 'a', progress: 75, now: NOW })
    expect(s.tasks[0].progress).toBe(75)
    expect(s.undo).toBeNull()
    s = reducer(s, { type: 'setProgress', id: 'b', progress: 100, now: NOW }) // 80 → 100
    expect(s.tasks.map((x) => x.id)).toEqual(['a'])
    expect(s.done[0]).toMatchObject({ id: 'b', progress: 100, doneAt: NOW })
    expect(s.undo?.kind).toBe('complete')
  })

  it('削除は元に戻せる', () => {
    const before = base()
    const s = reducer(before, { type: 'remove', id: 'b', now: NOW })
    expect(s.tasks.map((x) => x.id)).toEqual(['a'])
    expect(s.undo?.message).toContain('課題b')
    expect(reducer(s, { type: 'undo' })).toEqual(before)
  })

  it('「戻す」で未完了に戻る（doneAt を外す。100%なら90%に）', () => {
    let s = reducer(base(), { type: 'setProgress', id: 'b', progress: 100, now: NOW })
    s = reducer(s, { type: 'restore', id: 'b', now: NOW })
    const b = s.tasks.find((x) => x.id === 'b')!
    expect(b.doneAt).toBeUndefined()
    expect('doneAt' in b).toBe(false)
    expect(b.progress).toBe(90)
    expect(s.done).toEqual([])
  })

  it('設定の変更はモードごとの値を別々に持つ', () => {
    let s = reducer(base(), { type: 'setSettings', patch: { practiceMode: true } })
    s = reducer(s, { type: 'setSettings', patch: { hoursPractice: 3 } })
    expect(s.settings).toEqual({ practiceMode: true, hoursPractice: 3, hoursNormal: 4 })
  })

  it('dismissUndo でトースト用の履歴を消す', () => {
    const s = reducer(base(), { type: 'remove', id: 'a', now: NOW })
    expect(reducer(s, { type: 'dismissUndo' }).undo).toBeNull()
  })
})

describe('initState', () => {
  it('保存データがなければ、課題なし・初期設定で始める', () => {
    const s = initState(NOW, null)
    expect(s.tasks).toEqual([])
    expect(s.done).toEqual([])
    expect(s.schedule).toEqual({})
    expect(s.settings).toEqual({ practiceMode: false, hoursPractice: 2.5, hoursNormal: 4 })
  })

  it('保存データがあればそれを使う', () => {
    const p = {
      tasks: [t('z')],
      done: [],
      settings: { ...DEFAULT_SETTINGS, practiceMode: true },
      schedule: {},
    }
    expect(initState(NOW, p)).toEqual({ ...p, timetable: emptyTimetable(), decks: [], undo: null })
  })
})

describe('reducer: 実習スケジュール', () => {
  // NOW = 2026-11-23(月) 21:00
  it('setDays で印を付け外しする（期間でも1日でも）', () => {
    let s = reducer(base(), {
      type: 'setDays',
      dates: ['2026-11-24', '2026-11-25'],
      kind: 'practice',
    })
    expect(s.schedule).toEqual({ '2026-11-24': 'practice', '2026-11-25': 'practice' })
    s = reducer(s, { type: 'setDays', dates: ['2026-11-25'], kind: 'off' })
    s = reducer(s, { type: 'setDays', dates: ['2026-11-24'], kind: null })
    expect(s.schedule).toEqual({ '2026-11-25': 'off' })
  })

  it('印がなければトグルは practiceMode を切り替える（今までどおり）', () => {
    const s = reducer(base(), { type: 'togglePracticeToday', now: NOW })
    expect(s.settings.practiceMode).toBe(true)
    expect(s.settings.practiceOverride).toBeUndefined()
  })

  it('印があればトグルは「今日だけ」の上書き。自動と同じ値に戻すと上書きを消す', () => {
    let s: State = { ...base(), schedule: { '2026-11-23': 'practice' } }
    s = reducer(s, { type: 'togglePracticeToday', now: NOW })
    expect(s.settings.practiceOverride).toEqual({ date: '2026-11-23', on: false })
    expect(s.settings.practiceMode).toBe(false)
    s = reducer(s, { type: 'togglePracticeToday', now: NOW })
    expect(s.settings.practiceOverride).toBeUndefined()
  })

  it('完了を元に戻しても、その後に変えた設定・スケジュールは戻らない', () => {
    let s = reducer(base(), { type: 'complete', id: 'a', now: NOW })
    s = reducer(s, { type: 'setDays', dates: ['2026-11-24'], kind: 'off' })
    s = reducer(s, { type: 'setSettings', patch: { hoursNormal: 6 } })
    s = reducer(s, { type: 'undo' })
    expect(s.tasks.map((x) => x.id)).toEqual(['a', 'b'])
    expect(s.schedule).toEqual({ '2026-11-24': 'off' })
    expect(s.settings.hoursNormal).toBe(6)
  })

  it('進めた分を今日のぶんに数える（スライダー・完了・編集）', () => {
    let s = reducer(base(), { type: 'setProgress', id: 'a', progress: 75, now: NOW }) // 2h の 25%
    expect(s.today).toEqual({ day: '2026-11-23', hours: 0.5 })
    s = reducer(s, { type: 'complete', id: 'b', now: NOW }) // 2h の残り 20%
    expect(s.today?.hours).toBe(0.9)
    s = reducer(s, { type: 'update', task: { ...t('a'), progress: 100 }, now: NOW }) // 75% → 100%
    expect(s.today?.hours).toBe(1.4)
  })

  it('スライダーで進捗をその値にする。戻すと今日のぶんから引き、100% で完了', () => {
    let s = reducer(base(), { type: 'setProgress', id: 'a', progress: 75, now: NOW }) // 2h の 25%
    expect(s.tasks.find((x) => x.id === 'a')?.progress).toBe(75)
    expect(s.today?.hours).toBe(0.5)
    s = reducer(s, { type: 'setProgress', id: 'a', progress: 50, now: NOW })
    expect(s.today?.hours).toBe(0)
    expect(reducer(s, { type: 'setProgress', id: 'a', progress: 50, now: NOW })).toBe(s)
    s = reducer(s, { type: 'setProgress', id: 'a', progress: 100, now: NOW })
    expect(s.tasks.map((x) => x.id)).toEqual(['b'])
    expect(s.done[0].id).toBe('a')
  })

  it('完了を元に戻すと、今日のぶんも戻る', () => {
    let s = reducer(base(), { type: 'complete', id: 'a', now: NOW })
    expect(s.today?.hours).toBe(1)
    s = reducer(s, { type: 'undo' })
    expect(s.today).toBeUndefined()
  })

  it('今日完了にした課題を「戻す」と、完了で数えた分を引く', () => {
    let s = reducer(base(), { type: 'complete', id: 'a', now: NOW })
    s = reducer(s, { type: 'dismissUndo' })
    s = reducer(s, { type: 'restore', id: 'a', now: NOW })
    expect(s.today?.hours).toBe(0)
  })

  it('起動時に60日より前の印を消す', () => {
    const p = {
      tasks: [],
      done: [],
      settings: { ...DEFAULT_SETTINGS },
      schedule: { '2026-09-01': 'practice' as const, '2026-11-24': 'off' as const },
    }
    expect(initState(NOW, p).schedule).toEqual({ '2026-11-24': 'off' })
  })

  it('時間割のコマ・時刻・土曜日を変える', () => {
    let s = reducer(base(), {
      type: 'setClass',
      weekday: 1,
      period: 2,
      slot: { name: '成人看護学', room: '302' },
    })
    expect(s.timetable.classes['1-2']).toEqual({ name: '成人看護学', room: '302' })
    s = reducer(s, { type: 'setClass', weekday: 1, period: 2, slot: null })
    expect(s.timetable.classes).toEqual({})
    s = reducer(s, { type: 'setPeriod', period: 1, time: { start: '8:50', end: '10:20' } })
    expect(s.timetable.periods[0]).toEqual({ start: '8:50', end: '10:20' })
    expect(s.timetable.periods[1]).toEqual({ start: '10:40', end: '12:10' })
    s = reducer(s, { type: 'setSaturday', on: true })
    expect(s.timetable.saturday).toBe(true)
  })

  it('時間割のない古い保存データは、空の時間割で始める', () => {
    const s = initState(NOW, {
      tasks: [],
      done: [],
      settings: { ...DEFAULT_SETTINGS },
      schedule: {},
    })
    expect(s.timetable).toEqual(emptyTimetable())
  })

  it('保存してある課題で丸ごと置き換え、元に戻すは消す', () => {
    let s = reducer(base(), { type: 'complete', id: 'a', now: NOW })
    expect(s.undo).not.toBeNull()
    s = reducer(s, {
      type: 'replaceAll',
      now: NOW,
      data: {
        tasks: [t('z')],
        done: [],
        settings: { ...DEFAULT_SETTINGS, hoursNormal: 6 },
        schedule: { '2020-01-01': 'off', '2026-11-30': 'practice' },
      },
    })
    expect(s.tasks.map((x) => x.id)).toEqual(['z'])
    expect(s.settings.hoursNormal).toBe(6)
    expect(s.schedule).toEqual({ '2026-11-30': 'practice' }) // 古い印は消す
    expect(s.timetable).toEqual(emptyTimetable())
    expect(s.decks).toEqual([]) // 一問一答のない古いデータ
    expect(s.undo).toBeNull()
  })
})

describe('一問一答', () => {
  const card = (id: string, known = false) => ({
    id,
    q: `問${id}`,
    a: `答${id}`,
    ...(known ? { known } : {}),
  })
  const withDecks = (): State => ({
    ...base(),
    decks: [
      { id: 'd1', name: '解剖', cards: [card('1'), card('2', true)] },
      { id: 'd2', name: '薬理', cards: [] },
    ],
  })

  it('科目を作る・名前を変える・消す', () => {
    let s = reducer(base(), { type: 'addDeck', deck: { id: 'd9', name: '生理', cards: [] } })
    s = reducer(s, { type: 'renameDeck', id: 'd9', name: '生理学' })
    expect(s.decks).toEqual([{ id: 'd9', name: '生理学', cards: [] }])
    s = reducer(s, { type: 'removeDeck', id: 'd9' })
    expect(s.decks).toEqual([])
  })

  it('問題を足す・直す・ほかの科目へ移す・消す', () => {
    let s = reducer(withDecks(), { type: 'saveCard', deckId: 'd1', card: card('3') })
    expect(s.decks[0].cards.map((c) => c.id)).toEqual(['1', '2', '3'])
    s = reducer(s, { type: 'saveCard', deckId: 'd1', card: { ...card('1'), q: '直した' } })
    expect(s.decks[0].cards[0].q).toBe('直した')
    s = reducer(s, { type: 'saveCard', deckId: 'd2', card: card('2') })
    expect(s.decks[0].cards.map((c) => c.id)).toEqual(['1', '3'])
    expect(s.decks[1].cards.map((c) => c.id)).toEqual(['2'])
    s = reducer(s, { type: 'removeCard', deckId: 'd2', cardId: '2' })
    expect(s.decks[1].cards).toEqual([])
    // ない科目には足さない
    expect(reducer(s, { type: 'saveCard', deckId: 'none', card: card('9') })).toBe(s)
  })

  it('おぼえたの印を付ける・外す・まとめて外す', () => {
    let s = reducer(withDecks(), { type: 'setKnown', deckId: 'd1', cardId: '1', known: true })
    expect(s.decks[0].cards.map((c) => c.known)).toEqual([true, true])
    s = reducer(s, { type: 'setKnown', deckId: 'd1', cardId: '2', known: false })
    expect(s.decks[0].cards[1]).toEqual(card('2'))
    s = reducer(s, { type: 'resetKnown', deckId: 'd1' })
    expect(s.decks[0].cards).toEqual([card('1'), card('2')])
  })
})
