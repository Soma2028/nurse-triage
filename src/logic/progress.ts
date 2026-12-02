/** 進み具合のスライダーのきざみ（%） */
export const SLIDER_STEP = 25

/** スライダーの input のきざみ。編集のシートで入れた 10%・30% などのときは、つまみを正しい位置に出せるよう細かくする */
export function sliderInputStep(current: number): number {
  return current % SLIDER_STEP === 0 ? SLIDER_STEP : 5
}

/** きざみの外の値（10% など）から動かしたとき、動かした向きのつぎの 25% にそろえる */
export function snapProgress(next: number, current: number): number {
  if (next === current || next % SLIDER_STEP === 0) return next
  return next > current
    ? Math.ceil(next / SLIDER_STEP) * SLIDER_STEP
    : Math.floor(next / SLIDER_STEP) * SLIDER_STEP
}
