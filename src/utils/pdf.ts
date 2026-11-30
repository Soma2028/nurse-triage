/**
 * PDF のスライドを読み込む。pdf.js は大きいので、PDF を選んだときだけ読み込む（別のファイルになる）。
 * 1ページずつ描いて JPEG にし、描き終わった canvas はすぐ捨てる（iPhone のメモリ対策）。
 * pdf.js 6 は eval を使わないので、CSP に unsafe-eval を足さなくてよい
 */
import type { PageReader } from '../components/SlideImportSheet'
import { releaseCanvas, SLIDE_MAX, slideJpeg } from './image'

async function openPdf(file: File) {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const data = new Uint8Array(await file.arrayBuffer())
  return pdfjs.getDocument({
    data,
    // 日本語の文字の対応表と、PDF に入っていない標準のフォント（vite.config.ts の pdfjsAssets）
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  }).promise
}

/** PDF のページ数（読み込む前に、多ければ確かめるため） */
export async function countPdfPages(file: File): Promise<number> {
  const doc = await openPdf(file)
  try {
    return doc.numPages
  } finally {
    await doc.loadingTask.destroy()
  }
}

/** PDF を1ページずつ、長い辺 1600px までの JPEG にする */
export const readPdf: PageReader = async (file, onPage, onProgress) => {
  const doc = await openPdf(file)
  try {
    const total = doc.numPages
    onProgress(0, total)
    for (let i = 1; i <= total; i++) {
      const page = await doc.getPage(i)
      // PDF は図形なので、小さいページも長い辺 1600px まで大きくして描く（写真とちがい、粗くならない）
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: SLIDE_MAX / Math.max(base.width, base.height) })
      const width = Math.round(viewport.width)
      const height = Math.round(viewport.height)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      try {
        await page.render({ canvas, viewport }).promise
        onPage({ blob: await slideJpeg(canvas), width, height })
      } finally {
        releaseCanvas(canvas)
        page.cleanup()
      }
      onProgress(i, total)
    }
  } finally {
    await doc.loadingTask.destroy()
  }
}
