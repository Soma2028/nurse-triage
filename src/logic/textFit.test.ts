import { describe, expect, it } from 'vitest'
import { fitToText, type Pixels } from './textFit'

/** 白い画像に、黒い四角（文字のかわり）を描く */
function image(width: number, height: number, rects: [number, number, number, number][], bg = 255) {
  const data = new Uint8ClampedArray(width * height * 4).fill(bg)
  for (const [x0, y0, x1, y1] of rects) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = (y * width + x) * 4
        data[i] = data[i + 1] = data[i + 2] = 20
      }
    }
  }
  return { width, height, data } satisfies Pixels
}

/** 1行の文字：y0〜y1 の高さで、x0 から幅 8 の文字を 2 のすき間で n 個 */
const line = (x0: number, y0: number, y1: number, n: number) =>
  Array.from(
    { length: n },
    (_, i) => [x0 + i * 10, y0, x0 + i * 10 + 7, y1] as [number, number, number, number],
  )

const W = 400
const H = 300

describe('帯を文字の行に合わせる', () => {
  it('行のまん中を横になぞると、帯の上下は行の上端・下端（少しすき間をあける）', () => {
    const img = image(W, H, line(40, 100, 119, 20)) // 高さ20の行
    const r = fitToText(img, { x0: 100 / W, x1: 180 / W, y0: 110 / H, y1: 110 / H })!
    const pad = Math.round(0.12 * 20)
    expect(r.y * H).toBeCloseTo(100 - pad, 5)
    expect((r.y + r.h) * H).toBeCloseTo(120 + pad, 5)
  })

  it('行の少し上や下をなぞっても、同じ行にそろう', () => {
    const img = image(W, H, line(40, 100, 119, 20))
    const a = fitToText(img, { x0: 100 / W, x1: 180 / W, y0: 96 / H, y1: 96 / H })!
    const b = fitToText(img, { x0: 100 / W, x1: 180 / W, y0: 124 / H, y1: 124 / H })!
    expect(a.y).toBeCloseTo(b.y, 5)
    expect(a.h).toBeCloseTo(b.h, 5)
  })

  it('文字のまん中からなぞり始めたら、その文字の左端まで広げる。終わりも文字の右端まで', () => {
    const img = image(W, H, line(40, 100, 119, 20))
    // 文字は 100〜107・110〜117 …。103 から 173 までなぞる（173 は 170〜177 の文字の中）
    const r = fitToText(img, { x0: 103 / W, x1: 173 / W, y0: 110 / H, y1: 110 / H })!
    const pad = Math.round(0.12 * 20)
    expect(Math.round(r.x * W)).toBe(100 - pad)
    expect(Math.round((r.x + r.w) * W)).toBe(178 + pad)
  })

  it('文字のない所まではみ出してなぞったら、文字のある所まで縮める', () => {
    const img = image(W, H, line(40, 100, 119, 5)) // 40〜87 で行が終わる
    const r = fitToText(img, { x0: 20 / W, x1: 300 / W, y0: 110 / H, y1: 110 / H })!
    const pad = Math.round(0.12 * 20)
    expect(Math.round(r.x * W)).toBe(40 - pad)
    expect(Math.round((r.x + r.w) * W)).toBe(88 + pad)
  })

  it('濁点のような小さなすき間は、同じ行とみなす', () => {
    const img = image(W, H, [...line(40, 100, 119, 20), [60, 97, 63, 98]]) // 行の上に1画素あけて点
    const r = fitToText(img, { x0: 50 / W, x1: 180 / W, y0: 110 / H, y1: 110 / H })!
    expect(Math.round(r.y * H)).toBeLessThan(97)
  })

  it('2行にまたがってなぞると、2行ともおおう', () => {
    const img = image(W, H, [...line(40, 100, 119, 20), ...line(40, 140, 159, 20)])
    const r = fitToText(img, { x0: 100 / W, x1: 180 / W, y0: 110 / H, y1: 150 / H })!
    expect(r.y * H).toBeLessThan(100)
    expect((r.y + r.h) * H).toBeGreaterThan(159)
  })

  it('となりの行までは広げない', () => {
    const img = image(W, H, [...line(40, 100, 119, 20), ...line(40, 130, 149, 20)])
    const r = fitToText(img, { x0: 100 / W, x1: 180 / W, y0: 110 / H, y1: 110 / H })!
    expect((r.y + r.h) * H).toBeLessThan(130)
  })

  it('色のついた背景でも、背景とちがう色を文字とみなす', () => {
    const img = image(W, H, line(40, 100, 119, 20), 120)
    const r = fitToText(img, { x0: 100 / W, x1: 180 / W, y0: 110 / H, y1: 110 / H })
    expect(r).not.toBeNull()
  })

  it('文字がない・図や写真のように大きいときは合わせない', () => {
    expect(fitToText(image(W, H, []), { x0: 0.2, x1: 0.6, y0: 0.5, y1: 0.5 })).toBeNull()
    const photo = image(W, H, [[40, 20, 360, 280]])
    expect(fitToText(photo, { x0: 0.2, x1: 0.6, y0: 0.5, y1: 0.5 })).toBeNull()
  })
})
