import { ChevronRight, CircleAlert } from 'lucide-react'
import type { Analysed } from '../types'
import { formatHours } from '../utils/format'

/**
 * 締切が最も早い時間不足の課題について、2行で知らせる（太字の「時間が約1.6h足りない」と、入らなければ2行に分ける「締切順に見ると『課題名』まで」。長い課題名は名前を切り「まで」は残す）。
 * 色は付けず（赤はタッグだけ）、白い面に太字で出す。
 * 押すとその課題のくわしいページ（足りない時間の内わけが見られる。ほかの課題の数とまぎれないように）
 */
export function OverloadWarning({
  a,
  onOpen,
}: {
  a: Analysed | undefined
  onOpen: (id: string) => void
}) {
  if (!a) return null
  return (
    <div role="status">
      <button
        type="button"
        onClick={() => onOpen(a.task.id)}
        className="ui-text flex min-h-11 w-full items-start gap-2 rounded-2xl border border-line bg-surface px-4 py-2 text-left text-sm text-ink transition hover:bg-paper"
      >
        <CircleAlert aria-hidden className="size-5 shrink-0" strokeWidth={2.25} />
        <span className="min-w-0 flex-1">
          <b className="block font-bold">時間が約{formatHours(a.shortage)}足りない</b>
          {/* 「締切順に見ると」と「『課題名』まで」に分け、入らなければ後ろを次の行に送る。
            それでも長い課題名は名前のほうを「…」で切り、いちばん大事な「まで」は残す */}
          <span className="flex min-w-0 flex-wrap text-ink-muted">
            <span className="whitespace-nowrap">締切順に見ると</span>
            <span className="flex max-w-full min-w-0 shrink-0">
              <span className="min-w-0 truncate">『{a.task.title}</span>
              <span className="shrink-0 whitespace-nowrap">』まで</span>
            </span>
          </span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 self-center text-ink-muted" />
      </button>
    </div>
  )
}
