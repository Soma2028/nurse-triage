import { expect, test, type Page } from '@playwright/test'

/**
 * パスキーでのログイン。Chromium のにせの認証器（CDP の WebAuthn）で、Face ID の代わりにする。
 * /api は手元の Postgres で動く開発サーバー（vite.config.ts の e2eApi）
 */
async function addAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
  return {
    /** iPhone をなくした：この端末のパスキーを全部消す */
    lose: () => cdp.send('WebAuthn.clearCredentials', { authenticatorId }),
  }
}

const openSettings = (page: Page) =>
  page.getByRole('button', { name: 'せってい', exact: true }).first().click()

test('パスキーでアカウントを作り、ログアウト・ログイン・復元コード・退会ができる', async ({
  page,
}) => {
  const authenticator = await addAuthenticator(page)
  await page.goto('/')
  await openSettings(page)

  // アカウントを作る → 復元コードが一度だけ出る
  await page.getByRole('button', { name: /フレンドとつながる・課題を保存/ }).click()
  const sheet = page.getByRole('dialog', { name: 'ログイン' })
  await sheet.getByRole('button', { name: 'パスキーでアカウントを作る' }).click()
  await expect(sheet.getByText('復元コード', { exact: true })).toBeVisible()
  const code = (await sheet.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/).textContent())!
  await sheet.getByRole('button', { name: '取っておいた' }).click()
  // プロフィールがまだないので、作るシートが開く（あとで作る）
  await page
    .getByRole('dialog', { name: 'プロフィールを作る' })
    .getByRole('button', { name: '閉じる' })
    .click()

  // アカウントのページ：パスキーは1つだけ（足すボタンはない）。消せない
  await page.getByRole('button', { name: /^アカウント/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'アカウント' })).toBeVisible()
  const passkeyRow = page.getByRole('button', { name: /パソコン.*作った日/ })
  await expect(passkeyRow).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'パスキーを足す' })).toHaveCount(0)
  await passkeyRow.click()
  await expect(page.getByText(/パスキーは1つだけだよ/)).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '閉じる', exact: true }).last().click()

  // ログアウト → パスキーでログイン
  await page.getByRole('button', { name: 'ログアウト' }).click()
  await page
    .getByRole('dialog', { name: 'ログアウトする？' })
    .getByRole('button', { name: 'ログアウト' })
    .click()
  await expect(page.getByRole('button', { name: /フレンドとつながる・課題を保存/ })).toBeVisible()
  await page.getByRole('button', { name: /フレンドとつながる・課題を保存/ }).click()
  await sheet.getByRole('button', { name: 'パスキーでログイン' }).click()
  await page
    .getByRole('dialog', { name: 'プロフィールを作る' })
    .getByRole('button', { name: '閉じる' })
    .click()
  await expect(page.getByRole('button', { name: /^アカウント/ })).toBeVisible()

  // 開き直しても、ログインは残る（Cookie）
  await page.reload()
  await openSettings(page)
  await expect(page.getByRole('button', { name: /^アカウント/ })).toBeVisible()

  // iPhone をなくした：ログアウトして、パスキーも消える → 復元コードで入る
  await page.getByRole('button', { name: /^アカウント/ }).click()
  await page.getByRole('button', { name: 'ログアウト' }).click()
  await page
    .getByRole('dialog', { name: 'ログアウトする？' })
    .getByRole('button', { name: 'ログアウト' })
    .click()
  await authenticator.lose()
  await page.getByRole('button', { name: /フレンドとつながる・課題を保存/ }).click()
  await sheet.getByRole('button', { name: '復元コードでログイン' }).click()
  await sheet.getByLabel('復元コード').fill(code.toLowerCase())
  await sheet.getByRole('button', { name: '入る' }).click()
  await sheet.getByRole('button', { name: '新しいパスキーを作る' }).click()
  // 前のパスキーは置きかわった。ほかの端末のログインも切る
  await expect(sheet.getByText('ほかの端末のログインを切る？')).toBeVisible()
  await sheet.getByRole('button', { name: '切る', exact: true }).click()
  // 新しい復元コード（前のとはちがう）
  const code2 = (await sheet.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/).textContent())!
  expect(code2).not.toBe(code)
  await sheet.getByRole('button', { name: '取っておいた' }).click()
  await page
    .getByRole('dialog', { name: 'プロフィールを作る' })
    .getByRole('button', { name: '閉じる' })
    .click()

  // パスキーは新しい1つだけ（なくした分は置きかわった）。古い復元コードは使えない
  await page.getByRole('button', { name: /^アカウント/ }).click()
  await expect(page.getByRole('button', { name: /パソコン.*作った日/ })).toHaveCount(1)
  const old = await page.evaluate(async (c) => {
    const r = await fetch('/api/auth?action=recover', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: c }),
    })
    return r.status
  }, code)
  expect(old).toBe(401)

  // 退会 → ログインしていない状態に戻る
  await page.getByRole('button', { name: '退会する' }).click()
  await page
    .getByRole('dialog', { name: '退会する？' })
    .getByRole('button', { name: '退会する' })
    .click()
  await expect(page.getByRole('button', { name: /フレンドとつながる・課題を保存/ })).toBeVisible()
})

test('ほかのサイトからの書き込みは断る（Origin がちがう）', async ({ request }) => {
  const r = await request.post('/api/auth?action=login-options', {
    headers: { origin: 'https://evil.example' },
    data: {},
  })
  expect(r.status()).toBe(403)
})
