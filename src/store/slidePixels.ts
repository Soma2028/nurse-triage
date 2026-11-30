/**
 * 帯を文字に合わせるために、スライドのページの画素を読む（logic/textFit.ts に渡す）。
 * 長い辺 1000px に縮めて読み、最近の2ページ分だけ覚えておく（メモリを使いすぎないように）
 */
import type { Pixels } from '../logic/textFit'
import { fitSize, loadImage, releaseCanvas } from '../utils/image'
import { getImage } from './slides'

const SIZE = 1000
const KEEP = 2
const cache = new Map<string, Promise<Pixels | null>>()

async function read(pageId: string): Promise<Pixels | null> {
  const blob = await getImage(pageId)
  if (!blob) return null
  const img = await loadImage(blob)
  const { width, height } = fitSize(img.width, img.height, SIZE)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, width, height)
    const { data } = ctx.getImageData(0, 0, width, height)
    return { width, height, data }
  } finally {
    if ('close' in img) img.close()
    releaseCanvas(canvas)
  }
}

/** ページの画素（読めなければ null）。同じページは覚えておいた分を返す */
export function getPixels(pageId: string): Promise<Pixels | null> {
  let p = cache.get(pageId)
  if (!p) {
    p = read(pageId).catch(() => null)
    cache.set(pageId, p)
    // 古いものから捨てる
    while (cache.size > KEEP) cache.delete(cache.keys().next().value!)
  }
  return p
}
