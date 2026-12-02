import { describe, expect, it } from 'vitest'
import { sliderInputStep, snapProgress } from './progress'

describe('進み具合のスライダー（25% きざみ）', () => {
  it('25% きざみの上ならそのままのきざみ、外なら細かいきざみ', () => {
    expect(sliderInputStep(0)).toBe(25)
    expect(sliderInputStep(75)).toBe(25)
    expect(sliderInputStep(10)).toBe(5)
    expect(sliderInputStep(60)).toBe(5)
  })
  it('きざみの外の値から動かしたら、動かした向きのつぎの 25% にそろえる', () => {
    expect(snapProgress(15, 10)).toBe(25)
    expect(snapProgress(5, 10)).toBe(0)
    expect(snapProgress(35, 30)).toBe(50)
    expect(snapProgress(55, 60)).toBe(50)
  })
  it('25% きざみの値はそのまま', () => {
    expect(snapProgress(50, 25)).toBe(50)
    expect(snapProgress(10, 10)).toBe(10)
  })
})
