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

/** 文字の入ったスライドの画像（PNG）を、ブラウザの canvas で作る */
async function slidePng(page: import('@playwright/test').Page, text: string) {
  const b64 = await page.evaluate((t) => {
    const c = document.createElement('canvas')
    c.width = 1280
    c.height = 720
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 1280, 720)
    ctx.fillStyle = '#000'
    ctx.font = '64px sans-serif'
    ctx.fillText(t, 100, 360)
    return c.toDataURL('image/png').split(',')[1]
  }, text)
  return Buffer.from(b64, 'base64')
}

test('スライド：写真を読み込み、なぞって帯を描き、押すと見える・1つ戻す', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '暗記', exact: true }).last().tap()
  await page.getByRole('radio', { name: 'スライド' }).tap()
  await expect(page.getByText('スライドはまだないよ。')).toBeVisible()

  // 写真を2枚読み込む
  await page.getByRole('button', { name: 'スライドを読み込む' }).tap()
  const files = [
    { name: '1.png', mimeType: 'image/png', buffer: await slidePng(page, '肺胞でガス交換') },
    { name: '2.png', mimeType: 'image/png', buffer: await slidePng(page, '横隔膜が下がる') },
  ]
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(files)
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('写真 2枚を読み込むよ。')).toBeVisible()
  await dialog.getByLabel('スライドの名前').fill('呼吸器 第3回')
  await dialog.getByRole('button', { name: '読み込む' }).tap()

  // ビューアが開く
  await expect(page.getByRole('heading', { level: 1, name: '呼吸器 第3回' })).toBeVisible()
  await expect(page.getByText('1 / 2')).toBeVisible()
  await expect(page.getByRole('img', { name: '1ページ目' })).toBeVisible()

  // 隠すモードで、横になぞって帯を描く（「自動」で文字の行に合わせる）
  await page.getByRole('button', { name: '隠す', exact: true }).tap()
  await expect(page.getByRole('button', { name: '隠す幅：自動' })).toBeVisible()
  const box = (await page.getByTestId('slide-page').boundingBox())!
  const y = box.y + box.height * 0.5
  const draw = async (x0: number, x1: number) => {
    await page.mouse.move(box.x + box.width * x0, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * ((x0 + x1) / 2), y, { steps: 5 })
    await page.mouse.move(box.x + box.width * x1, y, { steps: 5 })
    await page.mouse.up()
  }
  /** 帯の位置（ページに対する 0〜1） */
  const band = async () => {
    const b = (await page.getByTestId('slide-mask').boundingBox())!
    return {
      top: (b.y - box.y) / box.height,
      bottom: (b.y + b.height - box.y) / box.height,
      right: (b.x + b.width - box.x) / box.width,
    }
  }
  // 文字（「肺胞でガス交換」。上端 0.42・下端 0.51 ぐらい、右端 0.43 ぐらい）の上を、文字の外（0.6）までなぞる
  await draw(0.1, 0.6)
  await expect(page.getByTestId('slide-mask')).toHaveCount(1)
  const fitted = await band()
  expect(fitted.top).toBeLessThan(0.43)
  expect(fitted.bottom).toBeGreaterThan(0.5)
  expect(fitted.bottom - fitted.top).toBeLessThan(0.16)
  expect(fitted.right).toBeLessThan(0.5) // 文字のない所までは伸ばさない

  // 描いた帯は選ばれていて、右の取っ手をつまんで伸ばせる
  const handle = (await page.getByTestId('slide-handle-r').boundingBox())!
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.7, handle.y + handle.height / 2, { steps: 5 })
  await page.mouse.up()
  expect((await band()).right).toBeGreaterThan(0.65)

  // 1つ戻すと、伸ばす前に戻る。もう1つ戻すと消える
  await page.getByRole('button', { name: '1つ戻す' }).tap()
  expect((await band()).right).toBeLessThan(0.5)
  await page.getByRole('button', { name: '1つ戻す' }).tap()
  await expect(page.getByTestId('slide-mask')).toHaveCount(0)
  await draw(0.1, 0.6)
  await expect(page.getByTestId('slide-mask')).toHaveCount(1)

  // 選んだ帯の「×」で消せる（1つ戻すで戻る）
  const del = (await page.getByTestId('slide-mask-delete').boundingBox())!
  await page.mouse.click(del.x + del.width / 2, del.y + del.height / 2)
  await expect(page.getByTestId('slide-mask')).toHaveCount(0)
  await page.getByRole('button', { name: '1つ戻す' }).tap()
  await expect(page.getByTestId('slide-mask')).toHaveCount(1)

  // 太さはシートで選ぶ
  await page.getByRole('button', { name: '隠す幅：自動' }).tap()
  await page.getByRole('dialog', { name: '隠す幅' }).getByRole('radio', { name: '太' }).tap()
  await expect(page.getByRole('button', { name: '隠す幅：太' })).toBeVisible()

  // 覚えるモード：帯を押すと見え、もう一度押すと隠れる
  await page.getByRole('button', { name: '完了' }).tap()
  const mask = page.getByTestId('slide-mask')
  await expect(mask).not.toHaveAttribute('data-open')
  await page.mouse.click(box.x + box.width * 0.35, y)
  await expect(mask).toHaveAttribute('data-open', 'true')
  await page.mouse.click(box.x + box.width * 0.35, y)
  await expect(mask).not.toHaveAttribute('data-open')
  await page.getByRole('button', { name: '全部見る' }).tap()
  await expect(mask).toHaveAttribute('data-open', 'true')

  // 大きく見る：見出し・タブを隠し、スライドを画面の幅いっぱいに出す
  await page.getByRole('button', { name: '全部隠す' }).tap()
  await page.getByRole('button', { name: '大きく見る', exact: true }).tap()
  const full = page.getByRole('dialog', { name: /大きく見る/ })
  await expect(full).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: '呼吸器 第3回' })).toBeHidden()
  const big = (await page.getByTestId('slide-page').boundingBox())!
  const vw = page.viewportSize()!.width
  expect(big.width).toBeGreaterThan(box.width)
  expect(big.width).toBeGreaterThanOrEqual(vw - 2)
  // 大きく見ていても、帯を押すと見える
  await page.mouse.click(big.x + big.width * 0.3, big.y + big.height * 0.5)
  await expect(mask).toHaveAttribute('data-open', 'true')
  await page.getByRole('button', { name: '大きく見るのをやめる' }).tap()
  await expect(full).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: '呼吸器 第3回' })).toBeVisible()

  // 次のページへ
  await page.getByRole('button', { name: '次のページ' }).tap()
  await expect(page.getByText('2 / 2')).toBeVisible()

  // 一覧に戻ると、帯は残っている。開き直しても残る
  await page.getByRole('button', { name: 'スライドの一覧にもどる' }).tap()
  await expect(page.getByText('2ページ・隠した所 1か所')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '暗記', exact: true }).last().tap()
  await page.getByRole('radio', { name: 'スライド' }).tap()
  await expect(page.getByText('2ページ・隠した所 1か所')).toBeVisible()
})

