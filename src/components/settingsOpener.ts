import { createContext, useContext } from 'react'

/**
 * 見出しの右上の歯車から、せっていを開く関数。App が渡す。
 * せっていの中・はじめの画面などアプリの外では null（歯車を出さない）
 */
export const SettingsOpener = createContext<(() => void) | null>(null)

export const useSettingsOpener = () => useContext(SettingsOpener)
