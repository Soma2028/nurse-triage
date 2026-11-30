/**
 * スライドのビューアの計算：指の位置 → ページの 0〜1 の割合、なぞった線 → 帯の四角、
 * 2本指の拡大・移動。どれも純粋な関数（SlideViewer から使い、テストで確かめる）。
 */
import type { Mask } from '../types'

export interface Point {
  x: number
  y: number
}

/** 画面の上のページの位置と大きさ（getBoundingClientRect。拡大・移動したあとの見えている大きさ） */
export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** 拡大・移動（transform-origin は左上。画面の位置 = 移動 + 拡大 × ページの中の位置） */
export interface View {
  scale: number
  x: number
  y: number
}

export const NO_ZOOM: View = { scale: 1, x: 0, y: 0 }
export const MIN_SCALE = 1
export const MAX_SCALE = 5

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * 指の位置を、ページに対する 0〜1 の割合にする。rect は拡大・移動したあとの見えている四角なので、
 * 拡大していても正しい。ページの外は端にそろえる
 */
export function toFraction(p: Point, rect: Rect): Point {
  return {
    x: clamp((p.x - rect.left) / rect.width, 0, 1),
    y: clamp((p.y - rect.top) / rect.height, 0, 1),
  }
}

/** 帯の太さ（ページの高さに対する割合） */
export const THICKNESS = { thin: 0.045, mid: 0.075, thick: 0.115 } as const
export type Thickness = keyof typeof THICKNESS

/**
 * 蛍光ペンのように、なぞった線を囲む帯を作る。points はページの 0〜1 の割合。
 * 高さは太さの分（縦にも動かしたら、その分だけ高くなる）。左右は太さの 1/4 だけ広げる。
 * aspect はページの 高さ / 幅（左右の広げ方を、見た目の長さでそろえるため）
 */
export function strokeToMask(
  points: readonly Point[],
  thickness: Thickness,
  aspect: number,
  id: string,
): Mask | null {
  if (points.length === 0) return null
  const t = THICKNESS[thickness]
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const padX = (t / 4) * aspect
  const left = clamp(Math.min(...xs) - padX, 0, 1)
  const right = clamp(Math.max(...xs) + padX, 0, 1)
  const top = clamp(Math.min(...ys) - t / 2, 0, 1)
  const bottom = clamp(Math.max(...ys) + t / 2, 0, 1)
  if (right - left <= 0 || bottom - top <= 0) return null
  return { id, x: left, y: top, w: right - left, h: bottom - top }
}

