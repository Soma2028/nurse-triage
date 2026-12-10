import {
  BookOpenCheck,
  CalendarDays,
  House,
  ListChecks,
  Plus,
  Settings2,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'

export type Screen = 'home' | 'tasks' | 'schedule' | 'study'

const NAV_ITEMS: { key: Screen; label: string; icon: LucideIcon }[] = [
  { key: 'home', label: 'ホーム', icon: House },
  { key: 'tasks', label: '課題', icon: ListChecks },
  { key: 'schedule', label: 'カレンダー', icon: CalendarDays },
  { key: 'study', label: '暗記', icon: BookOpenCheck },
]

interface NavProps {
  current: Screen
  onNavigate: (s: Screen) => void
}

/** スマホの下のタブ。画面の一番下に置き、iPhone の safe-area の分だけ下をあける（744px 以上では左のメニュー） */
export function BottomNav({ current, onNavigate }: NavProps) {
  return (
    <nav
      aria-label="メニュー"
      className="shrink-0 border-t border-line bg-surface pt-1 pr-[env(safe-area-inset-right)] pb-[max(8px,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] wide:hidden"
    >
      <div
        className="mx-auto grid max-w-xl"
        style={{ gridTemplateColumns: `repeat(${NAV_ITEMS.length}, minmax(0, 1fr))` }}
      >
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const active = current === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => onNavigate(key)}
              aria-current={active ? 'page' : undefined}
              className={`flex h-12 min-w-0 flex-col items-center justify-center gap-1 text-xs font-bold transition ${
                active ? 'text-primary-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Icon aria-hidden className="size-6" strokeWidth={active ? 2.25 : 1.75} />
              {label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}

/**
 * iPad・PC の左に常に出すメニュー。下に「課題を追加する」、いちばん下に「せってい」。
 * iPad の縦（744〜1099px）はアイコンの下に小さく名前を置く細い形、1100px からは名前を横に並べる形
 */
export function DesktopNav({
  current,
  onNavigate,
  onAdd,
  settingsOpen,
  onOpenSettings,
  footer,
}: NavProps & {
  onAdd: () => void
  settingsOpen: boolean
  onOpenSettings: () => void
  footer?: ReactNode
}) {
  /** メニューの1行。細い形はアイコンの下に名前、広い形は横に名前 */
  const item = (active: boolean) =>
    `flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl text-xs font-bold transition desk:h-11 desk:min-h-0 desk:flex-row desk:justify-start desk:gap-3 desk:px-3 desk:text-left desk:text-sm ${
      active ? 'bg-primary-soft text-primary-ink' : 'text-ink-muted hover:bg-paper hover:text-ink'
    }`
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-24 flex-col border-r border-line bg-surface px-2 pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] wide:flex desk:w-60 desk:px-4">
      <p className="hidden px-3 text-base font-bold desk:block">看護課題トリアージ</p>

      <nav aria-label="メニュー" className="flex flex-col gap-1 desk:mt-8">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const active = !settingsOpen && current === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => onNavigate(key)}
              aria-current={active ? 'page' : undefined}
              className={item(active)}
            >
              <Icon aria-hidden className="size-6 desk:size-5" strokeWidth={active ? 2.25 : 1.75} />
              {label}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto flex flex-col items-center gap-3 desk:items-stretch">
        {footer}
        <button
          type="button"
          onClick={onAdd}
          aria-label="課題を追加する"
          className="flex size-14 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-on-primary shadow-sm transition hover:bg-primary-strong desk:size-auto desk:min-h-12"
        >
          <Plus aria-hidden className="size-6 desk:size-4" strokeWidth={2.5} />
          <span className="hidden desk:inline">課題を追加する</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-current={settingsOpen ? 'page' : undefined}
          className={`${item(settingsOpen)} w-full`}
        >
          <Settings2
            aria-hidden
            className="size-6 desk:size-5"
            strokeWidth={settingsOpen ? 2.25 : 1.75}
          />
          せってい
        </button>
      </div>
    </aside>
  )
}
