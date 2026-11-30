/**
 * 画像の読み込みと縮小（プロフィールの写真・スライドで共通）。
 */

/** 画像を読む。向き（スマホで縦に撮った写真など）は写真の情報どおりに直す */
export async function loadImage(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    // createImageBitmap が使えないときは <img> で読む
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return img
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

/** 長い辺が max 以下になる大きさ（小さい画像は大きくしない） */
export function fitSize(width: number, height: number, max: number) {
  const k = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) }
}

/** canvas を JPEG の Blob にする */
export function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('画像にできなかった'))),
      'image/jpeg',
      quality,
    ),
  )
}

/** 描き終わった canvas を捨てる（iPhone は canvas のメモリをすぐには返さないので、大きさを 0 にする） */
export function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0
  canvas.height = 0
}

/** スライドの1枚の大きさ（長い辺） */
export const SLIDE_MAX = 1600
const SLIDE_QUALITY = 0.8

/** 写真・スクショを、長い辺 1600px までの JPEG にする。画像でなければ例外 */
export async function imageToSlide(
  file: Blob,
): Promise<{ blob: Blob; width: number; height: number }> {
  if (!file.type.startsWith('image/')) throw new Error('画像ではない')
  const img = await loadImage(file)
  const { width, height } = fitSize(img.width, img.height, SLIDE_MAX)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas が使えない')
    ctx.fillStyle = '#ffffff' // 透明な部分は白（JPEG は透明にできない）
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, width, height)
    return { blob: await canvasToJpeg(canvas, SLIDE_QUALITY), width, height }
  } finally {
    if ('close' in img) img.close()
    releaseCanvas(canvas)
  }
}

/** JPEG にする（PDF のページで使う） */
export const slideJpeg = (canvas: HTMLCanvasElement) => canvasToJpeg(canvas, SLIDE_QUALITY)