/** 0〜1 の位置にある帯（上に重なっているもの＝あとから描いたものを先に） */
export function maskAt(masks: readonly Mask[], p: Point): Mask | null {
  for (let i = masks.length - 1; i >= 0; i--) {
    const m = masks[i]
    if (p.x >= m.x && p.x <= m.x + m.w && p.y >= m.y && p.y <= m.y + m.h) return m
  }
  return null
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/**
 * 2本指の拡大・移動。指を置いたときの view と2本の位置（start）から、いまの2本の位置で新しい view を出す。
 * 指のまん中の下にあったページの場所が、指のまん中についてくる。位置は、ページを置いている枠の中の座標
 */
export function pinch(start: { view: View; a: Point; b: Point }, a: Point, b: Point): View {
  const d0 = dist(start.a, start.b)
  const scale = clamp(
    d0 > 0 ? start.view.scale * (dist(a, b) / d0) : start.view.scale,
    MIN_SCALE,
    MAX_SCALE,
  )
  const m0 = mid(start.a, start.b)
  const m1 = mid(a, b)
  // 指のまん中の下にあった、ページの中の位置
  const cx = (m0.x - start.view.x) / start.view.scale
  const cy = (m0.y - start.view.y) / start.view.scale
  return { scale, x: m1.x - scale * cx, y: m1.y - scale * cy }
}

/** 1本指の移動（拡大しているとき） */
export function pan(view: View, dx: number, dy: number): View {
  return { ...view, x: view.x + dx, y: view.y + dy }
}

/**
 * ページが枠の外に出ていかないようにする。page はページの大きさ（拡大していないとき）、
 * box はページを置いている枠の大きさ。拡大していないときは移動しない
 */
export function clampView(view: View, page: { width: number; height: number }): View {
  const scale = clamp(view.scale, MIN_SCALE, MAX_SCALE)
  if (scale <= MIN_SCALE) return NO_ZOOM
  const minX = page.width - page.width * scale
  const minY = page.height - page.height * scale
  return { scale, x: clamp(view.x, minX, 0), y: clamp(view.y, minY, 0) }
}

/** 帯の端の取っ手（左・右・上・下） */
export type Edge = 'l' | 'r' | 't' | 'b'

/** 取っ手の位置（ページの 0〜1）。左右は縦のまん中、上下は横のまん中 */
export function handlePoints(m: Mask): Record<Edge, Point> {
  return {
    l: { x: m.x, y: m.y + m.h / 2 },
    r: { x: m.x + m.w, y: m.y + m.h / 2 },
    t: { x: m.x + m.w / 2, y: m.y },
    b: { x: m.x + m.w / 2, y: m.y + m.h },
  }
}

/**
 * 指の位置（画面の座標）に近い取っ手。rect は見えているページの四角（拡大していても、取っ手は指の大きさで探す）。
 * radius は画面の px（押せる範囲 44px の半分）
 */
export function handleAt(m: Mask, rect: Rect, p: Point, radius = 22): Edge | null {
  let best: Edge | null = null
  let bestD = radius
  const points = handlePoints(m)
  for (const edge of visibleEdges(m, rect)) {
    const h = points[edge]
    const d = Math.hypot(rect.left + h.x * rect.width - p.x, rect.top + h.y * rect.height - p.y)
    if (d <= bestD) {
      best = edge
      bestD = d
    }
  }
  return best
}

/** 上下の取っ手を出す、帯の見えている幅（これより短い帯は左右だけ。取っ手どうしが重なって帯が隠れないように） */
const TB_MIN_WIDTH = 72

/** 出す取っ手。rect は見えているページの四角 */
export function visibleEdges(m: Mask, rect: Rect): Edge[] {
  return m.w * rect.width >= TB_MIN_WIDTH ? ['l', 'r', 't', 'b'] : ['l', 'r']
}

/** 帯のいちばん小さい幅・高さ（ページに対する割合） */
const MIN_SIZE = 0.01

/** 取っ手を p（ページの 0〜1）まで動かした帯。反対の端は動かさず、小さくなりすぎないようにする */
export function resizeMask(m: Mask, edge: Edge, p: Point): Mask {
  const right = m.x + m.w
  const bottom = m.y + m.h
  switch (edge) {
    case 'l': {
      const x = clamp(p.x, 0, right - MIN_SIZE)
      return { ...m, x, w: right - x }
    }
    case 'r':
      return { ...m, w: clamp(p.x, m.x + MIN_SIZE, 1) - m.x }
    case 't': {
      const y = clamp(p.y, 0, bottom - MIN_SIZE)
      return { ...m, y, h: bottom - y }
    }
    case 'b':
      return { ...m, h: clamp(p.y, m.y + MIN_SIZE, 1) - m.y }
  }
}

/** 選んだ帯を消す「×」と帯の間（画面の px）。帯の右上の少し上に出す（上が狭ければ下に） */
const BADGE_GAP = 20

/** 選んだ帯の「×」の位置（画面の座標）。rect は見えているページの四角 */
export function badgePoint(m: Mask, rect: Rect): Point {
  const x = rect.left + (m.x + m.w) * rect.width
  const top = rect.top + m.y * rect.height
  return top - rect.top >= BADGE_GAP + 4
    ? { x, y: top - BADGE_GAP }
    : { x, y: rect.top + (m.y + m.h) * rect.height + BADGE_GAP }
}

/** 指の位置が「×」の上か（押せる範囲は半径 22px） */
export function onBadge(m: Mask, rect: Rect, p: Point, radius = 22): boolean {
  const b = badgePoint(m, rect)
  return Math.hypot(b.x - p.x, b.y - p.y) <= radius
}
