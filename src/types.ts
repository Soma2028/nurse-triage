export type TaskType =
  'rec' | 'proc' | 'pre' | 'osce' | 'exam' | 'report' | 'gw' | 'kokushi' | 'etc'

export type Importance = 1 | 2 | 3

export interface Task {
  id: string // crypto.randomUUID()
  title: string
  type: TaskType
  due: number // 締切（epoch ms）
  estHours: number // 見込み時間（0.5刻み）
  progress: number // 0〜100（10刻み）
  importance: Importance // 低・中・高（成績・単位への影響）
  doneAt?: number // 完了日時
}

/** 今日進めた時間の記録（日付が変わったら数え直す） */
export interface DayLog {
  day: string // YYYY-MM-DD（ローカル時刻）
  hours: number
}

export interface Settings {
  practiceMode: boolean // 実習期間中か（スケジュールに今日以降の印がないときに使う）
  hoursPractice: number // 実習中の1日の作業時間
  hoursNormal: number // 通常期の1日の作業時間
  /** スケジュールの自動判定を「今日だけ」手動で上書きしたもの */
  practiceOverride?: { date: string; on: boolean }
}

/** カレンダーの印。印のない日は通常日。テストの日は、使える時間はふだんと同じで、印だけ付ける */
export type DayKind = 'practice' | 'off' | 'test'

/** 日付キー（ローカル時刻の YYYY-MM-DD）→ 印 */
export type Schedule = Record<string, DayKind>

/** 黒は締切を過ぎた課題（遅れて出すか、先生に連絡するかを決める） */
export type Triage = 'black' | 'red' | 'yellow' | 'green'

export type TriageLabel = '締切過ぎ' | '今すぐ' | '早めに着手' | '計画的に'

/** analyse() の結果。課題1件ぶんの評価値 */
export interface Analysed {
  task: Task
  ms: number // 締切までの残りミリ秒（負なら締切過ぎ）
  days: number // 締切までの日数
  remain: number // 残り作業時間 h
  avail: number // 締切までに使える時間 h
  ratio: number // 逼迫度 = remain / avail
  shortage: number // 締切順に積み上げたときの不足時間 h
  score: number
  triage: Triage
  label: TriageLabel
}

export interface PlanItem {
  task: Task
  triage: Triage
  hours: number // 今日割り当てる時間（0.5h単位）
}

export interface Plan {
  hours: number // 今日使える時間 H
  items: PlanItem[]
  used: number // 割り当てた合計
  free: number // 空き時間 = hours - used
}

/** 時間割の1コマ（授業）。端末の中だけに置き、サーバーには送らない */
export interface ClassSlot {
  name: string
  room?: string
}

/** 時限の時刻（24時間の 'H:MM'） */
export interface Period {
  start: string
  end: string
}

/** 毎週の時間割 */
export interface Timetable {
  /** 1限〜の時刻（PERIOD_COUNT 個） */
  periods: Period[]
  /** 土曜日の列を出すか */
  saturday: boolean
  /** `${曜日 1=月〜6=土}-${時限 1〜}` → 授業 */
  classes: Record<string, ClassSlot>
}

/** 一問一答の1問 */
export interface Card {
  id: string
  q: string // 問題
  a: string // 答え
  /** 「おぼえた」を押した */
  known?: boolean
}

/** 一問一答の科目（問題のまとまり） */
export interface Deck {
  id: string
  name: string
  cards: Card[]
}

/** スライドの上の、隠す帯（ページに対する 0〜1 の割合。画面の大きさや拡大に関係なく同じ場所） */
export interface Mask {
  id: string
  x: number
  y: number
  w: number
  h: number
}

/** スライドの1枚。画像は IndexedDB に、このページの id で置く */
export interface SlidePage {
  id: string
  width: number
  height: number
  masks: Mask[]
}

/** 読み込んだスライドの束（端末の IndexedDB だけに置く） */
export interface SlideSet {
  id: string
  name: string
  createdAt: number
  pages: SlidePage[]
}
