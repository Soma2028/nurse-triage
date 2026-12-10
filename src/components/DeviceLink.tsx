import { useAuth } from '../auth/session'
import { useEffect } from 'react'
import { authedCall } from '../social/api'
import { readDeviceLink, saveDeviceLink } from '../social/deviceLink'
import { usePushState } from '../sync/pushState'

/**
 * 通知をオンにしている端末に、ログインした人を付ける（応援を通知で届けるため）。何も描かない。
 * SocialSync の中に置く
 */
export function DeviceLink() {
  const { isSignedIn, userId } = useAuth()
  const { enabled, deviceId, secret } = usePushState()

  useEffect(() => {
    if (!isSignedIn || !userId || !enabled || !deviceId || !secret) return
    const key = `${userId}:${deviceId}`
    if (readDeviceLink() === key) return
    let alive = true
    void authedCall('POST', '/api/device', { deviceId, secret }).then((r) => {
      // 付けられなければ、次に開いたときにまた付ける
      if (alive && r.ok) saveDeviceLink(key)
    })
    return () => {
      alive = false
    }
  }, [isSignedIn, userId, enabled, deviceId, secret])

  return null
}
