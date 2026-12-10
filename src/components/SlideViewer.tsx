import {
  ChevronLeft,
  ChevronRight,
  Highlighter,
  Maximize2,
  Minimize2,
  Pencil,
  Undo2,
  X,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  badgePoint,
  clampView,
  handleAt,
  handlePoints,
  maskAt,
  onBadge,
  visibleEdges,
  NO_ZOOM,
  pan,
  pinch,
  resizeMask,
  strokeToMask,
  toFraction,
  type Edge,
  type Point,
  type Thickness,
  type View,
} from '../logic/slideGeometry'
import { fitToText } from '../logic/textFit'
import { getPixels } from '../store/slidePixels'
import { saveSet, useImageUrl } from '../store/slides'
import type { Mask, SlideSet } from '../types'
import { ScreenLayout } from './ScreenLayout'
import { Segmented } from './Segmented'
import { Sheet } from './Sheet'

type Mode = 'learn' | 'hide'

/** これより動いたら、押しただけではなく「なぞった」 */
const MOVE = 8
/** 長押し（ちらっと見る）になるまで */
const LONG_PRESS_MS = 350
/** 左右にこれだけなぞったらページを送る（拡大していないとき） */
const SWIPE = 60

const toolBtn =
  'inline-flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-full border border-line bg-surface px-3 text-sm font-bold whitespace-nowrap text-ink transition hover:bg-paper disabled:opacity-40'
/** 白い丸の、アイコンだけのボタン（44px） */
const toolIconBtn =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink transition hover:bg-paper disabled:opacity-40'
/** 紺の丸いボタン（隠すモードの「完了」） */
const primaryPill =
  'inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-primary px-4 text-sm font-bold whitespace-nowrap text-on-primary transition hover:bg-primary-strong'
const iconBtn =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink transition hover:bg-surface disabled:opacity-30'

/** いまの指の動き（描き直しのたびに作り直さないよう ref に置く） */
type Gesture =
  | { kind: 'none' }
  | { kind: 'pinch'; view: View; a: Point; b: Point }
  | { kind: 'draw'; start: Point; moved: boolean; points: Point[]; hit: Mask | null }
  /** 選んだ帯の端の取っ手を動かしている */
  | { kind: 'resize'; edge: Edge; orig: Mask; current: Mask }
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
 * 隠すモード：1本指でなぞると蛍光ペンのような帯。「自動」では、帯を文字の行にぴったり合わせる（logic/textFit.ts）。
 * 細・中・太を選ぶと、なぞった線のまま。帯を押すと選ばれ、端の取っ手をつまんで直せる・消せる。1つ戻す。
 */