test('スライド：PDF を読み込むと、ページごとに1枚ずつになる', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '暗記', exact: true }).last().tap()
  await page.getByRole('radio', { name: 'スライド' }).tap()
  await page.getByRole('button', { name: 'スライドを読み込む' }).tap()
  await page
    .locator('input[type=file][accept="application/pdf,.pdf"]')
    .setInputFiles(new URL('./slides.pdf', import.meta.url).pathname)
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('2ページのPDF を読み込むよ。')).toBeVisible()
  await expect(dialog.getByLabel('スライドの名前')).toHaveValue('slides')
  await dialog.getByRole('button', { name: '読み込む' }).tap()

  await expect(page.getByRole('heading', { level: 1, name: 'slides' })).toBeVisible()
  await expect(page.getByText('1 / 2')).toBeVisible()
  // 横長のページの大きさのまま（720×405 → 長い辺 1600px）
  const img = page.getByRole('img', { name: '1ページ目' })
  await expect(img).toBeVisible()
  expect(await img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual(
    [1600, 900],
  )
  await page.getByRole('button', { name: '次のページ' }).tap()
  await expect(page.getByText('2 / 2')).toBeVisible()
})

test('テストの日が近く、まだおぼえていない問題があると、ホームから暗記に行ける', async ({
  page,
}) => {
  await page.goto('/')
  // アプリが起動して、はじめの保存を済ませてから入れる（先に入れると、はじめの保存で上書きされる）
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // 3日後にテストの日、まだおぼえていない問題が2問（1問はおぼえた）
  await page.evaluate(() => {
    const d = new Date()
    d.setDate(d.getDate() + 3)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    localStorage.setItem(
      'nurse-triage-v1',
      JSON.stringify({
        tasks: [
          {
            id: 't1',
            title: '実習記録',
            type: 'rec',
            due: Date.now() + 5 * 86400000,
            estHours: 2,
            progress: 0,
            importance: 2,
          },
        ],
        done: [],
        settings: {},
        schedule: { [key]: 'test' },
        decks: [
          {
            id: 'd1',
            name: '呼吸',
            cards: [
              { id: 'c1', q: 'Q1', a: 'A1' },
              { id: 'c2', q: 'Q2', a: 'A2' },
              { id: 'c3', q: 'Q3', a: 'A3', known: true },
            ],
          },
        ],
      }),
    )
  })
  await page.reload()
  const nudge = page.getByRole('button', { name: /テストまであと3日。まだおぼえていない問題が2問/ })
  await expect(nudge).toBeVisible()
  await expect(nudge).toHaveText('テストまであと3日・まだ2問')
  await nudge.tap()
  await expect(page.getByRole('heading', { level: 1, name: '暗記' })).toBeVisible()
})
