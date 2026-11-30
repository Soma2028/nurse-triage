import { describe, expect, it } from 'vitest'
import type { Card } from '../types'
import { afterAnswer, knownCount, quizOrder } from './quiz'

const card = (id: string, known = false): Card => ({
  id,
  q: id,
  a: id,
  ...(known ? { known } : {}),
})

describe('一問一答のテスト', () => {
  it('まだおぼえていない問題を先に出す', () => {
    const cards = [card('a', true), card('b'), card('c', true), card('d')]
    const order = quizOrder(cards, () => 0.5)
    expect(order.slice(0, 2).sort()).toEqual(['b', 'd'])
    expect(order.slice(2).sort()).toEqual(['a', 'c'])
  })

  it('まぜても、全部の問題が1回ずつ入る', () => {
    const cards = ['a', 'b', 'c', 'd', 'e'].map((id) => card(id))
    let seed = 0.1
    const order = quizOrder(cards, () => (seed = (seed * 7.3) % 1))
    expect([...order].sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('おぼえたら次へ、まだなら後ろにもう一度', () => {
    expect(afterAnswer(['a', 'b', 'c'], true)).toEqual(['b', 'c'])
    expect(afterAnswer(['a', 'b', 'c'], false)).toEqual(['b', 'c', 'a'])
    expect(afterAnswer(['a'], false)).toEqual(['a'])
    expect(afterAnswer([], true)).toEqual([])
  })

  it('おぼえた数', () => {
    expect(knownCount([card('a', true), card('b'), card('c', true)])).toBe(2)
  })
})
