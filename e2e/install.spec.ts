import { expect, test } from '@playwright/test'

// スマホのブラウザで初めて開いたときの状態（何も保存されていない）
test.use({ storageState: { cookies: [], origins: [] } })

const heading = (page: import('@playwright/test').Page) => page.getByText('ホーム画面に追加してね')

test('スマホのブラウザで開くと、ホーム画面に追加の案内が出る。ブラウザのまま使うこともできる', async ({
  page,
}) => {
  await page.goto('/')
  await expect(heading(page)).toBeVisible()
  await expect(page.getByText('「共有」から「ホーム画面に追加」を選ぶ')).toBeVisible()
  // アプリのタブは出さない
  await expect(page.getByRole('button', { name: 'ゲストではじめる' })).toHaveCount(0)

  // ページ全体が動かない
  const [sh, sw, ih, iw] = await page.evaluate(() => [
    document.documentElement.scrollHeight,
    document.documentElement.scrollWidth,
    window.innerHeight,
    window.innerWidth,
  ])
  expect(sh).toBe(ih)
  expect(sw).toBe(iw)

  // ブラウザのまま使う → はじめの画面。次に開いたときは、もう案内を出さない
  await page.getByRole('button', { name: 'ブラウザのまま使う' }).tap()
  await expect(page.getByRole('button', { name: 'ゲストではじめる' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(heading(page)).toHaveCount(0)
})

test('ホーム画面から開いたときは、案内を出さずにはじめの画面', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true })
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'ゲストではじめる' })).toBeVisible()
  await expect(heading(page)).toHaveCount(0)
})

test('SE の大きさでも、ページ全体が動かない', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('/')
  await expect(heading(page)).toBeVisible()
  const [sh, ih] = await page.evaluate(() => [
    document.documentElement.scrollHeight,
    window.innerHeight,
  ])
  expect(sh).toBe(ih)
})
