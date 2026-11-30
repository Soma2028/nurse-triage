import { Check, PenLine } from 'lucide-react'
import { useState } from 'react'
import { knownCount } from '../logic/quiz'
import type { Card, Deck } from '../types'
import { Empty } from './Empty'
import { Group, LinkRow } from './Group'
import { ScreenLayout } from './ScreenLayout'
import { Sheet } from './Sheet'
import { Meter } from './TaskRow'

const primaryBtn =
  'min-h-12 w-full rounded-full bg-primary text-base font-bold text-on-primary transition hover:bg-primary-strong disabled:opacity-60'
const dangerBtn =
  'min-h-12 rounded-full bg-danger text-base font-bold text-on-primary transition hover:opacity-90'
const cancelBtn =
  'min-h-12 rounded-full border border-line bg-surface text-base font-bold text-ink transition hover:bg-paper'

type Confirm = 'edit' | 'remove' | null

/** 一問一答の科目のページ：おぼえた数・テストする・問題の一覧（押すと直す）・科目を編集（名前・おぼえたを外す・消す） */
export function DeckPage({
  deck,
  onBack,
  onAdd,
  onEdit,
  onQuiz,
  onRename,
  onResetKnown,
  onRemove,
}: {
  deck: Deck
  onBack: () => void
  onAdd: () => void
  onEdit: (card: Card) => void
  onQuiz: () => void
  onRename: (name: string) => void
  onResetKnown: () => void
  onRemove: () => void
}) {
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [name, setName] = useState(deck.name)
  const known = knownCount(deck.cards)
  const total = deck.cards.length
  const close = () => setConfirm(null)

  return (
    <ScreenLayout
      title={deck.name}
      onBack={onBack}
      backLabel="暗記の一覧にもどる"
      onAdd={onAdd}
      addLabel="問題を追加する"
    >
      <div className="flex flex-col gap-6">
        {total === 0 ? (
          <Empty mood="normal" lines={['まだ問題がないよ。', '右下の＋から追加してね。']} />
        ) : (
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-3 px-1">
              <Meter value={(known / total) * 100} label="おぼえた問題" className="flex-1" />
              <span className="text-sm font-bold text-ink tabular-nums">
                おぼえた {known}/{total}
              </span>
            </div>
            <button type="button" onClick={onQuiz} className={primaryBtn}>
              テストする
            </button>
          </section>
        )}

        {total > 0 && (
          <Group label="問題">
            {deck.cards.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onEdit(c)}
                className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left transition hover:bg-paper"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base text-ink">{c.q}</span>
                  <span className="block truncate text-xs text-ink-muted">{c.a}</span>
                </span>
                {c.known && (
                  <Check
                    aria-label="おぼえた"
                    className="size-4 shrink-0 text-primary-ink"
                    strokeWidth={2.5}
                  />
                )}
              </button>
            ))}
          </Group>
        )}

        <Group>
          <LinkRow
            icon={PenLine}
            label="科目を編集"
            onClick={() => {
              setName(deck.name)
              setConfirm('edit')
            }}
          />
        </Group>
      </div>

      <Sheet open={confirm === 'edit'} title="科目を編集" onClose={close}>
        <div className="flex flex-col gap-4">
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return
              onRename(name.trim())
              close()
            }}
          >
            <Group label="名前">
              <input
                aria-label="科目の名前"
                className="min-h-12 w-full min-w-0 bg-transparent px-4 text-base text-ink focus:outline-none"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
            </Group>
            <button type="submit" className={primaryBtn} disabled={!name.trim()}>
              保存する
            </button>
          </form>
          <Group>
            {known > 0 && (
              <LinkRow
                label="おぼえたを全部外す"
                value={`${known}問`}
                chevron={false}
                onClick={() => {
                  onResetKnown()
                  close()
                }}
              />
            )}
            <LinkRow label="科目を消す" danger onClick={() => setConfirm('remove')} />
          </Group>
        </div>
      </Sheet>

      <Sheet open={confirm === 'remove'} title="科目を消す？" onClose={close}>
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-6 text-ink">
            「{deck.name}」の問題 {total}問も消えて、もとに戻せないよ。
          </p>
          <button
            type="button"
            onClick={() => {
              close()
              onRemove()
            }}
            className={dangerBtn}
          >
            消す
          </button>
          <button type="button" onClick={close} className={cancelBtn}>
            やめる
          </button>
        </div>
      </Sheet>
    </ScreenLayout>
  )
}
