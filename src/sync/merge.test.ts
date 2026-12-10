import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../constants'
import type { Persisted } from '../store/storage'
import type { Task } from '../types'
import { mergeData } from './merge'

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  title: id,
  type: 'rec',
  due: 1,
  estHours: 2,
  progress: 0,
  importance: 2,
  ...extra,
})

const data = (d: Partial<Persisted> = {}): Persisted => ({
  tasks: [],
  done: [],
  settings: { ...DEFAULT_SETTINGS },
  schedule: {},
  ...d,
})

describe('2台の両方で変えていたときに合わせる', () => {
  it('それぞれ足した課題は両方残る（この端末の順のあとにサーバーの分）', () => {
    const base = data({ tasks: [task('a')] })
    const m = mergeData(
      base,
      data({ tasks: [task('a'), task('l')] }),
      data({ tasks: [task('s'), task('a')] }),
    )
    expect(m.tasks.map((t) => t.id)).toEqual(['a', 'l', 's'])
  })

  it('片方で消した課題は消え、もう片方で変えていたら残る', () => {
    const base = data({ tasks: [task('a'), task('b')] })
    const local = data({ tasks: [task('b', { progress: 50 })] }) // a を消し、b を進めた
    const server = data({ tasks: [task('a')] }) // b を消した
    expect(mergeData(base, local, server).tasks).toEqual([task('b', { progress: 50 })])
  })

  it('同じ課題の別の所を変えたら両方、同じ所ならこの端末の分', () => {
    const base = data({ tasks: [task('a')] })
    const local = data({ tasks: [task('a', { progress: 30, title: '記録' })] })
    const server = data({ tasks: [task('a', { estHours: 4, title: '関連図' })] })
    expect(mergeData(base, local, server).tasks).toEqual([
      task('a', { progress: 30, estHours: 4, title: '記録' }),
    ])
  })

  it('片方で完了・片方で進めたら、完了にして進めた分も残す', () => {
    const base = data({ tasks: [task('a'), task('b')] })
    const local = data({ tasks: [task('a', { progress: 40 }), task('b')] })
    const server = data({ tasks: [task('b')], done: [task('a', { doneAt: 9 })] })
    const m = mergeData(base, local, server)
    expect(m.tasks.map((t) => t.id)).toEqual(['b'])
    expect(m.done).toEqual([task('a', { progress: 40, doneAt: 9 })])
  })

  it('完了を戻したのはもう片方が変えていなければ戻る', () => {
    const base = data({ done: [task('a', { doneAt: 9 })] })
    const local = data({ tasks: [task('a')] })
    const m = mergeData(base, local, base)
    expect(m.tasks).toEqual([task('a')])
    expect(m.done).toEqual([])
  })

  it('予定は日ごと、せっていは項目ごとに合わせる', () => {
    const base = data({ schedule: { '2026-12-10': 'practice', '2026-12-11': 'off' } })
    const local = data({
      schedule: { '2026-12-10': 'practice', '2026-12-12': 'test' },
      settings: { ...DEFAULT_SETTINGS, hoursNormal: 5 },
    })
    const server = data({
      schedule: { '2026-12-10': 'off', '2026-12-11': 'off' },
      settings: { ...DEFAULT_SETTINGS, hoursPractice: 1 },
    })
    const m = mergeData(base, local, server)
    expect(m.schedule).toEqual({ '2026-12-10': 'off', '2026-12-12': 'test' })
    expect(m.settings).toEqual({ ...DEFAULT_SETTINGS, hoursNormal: 5, hoursPractice: 1 })
  })

  it('一問一答は科目・問題ごとに合わせる', () => {
    const card = (id: string, known?: boolean) => ({
      id,
      q: id,
      a: id,
      ...(known ? { known } : {}),
    })
    const base = data({ decks: [{ id: 'd', name: '解剖', cards: [card('1'), card('2')] }] })
    const local = data({
      decks: [{ id: 'd', name: '解剖学', cards: [card('1', true), card('2')] }],
    })
    const server = data({
      decks: [
        { id: 'd', name: '解剖', cards: [card('1'), card('3')] },
        { id: 'e', name: '生理', cards: [] },
      ],
    })
    expect(mergeData(base, local, server).decks).toEqual([
      { id: 'd', name: '解剖学', cards: [card('1', true), card('3')] },
      { id: 'e', name: '生理', cards: [] },
    ])
  })

  it('今日進めた時間は、同じ日なら多いほう、ちがう日なら新しい日', () => {
    const base = data({ today: { day: '2026-12-09', hours: 1 } })
    const l = data({ today: { day: '2026-12-10', hours: 2 } })
    const s = data({ today: { day: '2026-12-10', hours: 3 } })
    expect(mergeData(base, l, s).today).toEqual({ day: '2026-12-10', hours: 3 })
    const s2 = data({ today: { day: '2026-12-09', hours: 4 } })
    expect(mergeData(base, l, s2).today).toEqual({ day: '2026-12-10', hours: 2 })
  })
})
