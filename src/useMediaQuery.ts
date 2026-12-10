import { useSyncExternalStore } from 'react'

/** 画面の幅などの条件（CSS のメディアクエリ）に合っているか。変わったら描き直す */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia?.(query)
      mq?.addEventListener('change', onChange)
      return () => mq?.removeEventListener('change', onChange)
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  )
}

/** iPad の横・PC（index.css の desk と同じ 1100px から）。課題の一覧とくわしいページを横に並べる */
export const DESK_QUERY = '(min-width: 1100px)'
