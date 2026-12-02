import { CircleAlert } from 'lucide-react'
import type { Analysed } from '../types'
import { formatHours } from '../utils/format'
import { Phrase } from './Phrase'

/**
 * 締切が最も早い時間不足の課題について、2行で知らせる（太字の「時間が約1.6h足りない」と、長ければ2行まで折り返す「『課題名』まで」）。
 * 色は付けず（赤はタッグだけ）、白い面に太字で出す。
 */
export function OverloadWarning({ a }: { a: Analysed | undefined }) {
  if (!a) return null
  return (
    <p
      role="status"
      className="ui-text flex items-start gap-2 rounded-2xl border border-line bg-surface px-4 py-2 text-sm text-ink"
    >
      <CircleAlert aria-hidden className="size-5 shrink-0" strokeWidth={2.25} />
      <span className="min-w-0 flex-1">
        <b className="block font-bold">時間が約{formatHours(a.shortage)}足りない</b>
        {/* 課題名が長ければ、文節の切れ目で2行まで折り返す（カッコの途中で切らない） */}
        <span className="line-clamp-2 text-ink-muted">
          <Phrase text={`締切順に見ると『${a.task.title}』まで`} />
        </span>
      </span>
    </p>
  )
}
