import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { StoreContext } from './context'
import { dataOf, hashData, markPristine } from '../sync/cloudData'
import { initState, reducer } from './reducer'
import { load, save } from './storage'

const TICK_MS = 30_000

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => {
    const persisted = load()
    const s = initState(Date.now(), persisted)
    // サンプルの課題で始めたときは指紋を覚えておく（ログインしたとき、何も変えていなければ保存してある課題を使う）
    if (!persisted) markPristine(hashData(dataOf(s)))
    return s
  })
  const [now, setNow] = useState(() => Date.now())

  // 「あと○時間」や判定が古くならないよう、定期的と画面に戻ったときに時刻を更新
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const id = window.setInterval(tick, TICK_MS)
    const onVisible = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const { tasks, done, settings, schedule, today, timetable } = state
  useEffect(() => {
    save({ tasks, done, settings, schedule, today, timetable })
  }, [tasks, done, settings, schedule, today, timetable])

  const value = useMemo(() => ({ state, dispatch, now }), [state, now])
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}
