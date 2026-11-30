import { FileText, Image } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import { addSet } from '../store/slides'
import type { SlidePage, SlideSet } from '../types'
import { imageToSlide } from '../utils/image'
import { Group, LinkRow } from './Group'
import { Sheet } from './Sheet'

const primaryBtn =
  'min-h-12 rounded-full bg-primary text-base font-bold text-on-primary transition hover:bg-primary-strong disabled:opacity-60'
const cancelBtn =
  'min-h-12 rounded-full border border-line bg-surface text-base font-bold text-ink transition hover:bg-paper'

/** 読み込んだページ（画像と大きさ） */
export interface ImportedPage {
  blob: Blob
  width: number
  height: number
}

/** 1ページずつ読み込む関数。onProgress(できた数, 全部の数) */
export type PageReader = (
  file: File,
  onPage: (page: ImportedPage) => void,
  onProgress: (done: number, total: number) => void,
) => Promise<void>

/** PDF のページ数（50ページを超えたら、読み込む前に確かめる） */
export const PDF_CONFIRM_PAGES = 50

type Step =
  | { kind: 'pick' }
  | { kind: 'name'; files: File[]; pdf: boolean; pages?: number }
  | { kind: 'reading'; done: number; total: number }
  | { kind: 'error'; message: string }

/** ファイル名から、拡張子を外した名前 */
const baseName = (name: string) => name.replace(/\.[^.]+$/, '')

/**
 * スライドを読み込むシート。PDF か写真を選び、名前を入れて読み込む（1ページずつ縮めて IndexedDB に置く）。
 * 読み込めたら onDone(束の id)
 */
export function SlideImportSheet({
  open,
  onClose,
  onDone,
  readPdf,
  countPdfPages,
}: {
  open: boolean
  onClose: () => void
  onDone: (setId: string) => void
  /** PDF を1ページずつ読む（pdf.js は大きいので、使うときだけ読み込む） */
  readPdf?: PageReader
  countPdfPages?: (file: File) => Promise<number>
}) {
  const pdfRef = useRef<HTMLInputElement>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>({ kind: 'pick' })
  const [name, setName] = useState('')

  const reset = () => {
    setStep({ kind: 'pick' })
    setName('')
  }
  const close = () => {
    if (step.kind === 'reading') return // 読み込み中は閉じない
    reset()
    onClose()
  }

  const onPdf = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setName(baseName(file.name))
    let pages: number | undefined
    try {
      pages = countPdfPages ? await countPdfPages(file) : undefined
    } catch {
      return setStep({ kind: 'error', message: 'この PDF は開けなかったよ。' })
    }
    setStep({ kind: 'name', files: [file], pdf: true, pages })
  }
  const onPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (files.length === 0) return
    setName(files.length === 1 ? baseName(files[0].name) : '')
    setStep({ kind: 'name', files, pdf: false })
  }

  const read = async (files: File[], pdf: boolean) => {
    const pages: SlidePage[] = []
    const images = new Map<string, Blob>()
    const add = (p: ImportedPage) => {
      const id = crypto.randomUUID()
      images.set(id, p.blob)
      pages.push({ id, width: p.width, height: p.height, masks: [] })
    }
    const progress = (done: number, total: number) => setStep({ kind: 'reading', done, total })
    try {
      if (pdf) {
        if (!readPdf) throw new Error('PDF は読めない')
        await readPdf(files[0], add, progress)
      } else {
        progress(0, files.length)
        for (const [i, f] of files.entries()) {
          add(await imageToSlide(f))
          progress(i + 1, files.length)
        }
      }
      if (pages.length === 0) throw new Error('ページがない')
      const set: SlideSet = {
        id: crypto.randomUUID(),
        name: name.trim() || 'スライド',
        createdAt: Date.now(),
        pages,
      }
      await addSet(set, images)
      reset()
      onDone(set.id)
    } catch {
      setStep({
        kind: 'error',
        message: pdf
          ? 'この PDF は読み込めなかったよ。'
          : '読み込めない写真があったよ。写真かスクショを選んでね。',
      })
    }
  }

  return (
    <Sheet open={open} title="スライドを読み込む" onClose={close}>
      <input
        ref={pdfRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={onPdf}
      />
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={onPhotos}
      />

      {step.kind === 'pick' && (
        <Group>
          {readPdf && (
            <LinkRow icon={FileText} label="PDF を選ぶ" onClick={() => pdfRef.current?.click()} />
          )}
          <LinkRow icon={Image} label="写真を選ぶ" onClick={() => photoRef.current?.click()} />
        </Group>
      )}

      {step.kind === 'name' && (
        <form
          className="ui-text flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void read(step.files, step.pdf)
          }}
        >
          <Group>
            <input
              aria-label="スライドの名前"
              className="min-h-12 w-full min-w-0 bg-transparent px-4 text-base text-ink placeholder:text-ink-muted focus:outline-none"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="名前　例：呼吸器 第3回"
              autoComplete="off"
            />
          </Group>
          <p className="px-4 text-sm leading-6 text-ink">
            {step.pdf
              ? step.pages !== undefined && step.pages > PDF_CONFIRM_PAGES
                ? `${step.pages}ページあるよ。読み込むのに少し時間がかかるよ。`
                : `${step.pages ?? ''}${step.pages !== undefined ? 'ページの' : ''}PDF を読み込むよ。`
              : `写真 ${step.files.length}枚を読み込むよ。`}
          </p>
          <button type="submit" className={primaryBtn}>
            読み込む
          </button>
          <button type="button" onClick={reset} className={cancelBtn}>
            選び直す
          </button>
        </form>
      )}

      {step.kind === 'reading' && (
        <p role="status" className="py-4 text-center text-base font-bold text-ink tabular-nums">
          読み込んでいるよ {step.done} / {step.total} ページ
        </p>
      )}

      {step.kind === 'error' && (
        <div className="flex flex-col gap-4">
          <p role="alert" className="px-4 text-sm font-bold text-danger">
            {step.message}
          </p>
          <button type="button" onClick={reset} className={cancelBtn}>
            選び直す
          </button>
        </div>
      )}
    </Sheet>
  )
}
