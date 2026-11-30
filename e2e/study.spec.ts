import { expect, test } from './fixtures.js'

test('一問一答：科目と問題を作って、テストすると「おぼえた」が増える', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '暗記', exact: true }).last().tap()
  await expect(page.getByRole('heading', { level: 1, name: '暗記' })).toBeVisible()
  await expect(page.getByText('まだ問題がないよ。')).toBeVisible()

  // 新しい科目を作りながら、1問目を足す
  await page.getByRole('button', { name: '問題を追加する' }).tap()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('新しい科目の名前').fill('呼吸')
  await dialog.getByLabel('問題', { exact: true }).fill('成人の正常な呼吸数は？')
  await dialog.getByLabel('答え').fill('12〜20回/分')
  await dialog.getByRole('button', { name: '追加する' }).tap()
  await expect(dialog).toBeHidden()

  // 2問目は、いまの科目にそのまま足す
  await page.getByRole('button', { name: '問題を追加する' }).tap()
  await dialog.getByLabel('問題', { exact: true }).fill('SpO2 の基準値は？')
  await dialog.getByLabel('答え').fill('96〜99%')
  await dialog.getByRole('button', { name: '追加する' }).tap()
  await expect(dialog).toBeHidden()

  // 科目の一覧に 0/2
  await page.getByRole('button', { name: /呼吸/ }).tap()
  await expect(page.getByRole('heading', { level: 1, name: '呼吸' })).toBeVisible()
  await expect(page.getByText('おぼえた 0/2')).toBeVisible()

  // テスト：1問目は「まだ」、もう一度出てきたら「おぼえた」
  await page.getByRole('button', { name: 'テストする' }).tap()
  await expect(page.getByText('のこり 2問')).toBeVisible()
  await page.getByRole('button', { name: '答えを見る' }).tap()
  await page.getByRole('button', { name: 'まだ', exact: true }).tap()
  await expect(page.getByText('のこり 2問')).toBeVisible()
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: '答えを見る' }).tap()
    await page.getByRole('button', { name: 'おぼえた', exact: true }).tap()
  }
  await expect(page.getByText('2問ぜんぶ終わったよ')).toBeVisible()
  await expect(page.getByText('1回目でおぼえたのは 1問')).toBeVisible()

  // 科目のページに戻ると 2/2
  await page.getByRole('button', { name: 'もどる', exact: true }).tap()
  await expect(page.getByText('おぼえた 2/2')).toBeVisible()

  // 開き直しても残っている
  await page.reload()
  await page.getByRole('button', { name: '暗記', exact: true }).last().tap()
  await expect(page.getByRole('button', { name: /呼吸.*2\/2/ })).toBeVisible()
})
