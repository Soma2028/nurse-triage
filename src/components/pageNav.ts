import { useCallback, useState } from 'react'

/**
 * 一覧（top）と、そこから開くページの切り替え。せってい・ホーム・課題で共通。
 * dir は進むとき 1、戻るとき -1（PageStack のすべり込む向き）
 */
export function usePageNav<T>(top: T, initial: T = top) {
  const [page, setPage] = useState<T>(initial)
  const [dir, setDir] = useState(1)
  const go = useCallback((p: T) => {
    setDir(1)
    setPage(p)
  }, [])
  const back = useCallback(() => {
    setDir(-1)
    setPage(top)
  }, [top])
  /** top ではないページへ戻る（テストから科目のページへ、など） */
  const backTo = useCallback((p: T) => {
    setDir(-1)
    setPage(p)
  }, [])
  return { page, dir, go, back, backTo, isTop: page === top }
}
