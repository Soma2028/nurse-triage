/**
 * 一問一答のテストの出し方。まだおぼえていない問題を先に、それぞれの中はまぜて出す。
 * 「まだ」を押した問題は、いちばん後ろにもう一度回す。
 */
import type { Card } from '../types'

/** 並べ替え（Fisher–Yates）。rand はテストで決まった値にする */
function shuffle<T>(xs: readonly T[], rand: () => number): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** テストで出す順（問題の id）。まだの問題が先、おぼえた問題が後 */
export function quizOrder(cards: readonly Card[], rand: () => number = Math.random): string[] {
  const still = cards.filter((c) => !c.known).map((c) => c.id)
  const known = cards.filter((c) => c.known).map((c) => c.id)
  return [...shuffle(still, rand), ...shuffle(known, rand)]
}

/** 答えたあとの残り。「まだ」ならいちばん後ろに回す（その1問しか残っていなくても、もう一度出す） */
export function afterAnswer(queue: readonly string[], gotIt: boolean): string[] {
  const [first, ...rest] = queue
  if (first === undefined) return []
  return gotIt ? rest : [...rest, first]
}

/** 科目の「おぼえた」の数 */
export const knownCount = (cards: readonly Card[]) => cards.filter((c) => c.known).length
