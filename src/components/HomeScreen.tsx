import { motion } from 'framer-motion'
import { useEffect, useRef, useState, type ReactNode, type UIEvent } from 'react'
import { studyNudgeText, type HomeView, type StudyNudge } from '../logic/home'
import { enter } from '../motion'
import type { Analysed, ClassSlot, Plan, Timetable } from '../types'
import { formatDue, formatHours, formatRemaining } from '../utils/format'
import { Chara, type Mood } from './Chara'
import { OverloadWarning } from './OverloadWarning'
import { ScreenLayout } from './ScreenLayout'
import { BookOpenCheck, Check, ChevronRight, Users } from 'lucide-react'
import { PROGRESS_STEP, TRIAGE_STYLE } from '../constants'
import { Group } from './Group'
import { PageStack } from './PageStack'
import { TaskDetailPage } from './TaskDetailPage'
import { usePageNav } from './pageNav'
import { Empty } from './Empty'
import { ProgressBar, TaskRow } from './TaskRow'
import { todayProgress, type TodayProgress } from '../logic/today'
import { TodayPlan } from './TodayPlan'
import { Phrase } from './Phrase'
import type { FriendsSummary } from '../social/friendsSummary'
import { TodayClasses } from './TodayClasses'
import type { TodayClass } from '../logic/timetable'
import { ClassSheet, type SlotTarget } from './TimetablePage'

interface Props {
  /** 見出しの日付（「11/24(火)」） */
  date: string
  /** 今日使える時間の理由（「今日は実習日」「今日は休み」） */
  dayNote: string | null
  analysed: Analysed[]
  /** 完了した課題があるか（なければ、まだ1つも入れていない） */
  hasDone: boolean
  view: HomeView
  plan: Plan
  redCount: number
  /** 締切過ぎ（黒）の件数。赤には含めない */
  blackCount: number
  shortage: Analysed | undefined
  /** 今日進めた時間 */
  worked: number
  /** フレンドの様子（フレンドがいない・ログインしていなければ null） */
  friends: FriendsSummary | null
  /** せっていのフレンドのページを開く */
  onOpenFriends: () => void
  /** テストの日が近く、まだおぼえていない問題があるときの暗記のお知らせ（なければ null） */
  study: StudyNudge | null
  /** 暗記のタブを開く */
  onOpenStudy: () => void
  /** 今日の授業（時間割より。実習・休みの日は空） */
  classes: TodayClass[]
  timetable: Timetable
  /** 今日の時間割の行から、コマの授業名・教室を変えたとき */
  onSetClass: (weekday: number, period: number, slot: ClassSlot | null) => void
  /** つぎにやるのスライダーで進捗を変えたとき */
  onSetProgress: (id: string, progress: number) => void
  onComplete: (id: string) => void
  onEdit: (id: string) => void
  onRemove: (id: string) => void
  onAdd: () => void
}

/**
 * カードの左端のトリアージタッグ（はじめのデザイン）。病院のトリアージタッグのように、
 * 縦長の色の帯に、紐を通す穴・大きな順位・「今すぐ」などの言葉。色を持つのはここだけ
 */
function TriageTag({ a, rank }: { a: Analysed; rank: number }) {
  const style = TRIAGE_STYLE[a.triage]
  return (
    <div
      aria-hidden
      className={`relative flex w-16 shrink-0 flex-col items-center gap-1 px-1 pt-8 pb-3 text-center ${style.tag}`}
    >
      <span className="absolute top-2 left-1/2 size-3 -translate-x-1/2 rounded-full bg-surface ring-2 ring-ink/15" />
      <span className="text-title leading-none font-black tabular-nums">{rank}</span>
      <span className="text-xs leading-tight font-bold tracking-tighter whitespace-nowrap">
        {a.label}
      </span>
    </div>
  )
}

/**
 * 「つぎにやる」の1件（はじめのトリアージタッグのカード）。左端にタッグ、右に課題名・締切・進み具合。
 * 根拠の文はくわしいページに任せ、ここでは時間が足りないときだけ太字の1行を出す（情報を絞る）。
 * 上を押すとくわしいページ、下の2つのボタンでその場で進められる
 */