export function SlideViewer({ set, onBack }: { set: SlideSet; onBack: () => void }) {
  const [index, setIndex] = useState(0)
  const [mode, setMode] = useState<Mode>('learn')
  /** 'auto' は文字の行に合わせる（文字が見つからなければ「中」） */
  const [thickness, setThickness] = useState<Thickness | 'auto'>('auto')
  /** 取っ手を動かしている間の帯（離したら保存する） */
  const [resizing, setResizing] = useState<Mask | null>(null)
  /** 大きく見る：見出し・タブ・道具と左右の余白を隠して、スライドを画面いっぱいに出す */
  const [full, setFull] = useState(false)
  const [thicknessOpen, setThicknessOpen] = useState(false)
  /** 覚える ⇄ 帯を描く（「帯を描く」「完了」のボタン） */
  const changeMode = (m: Mode) => {
    setMode(m)
    setSelected(null)
    setPeek(null)
  }
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [full])
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set())
  const [peek, setPeek] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  /** 隠すモードで変える前の帯（1つ戻す）。ページを移ったら空にする */
  const [history, setHistory] = useState<Mask[][]>([])
  const [view, setView] = useState<View>(NO_ZOOM)
  const [draft, setDraft] = useState<Point[] | null>(null)

  const page = set.pages[Math.min(index, set.pages.length - 1)]
  const url = useImageUrl(page?.id)
  // 文字に合わせるのは、指を離したあと（画素を読む間）なので、そのときのいちばん新しい束を使う
  const setRef = useRef(set)
  useEffect(() => {
    setRef.current = set
  })
  // 隠すモードでは、ページの画素を先に読んでおく（指を離したらすぐ合わせられるように）
  useEffect(() => {
    if (mode === 'hide' && page) void getPixels(page.id)
  }, [mode, page])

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
    // 大きく見るに切り替えると枠が作り直されるので、測り直す
  }, [full])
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

  /** そのページの帯を変える（変える前を「1つ戻す」に積む） */
  const updateMasks = (pageId: string, f: (masks: Mask[]) => Mask[]) => {
    const latest = setRef.current
    const target = latest.pages.find((p) => p.id === pageId)
    if (!target) return
    setHistory((h) => [...h, target.masks])
    void saveSet({
      ...latest,
      pages: latest.pages.map((p) => (p.id === pageId ? { ...p, masks: f(p.masks) } : p)),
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
      // 2本目の指：描いている途中・長押し・取っ手はやめて、拡大・移動にする
      clearTimer()
      setDraft(null)
      setPeek(null)
      setResizing(null)
      const [a, b] = [...pointers.current.values()].map(local)
      gesture.current = { kind: 'pinch', view, a, b }
      return
    }
    if (pointers.current.size > 2) return

    const f = frac(p)
    const hit = maskAt(page.masks, f)
    if (mode === 'hide') {
      const sel = page.masks.find((m) => m.id === selected)
      const rect = pageRef.current.getBoundingClientRect()
      // 選んでいる帯の「×」を押した：消す
      if (sel && onBadge(sel, rect, p)) {
        gesture.current = { kind: 'none' }
        pointers.current.delete(e.pointerId)
        updateMasks(page.id, (masks) => masks.filter((m) => m.id !== sel.id))
        setSelected(null)
        return
      }
      // 選んでいる帯の取っ手をつまんだ
      const edge = sel ? handleAt(sel, rect, p) : null
      if (sel && edge) {
        gesture.current = { kind: 'resize', edge, orig: sel, current: sel }
        setResizing(sel)
        return
      }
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
    if (g.kind === 'resize') {
      g.current = resizeMask(g.orig, g.edge, frac(p))
      setResizing(g.current)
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
      setResizing(null)
      return
    }

    if (g.kind === 'resize') {
      setResizing(null)
      const changed = g.current
      if (changed !== g.orig) {
        updateMasks(page.id, (masks) => masks.map((m) => (m.id === changed.id ? changed : m)))
      }
      return
    }
    if (g.kind === 'draw') {
      if (g.moved) {
        void addBand(page.id, g.points)
      } else {
        setDraft(null)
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

  /** なぞった線から帯を作って足す。「自動」なら文字の行に合わせる（文字がなければ、なぞった線のまま「中」） */
  const addBand = async (pageId: string, points: Point[]) => {
    const fallback = strokeToMask(
      points,
      thickness === 'auto' ? 'mid' : thickness,
      aspect,
      crypto.randomUUID(),
    )
    let mask = fallback
    if (thickness === 'auto' && fallback) {
      const pixels = await getPixels(pageId)
      const xs = points.map((q) => q.x)
      const ys = points.map((q) => q.y)
      const fit = pixels
        ? fitToText(pixels, {
            x0: Math.min(...xs),
            x1: Math.max(...xs),
            y0: Math.min(...ys),
            y1: Math.max(...ys),
          })
        : null
      if (fit) mask = { id: fallback.id, ...fit }
    }
    setDraft(null)
    if (!mask) return
    const added = mask
    updateMasks(pageId, (masks) => [...masks, added])
    // 描いたらすぐ選んで、取っ手で直せるようにする
    setSelected(added.id)
  }

  if (!page) return null
  const allShown = page.masks.length > 0 && page.masks.every((m) => revealed.has(m.id))
  const draftMask = draft
    ? strokeToMask(draft, thickness === 'auto' ? 'mid' : thickness, aspect, 'draft')
    : null
  const selectedMask =
    mode === 'hide' ? (resizing ?? page.masks.find((m) => m.id === selected) ?? null) : null

  /** 見えているページの四角（枠の中の座標。「×」の位置に使う） */
  const pageBox = {
    left: ox + view.x,
    top: oy + view.y,
    width: pw * view.scale,
    height: ph * view.scale,
  }
  const badge = selectedMask ? badgePoint(selectedMask, pageBox) : null

  const stage = (
    <div
      ref={stageRef}
      data-testid="slide-stage"
      className={`relative min-h-0 flex-1 touch-none overflow-hidden ${full ? '' : 'rounded-2xl'}`}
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
        {page.masks.map((stored) => {
          const m = resizing && resizing.id === stored.id ? resizing : stored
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
        {/* 選んだ帯の端の取っ手（拡大しても指で押せる大きさのまま） */}
        {selectedMask &&
          visibleEdges(selectedMask, pageBox).map((edge) => {
            const h = handlePoints(selectedMask)[edge]
            return (
              <span
                key={edge}
                data-testid={`slide-handle-${edge}`}
                aria-hidden
                className="absolute size-4 rounded-full border-2 border-primary bg-surface shadow"
                style={{
                  left: `${h.x * 100}%`,
                  top: `${h.y * 100}%`,
                  transform: `translate(-50%, -50%) scale(${1 / view.scale})`,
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

      {/* 選んだ帯を消す「×」（押すのは onPointerDown で受け取る） */}
      {badge && (
        <span
          data-testid="slide-mask-delete"
          aria-hidden
          className="absolute inline-flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ink text-on-primary shadow"
          style={{ left: badge.x, top: badge.y }}
        >
          <X className="size-4" strokeWidth={2.5} />
        </span>
      )}

      {/* 隠すモードで、このページにまだ隠した所がないときだけ、やり方を一言 */}
      {mode === 'hide' && page.masks.length === 0 && !draft && (
        <span className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full border border-line bg-surface px-3 text-xs leading-6 font-bold whitespace-nowrap text-ink">
          隠したい文字を横になぞってね
        </span>
      )}

      {/* ページ番号（スライドの下に小さく） */}
      <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-line bg-surface px-2 text-xs leading-5 font-bold text-ink tabular-nums">
        {index + 1} / {set.pages.length}
      </span>
    </div>
  )

  // ---- 下の道具の列（いつもの画面と、大きく見るで同じ） ----
  const thicknessLabel = { auto: '自動', thin: '細', mid: '中', thick: '太' }[thickness]
  const tools =
    mode === 'learn' ? (
      <>
        <button type="button" onClick={() => changeMode('hide')} className={toolBtn}>
          <Pencil aria-hidden className="size-4" />
          隠す
        </button>
        <button
          type="button"
          disabled={page.masks.length === 0}
          onClick={() => setRevealed(allShown ? new Set() : new Set(page.masks.map((m) => m.id)))}
          className={toolBtn}
        >
          {allShown ? '全部隠す' : '全部見る'}
        </button>
      </>
    ) : (
      <>
        <button type="button" onClick={() => changeMode('learn')} className={primaryPill}>
          完了
        </button>
        <button
          type="button"
          aria-label={`隠す幅：${thicknessLabel}`}
          onClick={() => setThicknessOpen(true)}
          className={toolBtn}
        >
          <Highlighter aria-hidden className="size-4" />
          {thicknessLabel}
        </button>
        <button
          type="button"
          onClick={undo}
          disabled={history.length === 0}
          aria-label="1つ戻す"
          className={toolIconBtn}
        >
          <Undo2 aria-hidden className="size-6" strokeWidth={1.75} />
        </button>
      </>
    )
  const bar = (
    <div className="flex min-h-12 items-center justify-between gap-2">
      <div className="flex items-center gap-1">{tools}</div>
      <div className="flex items-center">
        <button
          type="button"
          aria-label="前のページ"
          disabled={index === 0}
          onClick={() => goTo(index - 1)}
          className={iconBtn}
        >
          <ChevronLeft aria-hidden className="size-6" />
        </button>
        <button
          type="button"
          aria-label="次のページ"
          disabled={index === set.pages.length - 1}
          onClick={() => goTo(index + 1)}
          className={iconBtn}
        >
          <ChevronRight aria-hidden className="size-6" />
        </button>
        <button
          type="button"
          aria-label={full ? '大きく見るのをやめる' : '大きく見る'}
          onClick={() => setFull((f) => !f)}
          className={iconBtn}
        >
          {full ? (
            <Minimize2 aria-hidden className="size-5" />
          ) : (
            <Maximize2 aria-hidden className="size-5" />
          )}
        </button>
      </div>
    </div>
  )

  const thicknessSheet = (
    <Sheet open={thicknessOpen} title="隠す幅" onClose={() => setThicknessOpen(false)}>
      <div className="flex flex-col gap-4">
        <Segmented
          label="隠す幅"
          value={thickness}
          onChange={(t) => {
            setThickness(t)
            setThicknessOpen(false)
          }}
          options={[
            { value: 'auto', label: '自動' },
            { value: 'thin', label: '細' },
            { value: 'mid', label: '中' },
            { value: 'thick', label: '太' },
          ]}
        />
        <p className="ui-text px-4 text-sm leading-6 text-ink">
          自動は、文字の行にぴったり合わせるよ。
          <br />
          細・中・太は、なぞった線のままだよ。
        </p>
      </div>
    </Sheet>
  )

  if (full) {
    // 画面いっぱい。ページは横からすべり込む枠（transform がある）の中なので、body に出す
    return createPortal(
      <div
        role="dialog"
        aria-label={`${set.name}を大きく見る`}
        className="fixed inset-0 z-40 flex flex-col bg-paper pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[max(8px,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)]"
      >
        {stage}
        {/* スライドは幅いっぱい、道具の列だけ左右をあける */}
        <div className="px-2 pt-2">{bar}</div>
        {thicknessSheet}
      </div>,
      document.body,
    )
  }

  return (
    <ScreenLayout
      title={set.name}
      onBack={onBack}
      backLabel="スライドの一覧にもどる"
      fill
      width="wide"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        {stage}
        {bar}
      </div>
      {thicknessSheet}
    </ScreenLayout>
  )
}
