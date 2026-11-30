import { createContext, useContext } from 'react'

/**
 * ログインの機能が使えるか。パスキーでのログインは Clerk を使わないので、いつも使える（はじめは true）。
 * 引き継ぎの間の Clerk は、要る人のときだけ読み込む（MigrateFromClerk）
 */
export const SocialContext = createContext(true)

export const useSocialAvailable = () => useContext(SocialContext)
