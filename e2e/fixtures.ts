import { test as base } from '@playwright/test'

export { expect } from '@playwright/test'

/**
 * ホーム画面から開いたときと同じにする（スマホのブラウザで開くと、アプリの代わりに
 * 「ホーム画面に追加してね」の案内が出るため）。案内そのものは e2e/install.spec.ts で確かめる
 */
export const test = base.extend({
  context: async ({ context }, provide) => {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true })
    })
    await provide(context)
  },
})

/** PC のブラウザ（browser.newPage はプロジェクトの iPhone の設定を受け継ぐので、PC に戻す） */
export const PC = {
  viewport: { width: 1280, height: 800 },
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  isMobile: false,
  hasTouch: false,
}
