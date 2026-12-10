import type { MyProgress } from '../social/progress'
import { DataSync } from './DataSync'
import { DeviceLink } from './DeviceLink'
import { FriendsRefresh } from './FriendsRefresh'
import { ProgressSync } from './ProgressSync'

/**
 * ログインした人の裏の仕事：課題・予定・せっていを保存する・今日の進み具合を送る・
 * 通知の端末にログインを付ける・ホームのフレンドの様子のために一覧を読む。
 * 描くのは、この端末と保存してある課題がちがうときにたずねるシートだけ。
 * main の JS を小さく保つため、App からはこれだけを別のファイルとして読み込む
 */
export function SocialSync({ progress }: { progress: MyProgress }) {
  return (
    <>
      <DataSync />
      <ProgressSync progress={progress} />
      <DeviceLink />
      <FriendsRefresh />
    </>
  )
}
