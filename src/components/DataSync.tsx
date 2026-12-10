import { useAuth } from '../auth/session'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { authedCall } from '../social/api'
import { useStore } from '../store/context'
import { reducer, type Action } from '../store/reducer'
import type { Persisted } from '../store/storage'
import {
  dataOf,
  hashData,
  pushLocal,
  readMeta,
  saveSynced,
  syncOnce,
  type SyncIO,
} from '../sync/cloudData'
import { Sheet } from './Sheet'

/** 続けて課題を変えたときは、まとめて1回送る */
const PUSH_DEBOUNCE_MS = 2000
/** アプリに戻ってきたとき、前に読んでからこれだけたっていれば読み直す */
const PULL_INTERVAL_MS = 15_000

const primaryBtn =
  'flex min-h-14 flex-col items-center justify-center rounded-full bg-primary px-4 text-on-primary transition hover:bg-primary-strong'
const plainBtn =
  'flex min-h-14 flex-col items-center justify-center rounded-full border border-line bg-surface px-4 text-ink transition hover:bg-paper'

const counts = (d: Persisted) => `課題 ${d.tasks.length}件・完了 ${d.done.length}件`

/**
 * ログインしている人の課題・予定・せっていを /api/data に保存し、別の端末で変えた分を読む。
 * 変えたら2秒まとめて送る。開いたとき・ログインしたとき・アプリに戻ってきたときに読む。
 * この端末とサーバーのどちらも変わっていたら、前にそろえた分と見くらべて合わせる（merge.ts）。
 * 合わせられないとき（初めてそろえる・前の分を覚えていない）は、どっちを使うかシートでたずねる。
 * SocialSync の中に置く
 */
export function DataSync() {
  const { isSignedIn, userId } = useAuth()
  const { state, dispatch } = useStore()
  const { tasks, done, settings, schedule, today, timetable, decks } = state
  const data = useMemo(
    () => dataOf({ tasks, done, settings, schedule, today, timetable, decks, undo: null }),
    [tasks, done, settings, schedule, today, timetable, decks],
  )
  const hash = useMemo(() => hashData(data), [data])
  const [conflict, setConflict] = useState<{ server: Persisted; rev: number } | null>(null)
  /** 大きすぎてサーバーに置けなかった。開いている間に1回だけ知らせる */
  const [tooLarge, setTooLarge] = useState(false)
  const tooLargeShown = useRef(false)

  // 非同期の処理から、いまの値を読むため
  const latest = useRef({ state, data, hash })
  useEffect(() => {
    latest.current = { state, data, hash }
  })
  const busy = useRef(false)
  const again = useRef(false)
  /** たずねるシートを「あとで」で閉じた：次にアプリに戻ってくるまで、たずね直さない */
  const snoozed = useRef(false)
  const lastPull = useRef(0)

  /** この端末の分を置き換える。置き換えたあとのデータを返す（古い印を消すので、渡したものと同じとは限らない） */
  const apply = useCallback(
    (d: Persisted): Persisted => {
      const action: Action = { type: 'replaceAll', data: d, now: Date.now() }
      dispatch(action)
      const next = reducer(latest.current.state, action)
      const nextData = dataOf(next)
      latest.current = { state: next, data: nextData, hash: hashData(nextData) }
      return nextData
    },
    [dispatch],
  )

  /** サーバーの分を使う */
  const adopt = useCallback(
    (server: Persisted, rev: number, who: string) => saveSynced(who, rev, apply(server)),
    [apply],
  )

  const io = useMemo((): SyncIO | null => {
    if (!isSignedIn || !userId) return null
    return {
      userId,
      call: (method, body) => authedCall(method, '/api/data', body),
      local: () => latest.current,
      adopt: (server, rev) => adopt(server, rev, userId),
      ask: (server, rev) => setConflict({ server, rev }),
      apply,
      tooLarge: () => {
        if (tooLargeShown.current) return
        tooLargeShown.current = true
        setTooLarge(true)
      },
    }
  }, [isSignedIn, userId, adopt, apply])

  const sync = useCallback(async () => {
    if (!io || snoozed.current) return
    // 読んでいる間にまた呼ばれたら、終わってからもう一度読む
    if (busy.current) {
      again.current = true
      return
    }
    busy.current = true
    try {
      do {
        again.current = false
        lastPull.current = Date.now()
        await syncOnce(io)
      } while (again.current && !snoozed.current)
    } finally {
      busy.current = false
    }
  }, [io])

  // ログインしたとき・開いたとき
  useEffect(() => {
    snoozed.current = false
    void sync()
  }, [sync])

  // 変えたら2秒まとめて送る（読み直してから置く）。たずねている間は送らない
  useEffect(() => {
    if (!isSignedIn || !userId || conflict) return
    const synced = () => {
      const meta = readMeta()
      return meta?.userId === userId && meta.hash === hash
    }
    if (synced()) return
    const timer = window.setTimeout(() => !synced() && void sync(), PUSH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [isSignedIn, userId, hash, conflict, sync])

  // アプリに戻ってきたとき・電波が戻ったとき
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      snoozed.current = false
      if (Date.now() - lastPull.current < PULL_INTERVAL_MS) return
      void sync()
    }
    const onOnline = () => void sync()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [sync])

  const useServer = () => {
    if (!conflict || !userId) return
    adopt(conflict.server, conflict.rev, userId)
    setConflict(null)
  }
  const useLocal = async () => {
    if (!conflict || !io) return
    const { rev } = conflict
    setConflict(null)
    // 置けなければ（その間に別の端末が置いた）、読み直してまたたずねる
    if ((await pushLocal(io, rev)) === false) void sync()
  }
  const later = () => {
    snoozed.current = true
    setConflict(null)
  }

  return (
    <>
      <Sheet open={tooLarge} title="保存できていないよ" onClose={() => setTooLarge(false)}>
        <div className="ui-text flex flex-col gap-4">
          <p className="text-sm leading-6 text-ink">
            一問一答や完了した課題がふえて、保存できる量をこえたよ。
            <br />
            この端末には残っているよ。
            <br />
            使わない科目や問題を消すと、また保存できるよ。
          </p>
          <button type="button" onClick={() => setTooLarge(false)} className={primaryBtn}>
            <span className="text-base font-bold">わかった</span>
          </button>
        </div>
      </Sheet>
      <Sheet open={conflict !== null} title="どっちの課題を使う？" onClose={later}>
        {conflict && (
          <div className="ui-text flex flex-col gap-4">
            <p className="text-sm leading-6 text-ink">
              この端末と、保存してある課題がちがうよ。
              <br />
              使わなかったほうは消えるよ。
            </p>
            <button type="button" onClick={useServer} className={primaryBtn}>
              <span className="text-base font-bold">保存してある課題</span>
              <span className="text-xs">{counts(conflict.server)}</span>
            </button>
            <button type="button" onClick={useLocal} className={plainBtn}>
              <span className="text-base font-bold">この端末の課題</span>
              <span className="text-xs text-ink-muted">{counts(data)}</span>
            </button>
            <button
              type="button"
              onClick={later}
              className="min-h-11 self-center rounded-full px-4 text-sm font-bold text-primary-ink transition hover:bg-primary-soft"
            >
              あとで決める
            </button>
          </div>
        )}
      </Sheet>
    </>
  )
}
