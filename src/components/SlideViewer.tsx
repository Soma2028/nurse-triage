import { ChevronLeft, ChevronRight, Undo2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {
  clampView,
  maskAt,
  NO_ZOOM,
  pan,
  pinch,
  strokeToMask,
  toFraction,
  type Point,
  type Thickness,
  type View,
} from '../logic/slideGeometry'
import { saveSet, useImageUrl } from '../store/slides'
import type { Mask, SlideSet } from '../types'
import { ScreenLayout } from './ScreenLayout'
import { Segmented } from './Segmented'

type Mode = 'learn' | 'hide'

/** これより動いたら、押しただけではなく「なぞった」 */
const MOVE = 8
/** 長押し（ちらっと見る）になるまで */
const LONG_PRESS_MS = 350
/** 左右にこれだけなぞったらページを送る（拡大していないとき） */
const SWIPE = 60

const toolBtn =
  'inline-flex min-h-11 items-center justify-center gap-1 rounded-full border border-line bg-surface px-4 text-sm font-bold text-ink transition hover:bg-paper disabled:opacity-40'
const iconBtn =
  'inline-flex size-11 items-center justify-center rounded-full text-ink transition hover:bg-surface disabled:opacity-30'

/** いまの指の動き（描き直しのたびに作り直さないよう ref に置く） */
type Gesture =
  | { kind: 'none' }
  | { kind: 'pinch'; view: View; a: Point; b: Point }
  | { kind: 'draw'; start: Point; moved: boolean; points: Point[]; hit: Mask | null }
  | {
      kind: 'touch'
      start: Point
      view: View
      moved: boolean
      hit: Mask | null
      peeked: boolean
      timer: number | null
    }

/**
 * スライドのビューア（赤シート）。1ページずつ、左右になぞる・‹ › でページを移る。2本指で拡大・移動。
 * 覚えるモード：帯を押すとその帯だけ見える・もう一度押すと隠れる。長押ししている間だけ見える。全部見せる／隠す。
 * 隠すモード：1本指でなぞると蛍光ペンのような帯（細・中・太）。帯を押すと選んで消せる。1つ戻す。
 */
export function SlideViewer({ set, onBack }: { set: SlideSet; onBack: () => void }) {
  const [index, setIndex] = useState(0)
  const [mode, setMode] = useState<Mode>('learn')
  const [thickness, setThickness] = useState<Thickness>('mid')
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set())
  const [peek, setPeek] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  /** 隠すモードで変える前の帯（1つ戻す）。ページを移ったら空にする */
  const [history, setHistory] = useState<Mask[][]>([])
  const [view, setView] = useState<View>(NO_ZOOM)
  const [draft, setDraft] = useState<Point[] | null>(null)

  const page = set.pages[Math.min(index, set.pages.length - 1)]
  const url = useImageUrl(page?.id)

  // ページを置く枠の大きさと、その中に収めたページの大きさ
  const stageRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const aspect = page ? page.height / page.width : 1
  const pw = Math.max(0, Math.min(box.w, box.h / aspect))
  const ph = pw * aspect
  const ox = (box.w - pw) / 2
  const oy = (box.h - ph) / 2

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(set.pages.length - 1, i))
    if (next === index) return
    setIndex(next)
    setView(NO_ZOOM)
    setHistory([])
    setSelected(null)
    setDraft(null)
  }

  const updateMasks = (masks: Mask[]) => {
    if (!page) return
    setHistory((h) => [...h, page.masks])
    void saveSet({
      ...set,
      pages: set.pages.map((p) => (p.id === page.id ? { ...p, masks } : p)),
    })
  }
  const undo = () => {
    if (!page || history.length === 0) return
    const prev = history[history.length - 1]
    setHistory((h) => h.slice(0, -1))
    setSelected(null)
    void saveSet({
      ...set,
      pages: set.pages.map((p) => (p.id === page.id ? { ...p, masks: prev } : p)),
    })
  }

  // ---- 指の操作 ----
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture>({ kind: 'none' })
  const clearTimer = () => {
    const g = gesture.current
    if (g.kind === 'touch' && g.timer !== null) {
      window.clearTimeout(g.timer)
      g.timer = null
    }
  }
  useEffect(() => clearTimer, [])

  /** 枠の中の、拡大していないページの左上を原点にした位置（拡大・移動の計算に使う） */
  const local = (p: Point): Point => {
    const r = stageRef.current!.getBoundingClientRect()
    return { x: p.x - r.left - ox, y: p.y - r.top - oy }
  }
  /** ページの 0〜1 の位置（拡大・移動したあとの見えている四角から出すので、拡大中も正しい） */
  const frac = (p: Point) => toFraction(p, pageRef.current!.getBoundingClientRect())

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!page || !pageRef.current) return
    // 左端からの「戻る」やページ全体のスワイプに取られないよう、ここで受け取る
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, p)

    if (pointers.current.size === 2) {
      // 2本目の指：描いている途中・長押しはやめて、拡大・移動にする
      clearTimer()
      setDraft(null)
      setPeek(null)
      const [a, b] = [...pointers.current.values()].map(local)
      gesture.current = { kind: 'pinch', view, a, b }
      return
    }
    if (pointers.current.size > 2) return

    const f = frac(p)
    const hit = maskAt(page.masks, f)
    if (mode === 'hide') {
      gesture.current = { kind: 'draw', start: p, moved: false, points: [f], hit }
      return
    }
    const g: Gesture = {
      kind: 'touch',
      start: p,
      view,
      moved: false,
      hit,
      peeked: false,
      timer: null,
    }
    if (hit) {
      g.timer = window.setTimeout(() => {
        g.peeked = true
        g.timer = null
        setPeek(hit.id)
      }, LONG_PRESS_MS)
    }
    gesture.current = g
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return
    const p = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, p)
    const g = gesture.current

    if (g.kind === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()].map(local)
      setView(clampView(pinch(g, a, b), { width: pw, height: ph }))
      return
    }
    if (g.kind === 'draw') {
      if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) < MOVE) return
      g.moved = true
      g.points.push(frac(p))
      setDraft([...g.points])
      return
    }
    if (g.kind === 'touch') {
      const dx = p.x - g.start.x
      const dy = p.y - g.start.y
      if (!g.moved && Math.hypot(dx, dy) < MOVE) return
      g.moved = true
      clearTimer()
      // 拡大しているときは1本指で動かす（拡大していないときは、離したときにページを送る）
      if (g.view.scale > 1 && !g.peeked)
        setView(clampView(pan(g.view, dx, dy), { width: pw, height: ph }))
    }
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (!pointers.current.has(e.pointerId)) return
    const p = { x: e.clientX, y: e.clientY }
    pointers.current.delete(e.pointerId)
    const g = gesture.current

    if (g.kind === 'pinch') {
      // 指がすべて離れるまで、ほかの操作にしない
      if (pointers.current.size === 0) gesture.current = { kind: 'none' }
      return
    }
    gesture.current = { kind: 'none' }
    if (cancelled || !page) {
      clearTimer()
      setDraft(null)
      setPeek(null)
      return
    }

    if (g.kind === 'draw') {
      setDraft(null)
      if (g.moved) {
        const m = strokeToMask(g.points, thickness, aspect, crypto.randomUUID())
        if (m) {
          updateMasks([...page.masks, m])
          setSelected(null)
        }
      } else {
        setSelected(g.hit ? g.hit.id : null)
      }
      return
    }
    if (g.kind === 'touch') {
      if (g.timer !== null) window.clearTimeout(g.timer)
      if (g.peeked) {
        setPeek(null)
        return
      }
      if (!g.moved && g.hit) {
        const id = g.hit.id
        setRevealed((r) => {
          const next = new Set(r)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        })
        return
      }
      const dx = p.x - g.start.x
      const dy = p.y - g.start.y
      if (g.view.scale <= 1 && Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) {
        goTo(index + (dx < 0 ? 1 : -1))
      }
    }
  }

  if (!page) return null
  const allShown = page.masks.length > 0 && page.masks.every((m) => revealed.has(m.id))
  const draftMask = draft ? strokeToMask(draft, thickness, aspect, 'draft') : null

  return (
    <ScreenLayout
      title={set.name}
      onBack={onBack}
      backLabel="スライドの一覧にもどる"
      fill
      sub={
        <Segmented
          label="モード"
          value={mode}
          onChange={(m) => {
            setMode(m)
            setSelected(null)
            setPeek(null)
          }}
          options={[
            { value: 'learn', label: '覚える' },
            { value: 'hide', label: '隠すところを決める' },
          ]}
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <div
          ref={stageRef}
          data-testid="slide-stage"
          className="relative min-h-0 flex-1 touch-none overflow-hidden rounded-2xl"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => onPointerUp(e)}
          onPointerCancel={(e) => onPointerUp(e, true)}
        >
          <div
            ref={pageRef}
            data-testid="slide-page"
            className="absolute border border-line bg-surface"
            style={{
              left: ox,
              top: oy,
              width: pw,
              height: ph,
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              transformOrigin: '0 0',
            }}
          >
            {url && (
              <img src={url} alt={`${index + 1}ページ目`} className="size-full" draggable={false} />
            )}
            {page.masks.map((m) => {
              const open = mode === 'learn' && (revealed.has(m.id) || peek === m.id)
              return (
                <div
                  key={m.id}
                  data-testid="slide-mask"
                  data-open={open || undefined}
                  className={`absolute rounded-sm ${
                    mode === 'hide'
                      ? `bg-sheet/70 ${selected === m.id ? 'ring-2 ring-primary ring-offset-1' : ''}`
                      : open
                        ? 'border-2 border-sheet'
                        : 'bg-sheet'
                  }`}
                  style={{
                    left: `${m.x * 100}%`,
                    top: `${m.y * 100}%`,
                    width: `${m.w * 100}%`,
                    height: `${m.h * 100}%`,
                  }}
                />
              )
            })}
            {draftMask && (
              <div
                className="absolute rounded-sm bg-sheet/50"
                style={{
                  left: `${draftMask.x * 100}%`,
                  top: `${draftMask.y * 100}%`,
                  width: `${draftMask.w * 100}%`,
                  height: `${draftMask.h * 100}%`,
                }}
              />
            )}
          </div>
        </div>

        {/* 道具：覚える＝全部見せる／隠す、隠す＝太さ・1つ戻す・消す */}
        <div className="flex min-h-11 items-center justify-between gap-2">
          {mode === 'learn' ? (
            <>
              <button
                type="button"
                disabled={page.masks.length === 0}
                onClick={() =>
                  setRevealed(allShown ? new Set() : new Set(page.masks.map((m) => m.id)))
                }
                className={toolBtn}
              >
                {allShown ? '全部隠す' : '全部見せる'}
              </button>
              {view.scale > 1 && (
                <button type="button" onClick={() => setView(NO_ZOOM)} className={toolBtn}>
                  元の大きさ
                </button>
              )}
            </>
          ) : (
            <>
              <Segmented
                label="帯の太さ"
                value={thickness}
                onChange={setThickness}
                className="w-40"
                options={[
                  { value: 'thin', label: '細' },
                  { value: 'mid', label: '中' },
                  { value: 'thick', label: '太' },
                ]}
              />
              {selected ? (
                <button
                  type="button"
                  onClick={() => {
                    updateMasks(page.masks.filter((m) => m.id !== selected))
                    setSelected(null)
                  }}
                  className={`${toolBtn} text-danger`}
                >
                  消す
                </button>
              ) : (
                <button
                  type="button"
                  onClick={undo}
                  disabled={history.length === 0}
                  className={toolBtn}
                >
                  <Undo2 aria-hidden className="size-4" />
                  1つ戻す
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            aria-label="前のページ"
            disabled={index === 0}
            onClick={() => goTo(index - 1)}
            className={iconBtn}
          >
            <ChevronLeft aria-hidden className="size-6" />
          </button>
          <span className="min-w-16 text-center text-sm font-bold text-ink tabular-nums">
            {index + 1} / {set.pages.length}
          </span>
          <button
            type="button"
            aria-label="次のページ"
            disabled={index === set.pages.length - 1}
            onClick={() => goTo(index + 1)}
            className={iconBtn}
          >
            <ChevronRight aria-hidden className="size-6" />
          </button>
        </div>
      </div>
    </ScreenLayout>
  )
}