function NextCard({
  a,
  rank,
  onOpen,
  onComplete,
  onAdvance,
  maxHeight,
}: {
  a: Analysed
  rank: number
  onOpen: () => void
  onComplete: () => void
  onAdvance: () => void
  /** となりにのぞいているカードを、今のカードの高さで切る（カルーセルが一番高いカードに合わせて伸びないように） */
  maxHeight?: number
}) {
  const { task, ms } = a
  const short = ms >= 0 && Math.round(a.shortage * 10) >= 1
  return (
    <article
      className="ui-card ui-card-raised flex overflow-hidden"
      style={maxHeight ? { maxHeight } : undefined}
      aria-label={task.title}
    >
      <TriageTag a={a} rank={rank} />
      <div className="flex min-w-0 flex-1 flex-col px-4 py-4">
        <button
          type="button"
          onClick={onOpen}
          className="flex flex-col text-left"
          aria-label={`${rank}番目・${TRIAGE_STYLE[a.triage].name}「${a.label}」 ${task.title}のくわしいこと`}
        >
          <span className="leading-snug font-bold text-ink">
            <Phrase text={task.title} />
          </span>
          <span className="mt-2 text-sm text-ink-muted">
            <span className="whitespace-nowrap">{formatDue(task.due)}</span>{' '}
            <b className={`whitespace-nowrap ${ms < 0 ? 'font-black' : ''} text-ink`}>
              {formatRemaining(ms)}
            </b>
          </span>
          <span className="mt-4 flex w-full items-center gap-2">
            <span className="block min-w-0 flex-1">
              <ProgressBar a={a} />
            </span>
            <span className="w-9 text-right text-xs font-bold text-ink-muted tabular-nums">
              {task.progress}%
            </span>
          </span>
          {short && (
            <b className="mt-3 text-sm text-ink">時間が約{formatHours(a.shortage)}足りない</b>
          )}
        </button>
        <div className="-mb-1 -ml-1 flex flex-wrap items-center gap-2 pt-4">
          <button
            type="button"
            onClick={onAdvance}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-line bg-surface px-3 text-sm font-bold text-ink transition hover:bg-paper"
            aria-label={`「${task.title}」の進捗を${PROGRESS_STEP}%進める`}
          >
            +{PROGRESS_STEP}%
          </button>
          <button
            type="button"
            onClick={onComplete}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full bg-primary-soft px-3 text-sm font-bold text-primary-ink transition hover:bg-primary hover:text-on-primary"
          >
            <Check aria-hidden className="size-4" strokeWidth={2.5} />
            完了
          </button>
        </div>
      </div>
    </article>
  )
}

/**
 * キャラクターの横の一言で、フレンドの様子を知らせる（人のアイコンと「3人ががんばってるよ ›」）。
 * 押すと、せっていのフレンドのページ。フレンドがいない・ログインしていなければ出さない
 */
function FriendsLine({ summary, onOpen }: { summary: FriendsSummary | null; onOpen: () => void }) {
  if (!summary) return null
  // 人のアイコンでフレンドのことだとわかるので、文は短く（360px でも切れないように）
  const text = summary.active > 0 ? `${summary.active}人ががんばってるよ` : 'フレンドの様子を見る'
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={
        summary.active > 0
          ? `フレンドの様子：${summary.active}人が今日がんばってるよ`
          : 'フレンドの様子を見る'
      }
      className="-ml-2 inline-flex min-h-11 max-w-full items-center gap-1 rounded-full px-2 text-left text-sm text-ink-muted transition hover:bg-surface"
    >
      <Users aria-hidden className="size-4 shrink-0" strokeWidth={2.25} />
      <span className="truncate">{text}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0" />
    </button>
  )
}

/**
 * キャラクターの横の一言で、テストが近いことと、まだおぼえていない問題の数を知らせる（「テストまであと3日・まだ12問 ›」）。
 * 押すと暗記のタブ。フレンドの様子と同じ形（色なし・短い文）
 */
function StudyLine({ nudge, onOpen }: { nudge: StudyNudge; onOpen: () => void }) {
  const { text, label } = studyNudgeText(nudge)
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      className="-ml-2 inline-flex min-h-11 max-w-full items-center gap-1 rounded-full px-2 text-left text-sm text-ink-muted transition hover:bg-surface"
    >
      <BookOpenCheck aria-hidden className="size-4 shrink-0" strokeWidth={2.25} />
      {/* 狭い画面では「・」のあとで折り返す（「まだ12問」を切らない） */}
      <span className="min-w-0">
        {text.split('・').map((part, i) => (
          <span key={i}>
            {i > 0 && (
              <>
                ・<wbr />
              </>
            )}
            <span className="whitespace-nowrap">{part}</span>
          </span>
        ))}
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0" />
    </button>
  )
}

/**
 * いちばん上：キャラクターと「今日のぶん」。カードにせず、背景の上にそのまま置く。
 * キャラクターの顔は、今日のぶんが終わったら笑顔、急ぎ（黒・赤）があれば心配顔
 */
