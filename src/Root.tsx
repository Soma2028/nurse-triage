import { useState, type ReactNode } from 'react'
import { InstallPage } from './components/InstallPage'
import { InvitePage } from './components/InvitePage'
import type { InstallTarget } from './install'
import { takeInviteFromUrl } from './social/invite'

/**
 * 招待の専用ページか、ホーム画面に追加の案内か、いつものアプリか。
 * inviteCode があれば専用ページを出し、「このブラウザで申請する」を押したらアプリ（招待のシートつき）へ。
 * スマホのブラウザで開いたら（install）、アプリの代わりにホーム画面に追加の案内だけを出す
 */
export function Root({
  inviteCode: initial,
  install,
  app,
}: {
  inviteCode: string | null
  install: InstallTarget | null
  app: ReactNode
}) {
  const [inviteCode, setInviteCode] = useState(initial)
  if (inviteCode) {
    return (
      <InvitePage
        code={inviteCode}
        // スマホのブラウザではアプリを使えないので、PC のときだけ「このブラウザで申請する」を出す
        onUseHere={
          install
            ? null
            : () => {
                takeInviteFromUrl()
                setInviteCode(null)
              }
        }
      />
    )
  }
  if (install) return <InstallPage target={install} />
  return app
}
