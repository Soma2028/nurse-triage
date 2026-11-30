import { isLine, type InstallTarget } from '../install'
import { Chara } from './Chara'
import { Phrase } from './Phrase'
import { ScreenLayout } from './ScreenLayout'
import { Steps } from './Steps'

const STEPS: Record<InstallTarget, { title: string; steps: string[] }> = {
  ios: {
    title: 'Safari で追加する',
    steps: [
      '画面の下の「…」か、共有のボタンを押す',
      '「共有」から「ホーム画面に追加」を選ぶ',
      '右上の「追加」を押す',
      'ホーム画面の「看護トリアージ」から開く',
    ],
  },
  android: {
    title: 'Chrome で追加する',
    steps: [
      '右上の「︙」を押す',
      '「ホーム画面に追加」か「アプリをインストール」を選ぶ',
      'ホーム画面の「看護トリアージ」から開く',
    ],
  },
  inapp: {
    title: 'ブラウザで開き直す',
    steps: [
      'メニューから「ブラウザで開く」か「Safari で開く」を選ぶ',
      '開いたブラウザで、ホーム画面に追加する',
      'ホーム画面の「看護トリアージ」から開く',
    ],
  },
}

const primaryBtn =
  'flex min-h-12 w-full items-center justify-center rounded-full bg-primary text-base font-bold text-on-primary transition hover:bg-primary-strong'

/**
 * スマホのブラウザで開いたときに、アプリの代わりに出す「ホーム画面に追加」の案内。
 * ホーム画面から開くと、はじめの画面（WelcomePage）から始まる。onUseHere で、このブラウザのまま使う
 */
export function InstallPage({
  target,
  onUseHere,
}: {
  target: InstallTarget
  onUseHere: () => void
}) {
  const { title, steps } = STEPS[target]
  const line = target === 'inapp' && isLine(navigator.userAgent)

  return (
    <div className="h-full">
      <ScreenLayout title="ようこそ">
        <div className="ui-text flex flex-col gap-6 pt-4">
          <div className="flex flex-col items-center gap-4 text-center">
            <Chara mood="happy" size={120} />
            <div>
              <p className="text-title font-bold text-ink">ホーム画面に追加してね</p>
              <p className="mt-2 text-sm leading-6 text-ink">
                <Phrase text="アプリのように全画面で使えて、締切の通知も届くよ。" />
              </p>
            </div>
          </div>

          {line && (
            // LINE は、アドレスに openExternalBrowser=1 を付けると Safari・Chrome で開く
            <a href="/?openExternalBrowser=1" className={primaryBtn}>
              {/Android/.test(navigator.userAgent) ? 'Chrome で開く' : 'Safari で開く'}
            </a>
          )}

          <Steps title={title} steps={steps} />

          <button
            type="button"
            onClick={onUseHere}
            className="min-h-11 self-center rounded-full px-4 text-sm font-bold text-primary-ink transition hover:bg-primary-soft"
          >
            ブラウザのまま使う
          </button>
        </div>
      </ScreenLayout>
    </div>
  )
}
