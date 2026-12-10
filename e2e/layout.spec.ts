import type { Page } from '@playwright/test'
import { PC, expect, test } from './fixtures.js'

/** スマホの大きさ：iPhone SE・iPhone 15・いちばん狭い 360px */
const PHONES = [
  { name: 'SE', width: 375, height: 667 },
  { name: '15', width: 393, height: 852 },
  { name: '360', width: 360, height: 740 },
]
const TABS = ['ホーム', '課題', 'カレンダー', '暗記'] as const

/** ページ全体が動かない（縦も横もスクロールしない）こと */
async function expectNoPageScroll(page: Page) {
  const [sh, sw, ih, iw] = await page.evaluate(() => [
    document.documentElement.scrollHeight,
    document.documentElement.scrollWidth,
    window.innerHeight,
    window.innerWidth,
  ])
  expect(sh, '縦にスクロールしない').toBe(ih)
  expect(sw, '横にスクロールしない').toBe(iw)
}

for (const phone of PHONES) {
  test(`どのタブもページ全体が動かない（${phone.name}）`, async ({ page }) => {
    await page.setViewportSize({ width: phone.width, height: phone.height })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    for (const tab of TABS) {
      await page.getByRole('button', { name: tab, exact: true }).last().tap()
      await page.waitForTimeout(400)
      await expectNoPageScroll(page)
      // どの画面でも、右上の歯車からせっていが開き、「‹」で元の画面に戻る
      await page.getByRole('button', { name: 'せってい', exact: true }).tap()
      await expect(page.getByRole('heading', { level: 1, name: 'せってい' })).toBeVisible()
      await page.waitForTimeout(400)
      await expectNoPageScroll(page)
      await page.getByRole('button', { name: 'もどる' }).tap()
      await expect(page.getByRole('heading', { level: 1, name: 'せってい' })).toHaveCount(0)
    }
  })
}

test('PC の幅では左にメニューが出て、横にスクロールしない', async ({ browser }) => {
  const page = await browser.newPage(PC)
  await page.goto('/')
  await expect(page.getByRole('button', { name: '課題を追加する' }).first()).toBeVisible()
  for (const tab of [...TABS, 'せってい']) {
    await page.getByRole('button', { name: tab, exact: true }).first().click()
    await page.waitForTimeout(400)
    await expectNoPageScroll(page)
  }
  await expect(page.getByRole('heading', { level: 1, name: 'せってい' })).toBeVisible()
  await page.close()
})

/** iPad：縦（mini・ふつう）は細い左のメニュー、横は名前つきの左のメニューと2列 */
const TABLETS = [
  { name: 'iPad mini 縦', width: 744, height: 1133 },
  { name: 'iPad 縦', width: 820, height: 1180 },
  { name: 'iPad 横', width: 1180, height: 820 },
]

for (const tablet of TABLETS) {
  test(`${tablet.name}では左にメニューが出て、どのタブもページ全体が動かない`, async ({
    browser,
  }) => {
    const page = await browser.newPage({
      ...PC,
      viewport: { width: tablet.width, height: tablet.height },
      hasTouch: true,
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // 下のタブは出ない（メニューは左だけ）
    await expect(page.getByRole('navigation', { name: 'メニュー' })).toHaveCount(1)
    for (const tab of [...TABS, 'せってい']) {
      await page.getByRole('button', { name: tab, exact: true }).first().click()
      await page.waitForTimeout(400)
      await expectNoPageScroll(page)
    }
    await expect(page.getByRole('heading', { level: 1, name: 'せってい' })).toBeVisible()
    await page.close()
  })
}
