/**
 * なぞった帯を、スライドの文字の行にぴったり合わせる（端末の中で画像の色を調べるだけ。サーバー・AI は使わない）。
 * 帯の上下は、なぞった線の下にある文字の行の上端・下端に。左右は、なぞり始め・終わりにかかっている文字の端に。
 * 文字が見つからない・大きすぎる（図や写真）ときは null（呼ぶ側は、なぞった線のままの帯にする）
 */

/** 調べる画像（ImageData と同じ形。RGBA が1画素4つ） */
export interface Pixels {
  width: number
  height: number
  data: Uint8ClampedArray
}

/** なぞった線の範囲（ページに対する 0〜1） */
export interface StrokeBounds {
  x0: number
  x1: number
  y0: number
  y1: number
}

export interface FitRect {
  x: number
  y: number
  w: number
  h: number
}

/** 背景の色からこれだけ離れていたら文字（インク）とみなす（RGB のどれかの差） */
const INK_DIFF = 64
/** 行を探す、なぞった線の上下の幅（ページの高さに対する割合） */
const SEARCH = 0.08
/** 行の高さがこれを超えたら、文字ではなく図や写真とみなす（ページの高さに対する割合） */
const MAX_LINE = 0.25
/** 帯のまわりのすき間（行の高さに対する割合） */
const PAD = 0.12
/** 左右に、なぞった線の外へ広げてよい長さ（行の高さに対する割合。文字1つ分ぐらい） */
const EXTEND = 0.7

const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)))

function median(values: number[]): number {
  if (values.length === 0) return 255
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

export function fitToText(img: Pixels, stroke: StrokeBounds): FitRect | null {
  const { width: W, height: H, data } = img
  if (W < 2 || H < 2) return null
  const sx0 = clampInt(Math.min(stroke.x0, stroke.x1) * W, 0, W - 1)
  const sx1 = clampInt(Math.max(stroke.x0, stroke.x1) * W, 0, W - 1)
  const sy0 = clampInt(Math.min(stroke.y0, stroke.y1) * H, 0, H - 1)
  const sy1 = clampInt(Math.max(stroke.y0, stroke.y1) * H, 0, H - 1)
  const margin = Math.max(2, Math.round(SEARCH * H))
  const wy0 = Math.max(0, sy0 - margin)
  const wy1 = Math.min(H - 1, sy1 + margin)

  // 背景の色：なぞった線のまわりの画素の中央値（文字は少ないので、中央値はほぼ背景になる）
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  for (let y = wy0; y <= wy1; y += 2) {
    for (let x = sx0; x <= sx1; x += 2) {
      const i = (y * W + x) * 4
      rs.push(data[i])
      gs.push(data[i + 1])
      bs.push(data[i + 2])
    }
  }
  const br = median(rs)
  const bg = median(gs)
  const bb = median(bs)
  const ink = (x: number, y: number) => {
    const i = (y * W + x) * 4
    return (
      Math.abs(data[i] - br) > INK_DIFF ||
      Math.abs(data[i + 1] - bg) > INK_DIFF ||
      Math.abs(data[i + 2] - bb) > INK_DIFF
    )
  }
  const rowHasInk = (y: number, xa: number, xb: number) => {
    for (let x = xa; x <= xb; x++) if (ink(x, y)) return true
    return false
  }

  // ---- 上下：なぞった線のいちばん上・いちばん下に近い、文字のある行から、文字の切れ目まで広げる ----
  const nearestInkRow = (from: number) => {
    for (let d = 0; d <= margin; d++) {
      if (from - d >= wy0 && rowHasInk(from - d, sx0, sx1)) return from - d
      if (from + d <= wy1 && rowHasInk(from + d, sx0, sx1)) return from + d
    }
    return -1
  }
  const topSeed = nearestInkRow(sy0)
  const bottomSeed = nearestInkRow(sy1)
  if (topSeed < 0 || bottomSeed < 0) return null
  // 濁点などのすき間は1〜2画素なので、そのぐらいの空きは同じ行とみなす
  const rowGap = Math.max(1, Math.round(H * 0.004))
  const grow = (start: number, step: 1 | -1) => {
    let edge = start
    let blank = 0
    for (let y = start + step; y >= 0 && y < H; y += step) {
      if (rowHasInk(y, sx0, sx1)) {
        edge = y
        blank = 0
      } else if (++blank > rowGap) break
      if (Math.abs(y - start) > MAX_LINE * H) return -1
    }
    return edge
  }
  const top = grow(Math.min(topSeed, bottomSeed), -1)
  const bottom = grow(Math.max(topSeed, bottomSeed), 1)
  if (top < 0 || bottom < 0) return null
  const lineH = bottom - top + 1
  if (lineH > MAX_LINE * H) return null

  // ---- 左右：なぞり始め・終わりにかかっている文字の端まで（文字1つ分ぐらいまで）。外にはみ出たぶんは縮める ----
  const colHasInk = (x: number) => {
    for (let y = top; y <= bottom; y++) if (ink(x, y)) return true
    return false
  }
  let first = -1
  let last = -1
  for (let x = sx0; x <= sx1; x++) {
    if (colHasInk(x)) {
      if (first < 0) first = x
      last = x
    }
  }
  if (first < 0) return null
  const reach = Math.round(EXTEND * lineH)
  // 文字と文字のすき間は狭い（行の高さの1割ほど）ので、それより小さい空きで止める
  const colGap = Math.max(1, Math.round(lineH * 0.06))
  const extend = (start: number, step: 1 | -1) => {
    let edge = start
    let blank = 0
    for (let x = start + step; x >= 0 && x < W && Math.abs(x - start) <= reach; x += step) {
      if (colHasInk(x)) {
        edge = x
        blank = 0
      } else if (++blank >= colGap) break
    }
    return edge
  }
  // なぞり始めが文字の上なら、その文字の左端まで広げる（文字の前のすき間からなら、そのまま最初の文字から）
  const left = first === sx0 ? extend(first, -1) : first
  const right = last === sx1 ? extend(last, 1) : last

  const pad = Math.max(1, Math.round(PAD * lineH))
  const x = Math.max(0, left - pad)
  const y = Math.max(0, top - pad)
  const xr = Math.min(W, right + 1 + pad)
  const yb = Math.min(H, bottom + 1 + pad)
  return { x: x / W, y: y / H, w: (xr - x) / W, h: (yb - y) / H }
}
