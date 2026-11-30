import { describe, expect, it } from 'vitest'
import {
  badgePoint,
  clampView,
  onBadge,
  handleAt,
  resizeMask,
  visibleEdges,
  maskAt,
  NO_ZOOM,
  pan,
  pinch,
  strokeToMask,
  THICKNESS,
  toFraction,
} from './slideGeometry'

describe('指の位置 → ページの 0〜1', () => {
  it('拡大していないとき', () => {
    const rect = { left: 10, top: 100, width: 300, height: 200 }
    expect(toFraction({ x: 160, y: 200 }, rect)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('2倍に拡大して移動していても、見えている場所の割合になる', () => {
    // 300×200 のページを2倍にして、左に 150px・上に 100px ずらした（ページの中央が枠の左上に来る）
    const rect = { left: 10 - 150, top: 100 - 100, width: 600, height: 400 }
    expect(toFraction({ x: 10, y: 100 }, rect)).toEqual({ x: 0.25, y: 0.25 })
    expect(toFraction({ x: 160, y: 200 }, rect)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('ページの外は端にそろえる', () => {
    const rect = { left: 0, top: 0, width: 100, height: 100 }
    expect(toFraction({ x: -20, y: 150 }, rect)).toEqual({ x: 0, y: 1 })
  })
})

describe('なぞった線 → 帯', () => {
  it('横になぞると、線を囲む太さの分の帯', () => {
    const m = strokeToMask(
      [
        { x: 0.2, y: 0.5 },
        { x: 0.6, y: 0.5 },
      ],
      'mid',
      1,
      'm1',
    )!
    const t = THICKNESS.mid
    expect(m.id).toBe('m1')
    expect(m.y).toBeCloseTo(0.5 - t / 2)
    expect(m.h).toBeCloseTo(t)
    expect(m.x).toBeCloseTo(0.2 - t / 4)
    expect(m.w).toBeCloseTo(0.4 + t / 2)
  })

  it('縦にも動かしたら、その分だけ高くなる。太さで高さが変わる', () => {
    const pts = [
      { x: 0.2, y: 0.4 },
      { x: 0.5, y: 0.46 },
    ]
    const thin = strokeToMask(pts, 'thin', 1, 'a')!
    const thick = strokeToMask(pts, 'thick', 1, 'b')!
    expect(thin.h).toBeCloseTo(0.06 + THICKNESS.thin)
    expect(thick.h).toBeCloseTo(0.06 + THICKNESS.thick)
  })

  it('ページの外には出さない', () => {
    const m = strokeToMask(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      'thick',
      1,
      'a',
    )!
    expect(m.x).toBe(0)
    expect(m.y).toBe(0)
    expect(m.x + m.w).toBe(1)
  })

  it('点がなければ作らない', () => {
    expect(strokeToMask([], 'mid', 1, 'a')).toBeNull()
  })

  it('押した場所の帯（重なっていたら、あとから描いたほう）', () => {
    const a = { id: 'a', x: 0.1, y: 0.1, w: 0.5, h: 0.1 }
    const b = { id: 'b', x: 0.3, y: 0.1, w: 0.5, h: 0.1 }
    expect(maskAt([a, b], { x: 0.4, y: 0.15 })?.id).toBe('b')
    expect(maskAt([a, b], { x: 0.15, y: 0.15 })?.id).toBe('a')
    expect(maskAt([a, b], { x: 0.15, y: 0.5 })).toBeNull()
  })
})

describe('2本指の拡大・移動', () => {
  it('指を広げると拡大し、指のまん中の下の場所はそのまま', () => {
    const start = { view: NO_ZOOM, a: { x: 100, y: 100 }, b: { x: 200, y: 100 } }
    const v = pinch(start, { x: 50, y: 100 }, { x: 250, y: 100 })
    expect(v.scale).toBe(2)
    // まん中 (150,100) の下にあったページの場所 (150,100) は、拡大後もまん中に見える
    expect(v.x + v.scale * 150).toBeCloseTo(150)
    expect(v.y + v.scale * 100).toBeCloseTo(100)
  })

  it('指を動かすとついてくる。1〜5倍の間', () => {
    const start = { view: { scale: 2, x: -100, y: -50 }, a: { x: 0, y: 0 }, b: { x: 100, y: 0 } }
    const moved = pinch(start, { x: 30, y: 20 }, { x: 130, y: 20 })
    expect(moved).toEqual({ scale: 2, x: -70, y: -30 })
    expect(pinch(start, { x: 0, y: 0 }, { x: 1000, y: 0 }).scale).toBe(5)
    expect(pinch(start, { x: 0, y: 0 }, { x: 10, y: 0 }).scale).toBe(1)
  })

  it('ページが枠の外に出ていかない。拡大していなければ動かない', () => {
    const page = { width: 300, height: 200 }
    expect(clampView({ scale: 2, x: 50, y: -500 }, page)).toEqual({ scale: 2, x: 0, y: -200 })
    expect(clampView({ scale: 1, x: 40, y: 10 }, page)).toEqual(NO_ZOOM)
    expect(clampView(pan({ scale: 2, x: -100, y: -100 }, -30, 20), page)).toEqual({
      scale: 2,
      x: -130,
      y: -80,
    })
  })
})

describe('帯の端をつまんで直す', () => {
  const m = { id: 'm', x: 0.2, y: 0.4, w: 0.4, h: 0.1 }
  const rect = { left: 0, top: 0, width: 1000, height: 500 }

  it('指の近くの取っ手を見つける（拡大していても、見えている位置で）', () => {
    // 右の取っ手は (600, 225)
    expect(handleAt(m, rect, { x: 610, y: 230 })).toBe('r')
    expect(handleAt(m, rect, { x: 200, y: 225 })).toBe('l')
    expect(handleAt(m, rect, { x: 400, y: 200 })).toBe('t')
    expect(handleAt(m, rect, { x: 400, y: 252 })).toBe('b')
    expect(handleAt(m, rect, { x: 400, y: 225 })).toBeNull() // 帯のまん中は取っ手ではない
    // 2倍に拡大して左に 500px ずらすと、右の取っ手は (700, 450)
    expect(handleAt(m, { left: -500, top: 0, width: 2000, height: 1000 }, { x: 700, y: 450 })).toBe(
      'r',
    )
  })

  it('短い帯では、上下の取っ手は出さない（左右だけ）', () => {
    const short = { id: 's', x: 0.5, y: 0.4, w: 0.05, h: 0.1 } // 見えている幅 50px
    expect(visibleEdges(short, rect)).toEqual(['l', 'r'])
    expect(handleAt(short, rect, { x: 525, y: 200 })).toBeNull()
    expect(visibleEdges(m, rect)).toEqual(['l', 'r', 't', 'b'])
  })

  it('取っ手を動かすと、その端だけ動く', () => {
    expect(resizeMask(m, 'r', { x: 0.7, y: 0 })).toMatchObject({ x: 0.2, w: expect.closeTo(0.5) })
    expect(resizeMask(m, 'l', { x: 0.1, y: 0 })).toMatchObject({ x: 0.1, w: expect.closeTo(0.5) })
    expect(resizeMask(m, 't', { x: 0, y: 0.35 })).toMatchObject({
      y: 0.35,
      h: expect.closeTo(0.15),
    })
    expect(resizeMask(m, 'b', { x: 0, y: 0.6 })).toMatchObject({ y: 0.4, h: expect.closeTo(0.2) })
  })

  it('反対の端を越えたり、小さくなりすぎたりしない', () => {
    const r = resizeMask(m, 'l', { x: 0.9, y: 0 })
    expect(r.x + r.w).toBeCloseTo(0.6)
    expect(r.w).toBeCloseTo(0.01)
    const b = resizeMask(m, 'b', { x: 0, y: 0.1 })
    expect(b.h).toBeCloseTo(0.01)
  })
})

describe('選んだ帯を消す「×」', () => {
  const rect = { left: 0, top: 0, width: 1000, height: 500 }

  it('帯の右上の少し上に出し、押せる', () => {
    const m = { id: 'm', x: 0.2, y: 0.4, w: 0.4, h: 0.1 } // 右上は (600, 200)
    expect(badgePoint(m, rect)).toEqual({ x: expect.closeTo(600), y: expect.closeTo(180) })
    expect(onBadge(m, rect, { x: 605, y: 185 })).toBe(true)
    expect(onBadge(m, rect, { x: 400, y: 225 })).toBe(false)
  })

  it('ページの上の端の帯なら、帯の下に出す', () => {
    const m = { id: 'm', x: 0.2, y: 0.01, w: 0.4, h: 0.1 } // 上端 5px・下端 55px
    expect(badgePoint(m, rect)).toEqual({ x: expect.closeTo(600), y: expect.closeTo(75) })
  })
})
