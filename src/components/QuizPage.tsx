import { useState } from 'react'
import { afterAnswer, quizOrder } from '../logic/quiz'
import type { Deck } from '../types'
import { Chara } from './Chara'
import { ScreenLayout } from './ScreenLayout'
import { Meter } from './TaskRow'

const primaryBtn =
  'min-h-12 flex-1 rounded-full bg-primary text-base font-bold text-on-primary transition hover:bg-primary-strong'
const plainBtn =
  'min-h-12 flex-1 rounded-full border border-line bg-surface text-base font-bold text-ink transition hover:bg-paper'

/**
 * 一問一答のテスト。問題 →「答えを見る」→「おぼえた／まだ」。まだの問題はいちばん後ろにもう一度出す。
 * おぼえた・まだは、その場で問題の印に残す（onAnswer）
 */
export function QuizPage({
  deck,
  onAnswer,
  onBack,
}: {
  deck: Deck
  onAnswer: (cardId: string, gotIt: boolean) => void
  onBack: () => void
}) {
  const [queue, setQueue] = useState(() => quizOrder(deck.cards))
  const [total, setTotal] = useState(queue.length)
  const [revealed, setRevealed] = useState(false)
  /** 一度でも「まだ」を押した問題（終わったときに、1回目でおぼえた数を出す） */
  const [missed, setMissed] = useState<ReadonlySet<string>>(new Set())

  const current = deck.cards.find((c) => c.id === queue[0])
  const answer = (gotIt: boolean) => {
    if (!current) return
    onAnswer(current.id, gotIt)
    if (!gotIt) setMissed((m) => new Set(m).add(current.id))
    setQueue((q) => afterAnswer(q, gotIt))
    setRevealed(false)
  }
  const restart = () => {
    const q = quizOrder(deck.cards)
    setQueue(q)
    setTotal(q.length)
    setMissed(new Set())
    setRevealed(false)
  }
  const doneCount = total - queue.length

  return (
    <ScreenLayout
      title={`${deck.name}のテスト`}
      onBack={onBack}
      backLabel="科目にもどる"
      sub={
        current && (
          <div className="flex items-center gap-3 px-1">
            <Meter
              value={total ? (doneCount / total) * 100 : 0}
              label="テストの進み具合"
              className="flex-1"
            />
            <span className="text-xs font-bold text-ink-muted tabular-nums">
              のこり {queue.length}問
            </span>
          </div>
        )
      }
    >
      {current ? (
        <div className="flex flex-col gap-4">
          <section className="ui-card flex flex-col gap-4 p-4">
            <div>
              <h2 className="text-xs font-bold text-ink-muted">問題</h2>
              <p className="mt-1 text-base font-bold leading-7 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
                {current.q}
              </p>
            </div>
            {revealed && (
              <div className="border-t border-line pt-4">
                <h2 className="text-xs font-bold text-ink-muted">答え</h2>
                <p className="mt-1 text-base leading-7 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
                  {current.a}
                </p>
              </div>
            )}
          </section>
          {revealed ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => answer(false)} className={plainBtn}>
                まだ
              </button>
              <button type="button" onClick={() => answer(true)} className={primaryBtn}>
                おぼえた
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className={`${primaryBtn} w-full`}
            >
              答えを見る
            </button>
          )}
        </div>
      ) : (
        <div className="ui-text flex flex-col items-center gap-4 pt-8 text-center">
          <Chara mood="happy" size={120} />
          <div>
            <p className="text-title font-bold text-ink">{total}問ぜんぶ終わったよ</p>
            <p className="mt-2 text-sm text-ink">1回目でおぼえたのは {total - missed.size}問</p>
          </div>
          <div className="flex w-full gap-2">
            <button type="button" onClick={onBack} className={plainBtn}>
              もどる
            </button>
            <button type="button" onClick={restart} className={primaryBtn}>
              もう一度
            </button>
          </div>
        </div>
      )}
    </ScreenLayout>
  )
}
