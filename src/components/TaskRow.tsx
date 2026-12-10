import { useState, type CSSProperties } from 'react'
import { TRIAGE_STYLE } from '../constants'
import type { Analysed } from '../types'
import { sliderInputStep, snapProgress } from '../logic/progress'
import { formatDay, formatDue, formatHours, formatRemaining } from '../utils/format'
import { Phrase } from './Phrase'

/**
 * 根拠。ことがらごとに1行に分ける（「あと約1.6h」／「締切までに使えるのは約3.7h」／「…足りない」）。
 * 長い1文を途中で折り返すと、カードごとに切れ目がそろわないため。
 * 足りない分・締切を過ぎた時間は太字（赤い文字は使わない。赤はタッグだけ）
 */
export function Reason({ a }: { a: Analysed }) {
  const { remain, avail, shortage, ms } = a
  const head = `あと約${formatHours(remain)}`
  if (ms < 0) {
    return (
      <>
        <span className="block">{head}</span>
        <b className="block text-ink">{formatRemaining(ms)}</b>
      </>
    )
  }
  const showShortage = Math.round(shortage * 10) >= 1
  // 先に締切が来る課題で使う時間（足りない時間 ＝ この課題 ＋ 先の課題 − 使える時間）。
  // これを出さないと「4.5h − 4h なのに 2.7h 足りない」と見えて、数が合わない
  const ahead = showShortage ? shortage + avail - remain : 0
  const showAhead = Math.round(ahead * 10) >= 1
  const shortText = `このままだと約${formatHours(shortage)}足りない`
  return (
    <>
      <span className="block">{head}</span>
      {showAhead && (
        <span className="block">
          <Phrase text={`先に締切が来る課題で約${formatHours(ahead)}使う`} />
        </span>
      )}
      <span className="block">
        <Phrase text={`締切までに使えるのは約${formatHours(avail)}`} />
      </span>
      {showShortage && (
        <b className="block text-ink">
          <Phrase text={shortText} />
        </b>
      )}
    </>
  )
}

/**
 * トリアージのタッグ（小さな色の四角に順位）。色を持つのはここだけ。
 * 色だけに頼らないよう、言葉（「今すぐ」など）はとなりの行に文字で出す。
 * sm は、課題名の上に置く小さな札（順位ではなく「赤」などの名前）
 */
export function TagChip({
  a,
  rank,
  size = 'md',
}: {
  a: Analysed
  rank: number
  size?: 'sm' | 'md' | 'lg'
}) {
  const style = TRIAGE_STYLE[a.triage]
  if (size === 'sm') {
    return (
      <span
        aria-hidden
        className={`inline-flex h-5 shrink-0 items-center rounded-md px-2 text-xs font-black ${style.tag}`}
      >
        {style.name}
      </span>
    )
  }
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-xl font-black tabular-nums ${style.tag} ${
        size === 'lg' ? 'size-12 text-title' : 'size-10 text-base'
      }`}
    >
      {rank}
    </span>
  )
}

/** 「今すぐ ・ あと10時間 ・ 11/25(水) 8:30」（くわしいページ）。狭いときは後ろの締切の日時から切れる */
export function TaskMeta({ a }: { a: Analysed }) {
  return (
    <>
      {a.label} ・ <b className="text-ink">{formatRemaining(a.ms)}</b> ・ {formatDue(a.task.due)}
    </>
  )
}

/**
 * 進み具合のスライダー（25% きざみ）。動かしている間は表示だけ変え、指を離したら保存する。
 * 100% にすると完了になる（元に戻せる）。ホームのつぎにやる・課題のくわしいページで共通。色はタッグの色
 */
export function ProgressSlider({
  a,
  onCommit,
}: {
  a: Analysed
  onCommit: (progress: number) => void
}) {
  const [draft, setDraft] = useState<number | null>(null)
  const value = draft ?? a.task.progress
  const commit = () => {
    if (draft !== null && draft !== a.task.progress) onCommit(draft)
    setDraft(null)
  }
  const style = {
    // つまみ（28px）の真ん中まで塗る。ただの % だと、少しのときに塗りがつまみの下に隠れる
    '--pct': `calc(14px + (100% - 28px) * ${value / 100})`,
    '--fill': `var(--color-tag-${a.triage})`,
  } as CSSProperties

  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={0}
        max={100}
        step={sliderInputStep(value)}
        value={value}
        aria-label="進捗"
        aria-valuetext={`${value}%`}
        className="ui-range min-w-0 flex-1"
        style={style}
        onChange={(e) => setDraft(snapProgress(Number(e.target.value), value))}
        onPointerUp={commit}
        onTouchEnd={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="w-12 shrink-0 text-right text-base font-bold text-ink tabular-nums">
        {value}%
      </span>
    </div>
  )
}

/** 進み具合のバー（0〜100）。barClass はバーの色（課題はタッグの色、暗記は紺） */
export function Meter({
  value,
  label,
  barClass = 'bg-primary',
  className = '',
}: {
  value: number
  label: string
  barClass?: string
  className?: string
}) {
  return (
    <div
      className={`h-2 overflow-hidden rounded-full bg-line ${className}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
    >
      <div className={`h-full rounded-full ${barClass}`} style={{ width: `${value}%` }} />
    </div>
  )
}

/** 課題の進み具合のバー。色はその課題のタッグの色 */
export function ProgressBar({ a, label = '進捗' }: { a: Analysed; label?: string }) {
  return <Meter value={a.task.progress} label={label} barClass={TRIAGE_STYLE[a.triage].bar} />
}

/** 課題の1行（白い面の一覧の中に並べる）。押すと、くわしいことと操作のページを開く */
export function TaskRow({
  a,
  rank,
  onOpen,
  selected = false,
}: {
  a: Analysed
  rank: number
  onOpen: () => void
  /** iPad の横・PC で、となりにくわしいページを出している行 */
  selected?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected ? 'true' : undefined}
      aria-label={`${rank}番目・${TRIAGE_STYLE[a.triage].name}「${a.label}」 ${a.task.title}`}
      className={`flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left transition ${
        selected ? 'bg-primary-soft' : 'hover:bg-paper'
      }`}
    >
      <TagChip a={a} rank={rank} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-bold text-ink">{a.task.title}</span>
        {/* 「今すぐ ・ あと2日 ・ 12/13(日)」。一覧では時刻を省き（くわしいページで見せる）、
            それでも入らなければ日付を途中で切らずに丸ごと隠す（1行の高さで、入らない分は次の行に送って見せない） */}
        <span className="flex h-4 flex-wrap overflow-hidden text-xs text-ink-muted">
          <span className="whitespace-nowrap">
            {a.label} ・ <b className="text-ink">{formatRemaining(a.ms)}</b>
          </span>
          <span className="whitespace-nowrap">&nbsp;・ {formatDay(a.task.due)}</span>
        </span>
      </span>
      {/* 進み具合。行全体が押せるので「›」は置かず、そのぶん課題名と締切に幅を回す */}
      <span className="shrink-0 text-sm font-bold text-ink-muted tabular-nums">
        {a.task.progress}%<span className="sr-only">進んだ</span>
      </span>
    </button>
  )
}