function TodayHeader({
  progress,
  hours,
  urgent,
  friends,
}: {
  progress: TodayProgress
  hours: number
  urgent: boolean
  /** 一言の下に置くフレンドの様子 */
  friends: ReactNode
}) {
  const { worked, target, ratio } = progress
  const finished = target > 0 && ratio >= 1
  const mood: Mood = finished ? 'happy' : urgent ? 'worry' : 'normal'
  const showBar = hours > 0 && target > 0
  let line: string
  if (hours === 0) line = worked > 0 ? '休みの日なのに、えらいね。' : '今日は休みの日だよ。'
  else if (finished) line = '今日のぶんは終わったよ。おつかれさま。'
  else if (worked === 0) line = '「つぎにやる」から始めよう。'
  else line = `あと${formatHours(target - worked)}だよ。`

  return (
    <section aria-label="今日のぶん" className="flex items-center gap-4 px-2">
      <Chara mood={mood} size={64} />
      <div className="min-w-0 flex-1">
        {showBar && (
          <>
            <p className="flex items-baseline justify-between gap-2 text-sm text-ink-muted">
              <span className="font-bold text-ink">今日のぶん</span>
              <span className="tabular-nums">
                <b className="text-base text-ink">{formatHours(worked)}</b> / {formatHours(target)}
              </span>
            </p>
            <div
              className="mt-2 h-3 overflow-hidden rounded-full bg-primary-soft"
              role="progressbar"
              aria-label="今日のぶんの進み具合"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(ratio * 100)}
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
                style={{ width: `${ratio * 100}%` }}
              />
            </div>
          </>
        )}
        <p className={`text-sm text-ink ${showBar ? 'mt-2' : ''}`}>
          <Phrase text={line} />
        </p>
        {friends}
      </div>
    </section>
  )
}

/**
 * つぎにやるのカルーセル。カードを横に並べ、指でなぞると1枚ずつ止まる（scroll-snap）。
 * 2枚以上のときは、となりのカードが少しのぞくように幅を 85% にし、画面の端まで広げる。
 * 下の点で、いま何枚目かを出す
 */
function NextCarousel({
  items,
  rankOf,
  onOpen,
  onAdvance,
  onComplete,
}: {
  items: Analysed[]
  rankOf: (a: Analysed) => number
  onOpen: (id: string) => void
  onAdvance: (a: Analysed) => void
  onComplete: (id: string) => void
}) {
  const [index, setIndex] = useState(0)
  const many = items.length > 1
  const current = Math.min(index, items.length - 1)
  // 今のカードの高さ。となりのカードをこの高さで切り、カードの下に空きができないようにする
  // （カードは中身の高さのまま。一番高いカードに合わせて伸ばすと、カードの中に空きができる）
  const cards = useRef<(HTMLDivElement | null)[]>([])
  const [height, setHeight] = useState<number>()
  useEffect(() => {
    const el = cards.current[current]
    if (!el) return
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [current, items.length])

  const onScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    const card = el.firstElementChild as HTMLElement | null
    if (!card) return
    // カード1枚ぶん（幅＋すき間 12px）で割って、いちばん近いカードを今の1枚とする
    setIndex(Math.round(el.scrollLeft / (card.offsetWidth + 12)))
  }

  return (
    <>
      <div
        onScroll={onScroll}
        aria-roledescription="カルーセル"
        aria-label="つぎにやる課題"
        className={`ui-no-scrollbar flex items-start snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain ${
          many
            ? '-mx-[max(16px,env(safe-area-inset-left))] scroll-px-[max(16px,env(safe-area-inset-left))] px-[max(16px,env(safe-area-inset-left))] wide:mx-0 wide:scroll-px-0 wide:px-0'
            : ''
        } -my-2 py-2`}
      >
        {items.map((a, i) => (
          <div
            key={a.task.id}
            role="group"
            aria-roledescription="カード"
            aria-label={`${i + 1}枚目 / ${items.length}枚`}
            ref={(el) => {
              cards.current[i] = el
            }}
            className={`shrink-0 snap-start ${many ? 'w-[85%]' : 'w-full'}`}
          >
            <NextCard
              a={a}
              rank={rankOf(a)}
              maxHeight={i === current ? undefined : height}
              onOpen={() => onOpen(a.task.id)}
              onAdvance={() => onAdvance(a)}
              onComplete={() => onComplete(a.task.id)}
            />
          </div>
        ))}
      </div>
      {many && (
        <div aria-hidden className="flex justify-center gap-2 pt-1">
          {items.map((a, i) => (
            <span
              key={a.task.id}
              className={`h-2 rounded-full transition-all duration-300 ${
                i === current ? 'w-4 bg-ink' : 'w-2 bg-line-strong'
              }`}
            />
          ))}
        </div>
      )}
    </>
  )
}

/** 空いたところに出すキャラクターとひとこと */
/** 小見出し。せっていの Group の小見出しと同じく、白い面の中の文字にそろえて 16px 内側に置く */
const label = 'px-4 text-xs font-bold tracking-wide text-ink-muted'

/**
 * ホーム。今日やることだけ（つぎにやる1件・今日のプラン・ほかの急ぎ）。
 * 開いて3秒で「次に何をやるか」がわかるように、上から順に読めば済む形にする。
 */
