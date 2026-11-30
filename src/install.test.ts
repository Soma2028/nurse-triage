import { describe, expect, it } from 'vitest'
import { installTarget, isLine } from './install'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const IPAD =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'
const PC =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
const LINE = `${IPHONE} Line/14.0.0`

const env = (userAgent: string, maxTouchPoints = 5, standalone = false) => ({
  userAgent,
  maxTouchPoints,
  standalone,
})

describe('ホーム画面に追加の案内', () => {
  it('スマホのブラウザなら、その端末の案内', () => {
    expect(installTarget(env(IPHONE))).toBe('ios')
    expect(installTarget(env(IPAD))).toBe('ios')
    expect(installTarget(env(ANDROID))).toBe('android')
  })

  it('LINE などのアプリの中のブラウザなら、ブラウザで開き直す案内', () => {
    expect(installTarget(env(LINE))).toBe('inapp')
    expect(isLine(LINE)).toBe(true)
    expect(isLine(IPHONE)).toBe(false)
  })

  it('ホーム画面から開いたとき・PC では出さない', () => {
    expect(installTarget(env(IPHONE, 5, true))).toBeNull()
    expect(installTarget(env(PC, 0))).toBeNull()
    expect(installTarget(env(IPAD, 0))).toBeNull() // 指で操作しない Mac
  })
})
