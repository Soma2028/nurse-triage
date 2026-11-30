import { useState, type ReactNode } from 'react'
import { InstallPage } from './components/InstallPage'
import { InvitePage } from './components/InvitePage'
import { markBrowserOk, type InstallTarget } from './install'
import { takeInviteFromUrl } from './social/invite'

/**
 * 招待の専用ページか、ホーム画面に追加の案内か、いつものアプリか。
 * inviteCode があれば専用ページを出し、「このブラウザで申請する」を押したらアプリ（招待のシートつき）へ。
 * スマホのブラウザで開いたら（install）、ホーム画面に追加の案内を出し、「ブラウザのまま使う」でアプリへ
 */
export function Root({
  inviteCode: initial,
  install: initialInstall,
  app,
}: {
  inviteCode: string | null
  install: InstallTarget | null
  app: ReactNode
}) {
  const [inviteCode, setInviteCode] = useState(initial)
  const [install, setInstall] = useState(initialInstall)
  if (inviteCode) {
    return (
      <InvitePage
        code={inviteCode}
        onUseHere={() => {
          takeInviteFromUrl()
          setInviteCode(null)
        }}
      />
    )
  }
  if (install) {
    return (
      <InstallPage
        target={install}
        onUseHere={() => {
          markBrowserOk()
          setInstall(null)
        }}
      />
    )
  }
  return app
}
