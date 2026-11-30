/**
 * スマホのブラウザ（Safari・Chrome・LINE の中など）で開いたとき、アプリの代わりに
 * 「ホーム画面に追加」の案内（InstallPage）を出すかどうか。ホーム画面から開いたとき・PC では出さない。
 */

/** どの案内を出すか。null は出さない */
export type InstallTarget = 'ios' | 'android' | 'inapp'

/** 「ブラウザのまま使う」を選んだ（このブラウザでは、もう案内を出さない） */
const BROWSER_OK_KEY = 'nurse-triage-browser'

export interface InstallEnv {
  userAgent: string
  /** iPad は Mac と同じ userAgent なので、指で操作できるかで見分ける */
  maxTouchPoints: number
  /** ホーム画面から開いた */
  standalone: boolean
}

/** LINE・Instagram・Facebook などのアプリの中のブラウザ（ホーム画面に追加できない） */
const IN_APP = /\bLine\/|Instagram|FBAN|FBAV|FB_IAB|MicroMessenger/i

export function installTarget({
  userAgent,
  maxTouchPoints,
  standalone,
}: InstallEnv): InstallTarget | null {
  if (standalone) return null
  const ios =
    /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  const android = /Android/.test(userAgent)
  if (!ios && !android) return null // PC はブラウザのまま使う
  if (IN_APP.test(userAgent)) return 'inapp'
  return ios ? 'ios' : 'android'
}

/** LINE の中のブラウザなら、このアドレスで開き直すと Safari・Chrome で開く */
export const isLine = (userAgent: string) => /\bLine\//.test(userAgent)

export function browserOk(): boolean {
  try {
    return localStorage.getItem(BROWSER_OK_KEY) === '1'
  } catch {
    return false
  }
}

export function markBrowserOk(): void {
  try {
    localStorage.setItem(BROWSER_OK_KEY, '1')
  } catch {
    // 覚えられなくても、この起動の間は案内を出さない
  }
}
