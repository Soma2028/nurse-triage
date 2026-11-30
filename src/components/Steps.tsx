import { Phrase } from './Phrase'

const label = 'px-4 text-xs font-bold tracking-wide text-ink-muted'

/** 手順の番号つきの一覧（白い面の中に1行ずつ） */
export function Steps({ title, steps }: { title: string; steps: string[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className={label}>{title}</h2>
      <ol className="ui-card divide-y divide-line overflow-hidden rounded-2xl">
        {steps.map((s, i) => (
          <li
            key={s}
            className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm leading-6 text-ink"
          >
            <span
              aria-hidden
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-ink tabular-nums"
            >
              {i + 1}
            </span>
            <span className="min-w-0">
              <Phrase text={s} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