export function HomeScreen({
  date,
  dayNote,
  analysed,
  hasDone,
  view,
  plan,
  redCount,
  blackCount,
  shortage,
  worked,
  friends,
  onOpenFriends,
  study,
  onOpenStudy,
  classes,
  timetable,
  onSetClass,
  onSetProgress,
  onComplete,
  onEdit,
  onRemove,
  onAdd,
}: Props) {
  // くわしいページを開いている課題（null なら一覧）
  const { page: openId, dir, go: setOpenId, back, isTop } = usePageNav<string | null>(null)
  const { next, urgent } = view
  // キャラクターの横の一言（暗記のお知らせ・フレンドの様子）。縦に並べる
  const studyLine = study ? <StudyLine nudge={study} onOpen={onOpenStudy} /> : null
  const friendsLine =
    studyLine || friends ? (
      <div className="flex flex-col items-start">
        {studyLine}
        {friends && <FriendsLine summary={friends} onOpen={onOpenFriends} />}
      </div>
    ) : null
  // 今日の時間割の行から開く、コマを変えるシート
  const [slotTarget, setSlotTarget] = useState<SlotTarget | null>(null)

  return (
    <>
      <PageStack pageKey={openId ?? 'list'} dir={dir} isTop={isTop} onBack={back}>
        {openId ? (
          <TaskDetailPage
            analysed={analysed}
            id={openId}
            backLabel="ホームにもどる"
            onBack={back}
            onSetProgress={onSetProgress}
            onComplete={onComplete}
            onEdit={onEdit}
            onRemove={onRemove}
          />
        ) : (
          <ScreenLayout title={date} note={dayNote} onAdd={onAdd} width="wide">
            {/* ホームの文は、文節の切れ目でだけ折り返す（Phrase）。
                iPad の横・PC では2列：左に今日のぶん・つぎにやる、右に今日のプラン・ほかの急ぎ */}
            <div className="ui-text flex flex-col gap-4 desk:grid desk:grid-cols-2 desk:items-start desk:gap-6">
              <div className="flex min-w-0 flex-col gap-4">
                {analysed.length > 0 && (
                  <TodayHeader
                    progress={todayProgress(worked, plan)}
                    hours={plan.hours}
                    urgent={redCount + blackCount > 0}
                    friends={friendsLine}
                  />
                )}

                <OverloadWarning a={shortage} onOpen={setOpenId} />

                {analysed.length === 0 ? (
                  <>
                    {hasDone ? (
                      <Empty
                        mood="happy"
                        lines={['課題はぜんぶ片づいたよ。', '新しい課題は右下の＋から追加してね。']}
                      />
                    ) : (
                      <Empty
                        mood="normal"
                        lines={['まだ課題がないよ。', '右下の＋から追加してね。']}
                      />
                    )}
                    {friendsLine && <div className="px-2">{friendsLine}</div>}
                  </>
                ) : next.length > 0 ? (
                  <motion.section
                    aria-labelledby="next-heading"
                    className="flex flex-col gap-2"
                    {...enter(0)}
                  >
                    <h2
                      id="next-heading"
                      className={`${label} flex items-baseline justify-between`}
                    >
                      つぎにやる
                      {next.length > 1 && <span className="tabular-nums">{next.length}件</span>}
                    </h2>
                    <NextCarousel
                      items={next}
                      rankOf={(a) => analysed.indexOf(a) + 1}
                      onOpen={setOpenId}
                      onAdvance={(a) =>
                        onSetProgress(a.task.id, Math.min(100, a.task.progress + PROGRESS_STEP))
                      }
                      onComplete={onComplete}
                    />
                  </motion.section>
                ) : null}
              </div>

              <div className="flex min-w-0 flex-col gap-4">
                {classes.length > 0 && (
                  <motion.div {...enter(0.04)}>
                    <TodayClasses
                      classes={classes}
                      onEdit={(c) => setSlotTarget({ weekday: c.weekday, period: c.period })}
                    />
                  </motion.div>
                )}

                {analysed.length > 0 && (
                  <motion.div {...enter(0.08)}>
                    <TodayPlan plan={plan} />
                  </motion.div>
                )}

                {urgent.length > 0 && (
                  <Group label="ほかの急ぎ">
                    {urgent.map((a) => (
                      <TaskRow
                        key={a.task.id}
                        a={a}
                        rank={analysed.indexOf(a) + 1}
                        onOpen={() => setOpenId(a.task.id)}
                      />
                    ))}
                  </Group>
                )}
              </div>
            </div>
          </ScreenLayout>
        )}
      </PageStack>
      <ClassSheet
        target={slotTarget}
        timetable={timetable}
        onSetClass={onSetClass}
        onClose={() => setSlotTarget(null)}
      />
    </>
  )
}
