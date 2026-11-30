import { MoreHorizontal } from 'lucide-react'
import { useState } from 'react'
import { removeSet, saveSet, useImageUrl } from '../store/slides'
import type { SlideSet } from '../types'
import { Group } from './Group'
import { Sheet } from './Sheet'

const primaryBtn =
  'min-h-12 rounded-full bg-primary text-base font-bold text-on-primary transition hover:bg-primary-strong disabled:opacity-60'
const dangerBtn =
  'min-h-12 rounded-full bg-danger text-base font-bold text-on-primary transition hover:opacity-90'
const cancelBtn =
  'min-h-12 rounded-full border border-line bg-surface text-base font-bold text-ink transition hover:bg-paper'

/** 一覧の小さな絵（最初のページ） */
function Thumb({ pageId }: { pageId: string | undefined }) {
  const url = useImageUrl(pageId)
  return (
    <span className="h-9 w-12 shrink-0 overflow-hidden rounded-lg border border-line bg-paper">
      {url && <img src={url} alt="" className="size-full object-cover" />}
    </span>
  )
}

type Manage = { set: SlideSet; step: 'menu' | 'rename' | 'remove' } | null

/** 読み込んだスライドの一覧。押すとビューア、右の「…」で名前を変える・消す */
export function SlideList({ sets, onOpen }: { sets: SlideSet[]; onOpen: (id: string) => void }) {
  const [manage, setManage] = useState<Manage>(null)
  const [name, setName] = useState('')
  const close = () => setManage(null)

  return (
    <>
      <Group label="スライド">
        {sets.map((s) => (
          <div key={s.id} className="flex items-center">
            <button
              type="button"
              onClick={() => onOpen(s.id)}
              className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left transition hover:bg-paper"
            >
              <Thumb pageId={s.pages[0]?.id} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base text-ink">{s.name}</span>
                <span className="block text-xs text-ink-muted tabular-nums">
                  {s.pages.length}ページ・隠した所 {s.pages.reduce((n, p) => n + p.masks.length, 0)}
                  か所
                </span>
              </span>
            </button>
            <button
              type="button"
              aria-label={`${s.name}の名前を変える・消す`}
              onClick={() => setManage({ set: s, step: 'menu' })}
              className="mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-paper"
            >
              <MoreHorizontal aria-hidden className="size-5" />
            </button>
          </div>
        ))}
      </Group>

      <Sheet open={manage?.step === 'menu'} title={manage?.set.name ?? ''} onClose={close}>
        {manage && (
          <div className="flex flex-col gap-4">
            <button
              type="button"
              onClick={() => {
                setName(manage.set.name)
                setManage({ ...manage, step: 'rename' })
              }}
              className={cancelBtn}
            >
              名前を変える
            </button>
            <button
              type="button"
              onClick={() => setManage({ ...manage, step: 'remove' })}
              className={`${cancelBtn} text-danger`}
            >
              消す
            </button>
          </div>
        )}
      </Sheet>

      <Sheet
        open={manage?.step === 'rename'}
        title="スライドの名前"
        onClose={close}
        focusFirstInput
      >
        {manage && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return
              void saveSet({ ...manage.set, name: name.trim() })
              close()
            }}
          >
            <Group>
              <input
                aria-label="スライドの名前"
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
        )}
      </Sheet>

      <Sheet open={manage?.step === 'remove'} title="スライドを消す？" onClose={close}>
        {manage && (
          <div className="flex flex-col gap-4">
            <p className="text-sm leading-6 text-ink">
              「{manage.set.name}」の {manage.set.pages.length}
              ページと隠した所が消えて、もとに戻せないよ。
            </p>
            <button
              type="button"
              onClick={() => {
                void removeSet(manage.set)
                close()
              }}
              className={dangerBtn}
            >
              消す
            </button>
            <button type="button" onClick={close} className={cancelBtn}>
              やめる
            </button>
          </div>
        )}
      </Sheet>
    </>
  )
}
