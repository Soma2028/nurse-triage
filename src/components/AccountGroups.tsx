import { ChevronRight, KeyRound, LogIn, Plus, UserRound, Users } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AUTH_ERROR_TEXT,
  createPasskey,
  deletePasskey,
  listPasskeys,
  newRecoveryCode,
  prepare,
  type PasskeyInfo,
  type Prepared,
} from '../auth/passkey'
import { signOut, useAuth } from '../auth/session'
import { forgetMeta } from '../sync/cloudData'
import { formatDay } from '../utils/format'
import { authedCall } from '../social/api'
import { useSocialAvailable } from '../social/SocialContext'
import { useCheersSeen } from '../social/cheersSeen'
import { useFriends } from '../social/friends'
import { gradeLabel, type ProfileInput } from '../social/profile'
import { saveLocalProfile, useLocalProfile } from '../social/localProfile'
import { useMyProfile } from '../social/useMyProfile'
import { Avatar } from './Avatar'
import { forgetDeviceLink, unlinkThisDevice } from '../social/deviceLink'
import { FriendsPanel } from './FriendsPanel'
import { Group, LinkRow, Row } from './Group'
import { ProfileForm } from './ProfileForm'
import { CodeCopy } from './CodeCopy'
import { PasskeyLogin } from './PasskeyLogin'
import { Sheet } from './Sheet'

const rowBtn =
  'flex min-h-12 w-full items-center gap-3 px-4 text-left text-base text-ink transition hover:bg-paper'

/** プロフィールの1行（アイコン・ニックネーム・学年とひとこと）。なければ「プロフィールを作る」 */
function ProfileRow({ profile, onClick }: { profile: ProfileInput | null; onClick: () => void }) {
  if (!profile) {
    return <LinkRow icon={UserRound} label="プロフィールを作る" onClick={onClick} />
  }
  const sub = [gradeLabel(profile.grade), profile.bio].filter(Boolean).join(' ・ ')
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`プロフィールを直す：${profile.nickname}`}
      className={`${rowBtn} py-3`}
    >
      <Avatar icon={profile.icon} photo={profile.photo} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{profile.nickname}</span>
        {sub && <span className="block truncate text-xs text-ink-muted">{sub}</span>}
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
    </button>
  )
}

/** サーバーのプロフィールから、端末に置く分（フレンドコードなどを除く）を取り出す */
const toInput = (p: ProfileInput): ProfileInput => ({
  nickname: p.nickname,
  icon: p.icon,
  grade: p.grade,
  bio: p.bio,
  photo: p.photo ?? null,
})

/**
 * せっていのいちばん上の「プロフィール」のまとまり。
 * ログインしていなくても、端末の中だけのプロフィールを作って直せる（フレンドには見えない）
 */
export function ProfileGroup({ onOpenFriends }: { onOpenFriends: () => void }) {
  const available = useSocialAvailable()
  return available ? (
    <SignedProfileGroup onOpenFriends={onOpenFriends} />
  ) : (
    <LocalProfileGroup loginRow={<OfflineLoginRow />} />
  )
}

/** ログインできないとき（サーバーにつながらない）の行 */
function OfflineLoginRow() {
  return (
    <LinkRow icon={LogIn} label="ログイン" value="いまはつながらないよ" disabled chevron={false} />
  )
}

/** ログインしていないとき：端末の中のプロフィールと、ログインの行 */
function LocalProfileGroup({ loginRow }: { loginRow: ReactNode }) {
  const local = useLocalProfile()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Group>
        <ProfileRow profile={local} onClick={() => setOpen(true)} />
      </Group>
      <Group>{loginRow}</Group>
      <Sheet
        open={open}
        title={local ? 'プロフィール' : 'プロフィールを作る'}
        onClose={() => setOpen(false)}
      >
        <ProfileForm
          current={local}
          onSave={async (p) => {
            saveLocalProfile(toInput(p))
            return 'ok'
          }}
          onDone={() => setOpen(false)}
        />
      </Sheet>
    </>
  )
}

/** ログインの状態がこれだけたってもわからなければ、つながらないとみなす */
const LOAD_TIMEOUT_MS = 10_000

function SignedProfileGroup({ onOpenFriends }: { onOpenFriends: () => void }) {
  const { isLoaded, isSignedIn } = useAuth()
  const me = useMyProfile()
  const local = useLocalProfile()
  const friends = useFriends(!!me.profile)
  const cheersSeen = useCheersSeen()
  const newCheers = friends.data?.cheers.filter((c) => c.createdAt > cheersSeen).length ?? 0
  const [loginOpen, setLoginOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  /** ログインした直後か。プロフィールがどこにもなければ、作るシートをそのまま開く */
  const [justSignedIn, setJustSignedIn] = useState(false)
  const [gaveUp, setGaveUp] = useState(false)
  /** 端末のプロフィールをサーバーに上げたか（何度も上げないように） */
  const uploaded = useRef(false)

  useEffect(() => {
    if (isLoaded) return
    const id = window.setTimeout(() => setGaveUp(true), LOAD_TIMEOUT_MS)
    return () => window.clearTimeout(id)
  }, [isLoaded])

  // ログイン中：サーバーにプロフィールがなく、端末にあれば、それで作る。
  // サーバーにあれば、端末の分をサーバーの分にそろえる（ログアウトしても同じものが残るように）
  const { status, profile, save } = me
  useEffect(() => {
    if (!isSignedIn || status !== 'ready') return
    if (!profile) {
      if (local && !uploaded.current) {
        uploaded.current = true
        void save(toInput(local))
      }
      return
    }
    const next = toInput(profile)
    if (JSON.stringify(next) !== JSON.stringify(local)) saveLocalProfile(next)
  }, [isSignedIn, status, profile, local, save])

  // ログインを確かめている間（Clerk の読み込み中）は、前のプロフィールとフレンドの行をそのまま出しておく。
  // 「ログインしてフレンドとつながる」を一瞬出してから行が入れ替わり、下の行がずれないように
  if (!isLoaded && !gaveUp && me.pending) {
    return (
      <>
        <Group>
          <ProfileRow profile={me.pending} onClick={() => {}} />
        </Group>
        <Group>
          <LinkRow icon={Users} label="フレンド" onClick={onOpenFriends} />
        </Group>
      </>
    )
  }

  if (!isSignedIn || (!isLoaded && gaveUp)) {
    const offline = !isLoaded && gaveUp
    return (
      <>
        <LocalProfileGroup
          loginRow={
            offline ? (
              <OfflineLoginRow />
            ) : (
              <LinkRow
                icon={LogIn}
                label="ログインしてフレンドとつながる"
                value={isLoaded ? undefined : 'つないでいるよ'}
                disabled={!isLoaded}
                onClick={() => setLoginOpen(true)}
              />
            )
          }
        />
        <Sheet open={loginOpen} title="ログイン" onClose={() => setLoginOpen(false)}>
          <PasskeyLogin
            onDone={() => {
              setLoginOpen(false)
              setJustSignedIn(true)
            }}
          />
        </Sheet>
      </>
    )
  }

  const sheetOpen =
    profileOpen || (justSignedIn && status === 'ready' && profile === null && !local)
  const closeProfile = () => {
    setProfileOpen(false)
    setJustSignedIn(false)
  }

  const incoming = friends.data?.incoming.length ?? 0
  const friendsValue =
    incoming > 0
      ? `申請 ${incoming}`
      : newCheers > 0
        ? `応援 ${newCheers}`
        : friends.data
          ? `${friends.data.friends.length}人`
          : undefined

  let row
  if (status === 'error') {
    row = (
      <button type="button" onClick={() => void me.reload()} className={rowBtn}>
        <span className="min-w-0 flex-1">読み込めなかったよ</span>
        <span className="text-sm font-bold text-primary-ink">もう一度</span>
      </button>
    )
  } else if (status === 'loading' || (!profile && local)) {
    // 読み込み中・端末のプロフィールを上げている間は、端末の分を出しておく
    row = local ? (
      <ProfileRow profile={local} onClick={() => setProfileOpen(true)} />
    ) : (
      <Row label="プロフィール">
        <span className="pr-2 text-sm text-ink-muted">読み込んでいるよ</span>
      </Row>
    )
  } else {
    row = <ProfileRow profile={profile} onClick={() => setProfileOpen(true)} />
  }

  return (
    <>
      <Group>{row}</Group>
      {profile && (
        <Group>
          <LinkRow
            icon={Users}
            label="フレンド"
            value={friendsValue}
            strong={incoming > 0 || newCheers > 0}
            onClick={onOpenFriends}
          />
        </Group>
      )}
      <Sheet
        open={sheetOpen}
        title={profile ? 'プロフィール' : 'プロフィールを作る'}
        onClose={closeProfile}
      >
        <ProfileForm current={profile ?? local} onSave={save} onDone={closeProfile} />
      </Sheet>
    </>
  )
}

/** せっていのフレンドのページの中身。開くたびに一覧を読み直す */
export function FriendsPage({ onGone }: { onGone: () => void }) {
  const { isLoaded, isSignedIn } = useAuth()
  const me = useMyProfile()
  const friends = useFriends(!!me.profile)
  const profile = me.profile

  // ログアウトしたら、このページにはいられないので、せっていに戻る
  useEffect(() => {
    if (isLoaded && !isSignedIn) onGone()
  }, [isLoaded, isSignedIn, onGone])

  if (!profile) {
    return <p className="px-4 text-sm text-ink-muted">読み込んでいるよ</p>
  }
  return (
    <FriendsPanel
      data={friends.data}
      error={friends.error}
      act={friends.act}
      reload={friends.load}
      shareProgress={profile.shareProgress !== false}
      onShareProgress={me.setShare}
    />
  )
}

/** せっていに置く「アカウント」の行（ログインしているときだけ）。押すとアカウントのページ */
export function AccountRow({ onOpen }: { onOpen: () => void }) {
  const available = useSocialAvailable()
  return available ? <SignedAccountRow onOpen={onOpen} /> : null
}

function SignedAccountRow({ onOpen }: { onOpen: () => void }) {
  const { isSignedIn } = useAuth()
  if (!isSignedIn) return null
  return <LinkRow icon={KeyRound} label="アカウント" onClick={onOpen} />
}

type Confirm =
  | { kind: 'signOut' }
  | { kind: 'delete' }
  | { kind: 'passkey'; passkey: PasskeyInfo }
  | { kind: 'newCode' }
  | { kind: 'code'; code: string }
  | null

const primaryBtn =
  'min-h-12 rounded-full bg-primary text-base font-bold text-on-primary transition hover:bg-primary-strong disabled:opacity-60'
const dangerBtn =
  'min-h-12 rounded-full bg-danger text-base font-bold text-on-primary transition hover:opacity-90 disabled:opacity-60'
const cancelBtn =
  'min-h-12 rounded-full border border-line bg-surface text-base font-bold text-ink transition hover:bg-paper'

/** パスキーの行の下の一言（「作った日 11/30(月)・最後に使った日 12/1(火)」） */
function passkeyDates(p: PasskeyInfo) {
  const made = `作った日 ${formatDay(p.createdAt)}`
  return p.lastUsedAt ? `${made}・最後に使った日 ${formatDay(p.lastUsedAt)}` : made
}

/**
 * せっていのアカウントのページ：パスキー（一覧・足す・消す。最後の1つは消せない）・
 * 復元コードを作り直す・ログアウト・退会（どれももう一度たずねる）
 */
export function AccountPage({ onGone }: { onGone: () => void }) {
  const { isLoaded, isSignedIn, getToken } = useAuth()
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [passkeys, setPasskeys] = useState<PasskeyInfo[] | null>(null)
  // パスキーを足すときの challenge（iPhone は押してすぐでないとパスキーの画面を出さないので、先に受け取る）
  const [ready, setReady] = useState<Prepared | null>(null)
  const close = () => {
    setConfirm(null)
    setError(null)
  }

  // ログアウト・退会したら、せっていに戻る
  useEffect(() => {
    if (isLoaded && !isSignedIn) onGone()
  }, [isLoaded, isSignedIn, onGone])

  useEffect(() => {
    if (!isSignedIn) return
    let alive = true
    void listPasskeys().then((list) => alive && setPasskeys(list))
    void prepare('register').then((r) => alive && setReady(r.ok ? r.value : null))
    return () => {
      alive = false
    }
  }, [isSignedIn])

  const addPasskey = async () => {
    setError(null)
    setBusy(true)
    const r = await createPasskey(ready)
    setBusy(false)
    setReady(null)
    void prepare('register').then((x) => setReady(x.ok ? x.value : null))
    if (!r.ok) return setError(AUTH_ERROR_TEXT[r.error])
    setPasskeys(await listPasskeys())
  }

  const removePasskey = async (p: PasskeyInfo) => {
    setBusy(true)
    const r = await deletePasskey(p.id)
    setBusy(false)
    if (r === 'last') return setError('最後のパスキーは消せないよ。')
    if (!r) return setError(AUTH_ERROR_TEXT.offline)
    setPasskeys(r)
    close()
  }

  const remakeCode = async () => {
    setBusy(true)
    const code = await newRecoveryCode()
    setBusy(false)
    if (!code) return setError(AUTH_ERROR_TEXT.offline)
    setConfirm({ kind: 'code', code })
  }

  const deleteAccount = async () => {
    setBusy(true)
    setError(null)
    const r = await authedCall(() => getToken(), 'DELETE', '/api/account')
    if (!r.ok) {
      setBusy(false)
      return setError('うまく消せなかったよ。電波のいいところで、もう一度試してね。')
    }
    forgetDeviceLink()
    forgetMeta() // 次にログインした人とは、そろえ直す
    saveLocalProfile(null) // 退会したら、端末に置いたプロフィールも消す
    await signOut()
    setBusy(false)
    close()
  }

  const only = (passkeys?.length ?? 0) <= 1

  return (
    <>
      <div className="flex flex-col gap-6">
        <Group label="パスキー">
          {passkeys === null ? (
            <p className="flex min-h-12 items-center px-4 text-sm text-ink-muted">
              読み込んでいるよ
            </p>
          ) : (
            passkeys.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setError(null)
                  setConfirm({ kind: 'passkey', passkey: p })
                }}
                className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition hover:bg-paper"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base text-ink">{p.name}</span>
                  <span className="block truncate text-xs text-ink-muted">{passkeyDates(p)}</span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
              </button>
            ))
          )}
          <LinkRow
            icon={Plus}
            label="パスキーを足す"
            chevron={false}
            disabled={busy}
            onClick={addPasskey}
          />
        </Group>
        {error && confirm === null && (
          <p role="alert" className="-mt-4 px-4 text-sm font-bold text-danger">
            {error}
          </p>
        )}
        <Group>
          <LinkRow label="復元コードを作り直す" onClick={() => setConfirm({ kind: 'newCode' })} />
        </Group>
        <Group>
          <LinkRow
            label="ログアウト"
            chevron={false}
            onClick={() => setConfirm({ kind: 'signOut' })}
          />
          <LinkRow label="退会する" danger onClick={() => setConfirm({ kind: 'delete' })} />
        </Group>
      </div>

      <Sheet
        open={confirm?.kind === 'passkey'}
        title={confirm?.kind === 'passkey' ? `「${confirm.passkey.name}」のパスキー` : ''}
        onClose={close}
      >
        {confirm?.kind === 'passkey' && (
          <div className="flex flex-col gap-4">
            <p className="text-sm leading-6 text-ink">{passkeyDates(confirm.passkey)}</p>
            {only ? (
              <p className="text-sm leading-6 text-ink">最後のパスキーは消せないよ。</p>
            ) : (
              <>
                <p className="text-sm leading-6 text-ink">
                  消すと、このパスキーではログインできなくなるよ。
                </p>
                {error && (
                  <p role="alert" className="text-sm font-bold text-danger">
                    {error}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => removePasskey(confirm.passkey)}
                  disabled={busy}
                  className={dangerBtn}
                >
                  消す
                </button>
              </>
            )}
            <button type="button" onClick={close} className={cancelBtn}>
              {only ? '閉じる' : 'やめる'}
            </button>
          </div>
        )}
      </Sheet>

      <Sheet open={confirm?.kind === 'newCode'} title="復元コードを作り直す？" onClose={close}>
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-6 text-ink">作り直すと、前のコードは使えなくなるよ。</p>
          {error && (
            <p role="alert" className="text-sm font-bold text-danger">
              {error}
            </p>
          )}
          <button type="button" onClick={remakeCode} disabled={busy} className={primaryBtn}>
            作り直す
          </button>
          <button type="button" onClick={close} className={cancelBtn}>
            やめる
          </button>
        </div>
      </Sheet>

      <Sheet open={confirm?.kind === 'code'} title="新しい復元コード" onClose={close}>
        {confirm?.kind === 'code' && (
          <div className="flex flex-col gap-4">
            <p className="text-sm leading-6 text-ink">
              パスキーをなくしたときに使うよ。スクショして取っておいてね。
            </p>
            <CodeCopy code={confirm.code} long />
            <button type="button" onClick={close} className={primaryBtn}>
              取っておいた
            </button>
          </div>
        )}
      </Sheet>

      <Sheet open={confirm?.kind === 'signOut'} title="ログアウトする？" onClose={close}>
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-6 text-ink">
            課題はこの端末に残るよ。またログインすると、保存とフレンドの機能が使えるよ。
          </p>
          <button
            type="button"
            onClick={async () => {
              // この端末にもう応援の通知が届かないよう、先にログインを外す
              await unlinkThisDevice(() => getToken())
              await signOut()
              close()
            }}
            className={primaryBtn}
          >
            ログアウト
          </button>
          <button type="button" onClick={close} className={cancelBtn}>
            やめる
          </button>
        </div>
      </Sheet>

      <Sheet open={confirm?.kind === 'delete'} title="退会する？" onClose={close}>
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-6 text-ink">
            プロフィールとフレンド、保存してある課題、パスキーが消えて、もとに戻せないよ。課題はこの端末に残るよ。
          </p>
          {error && (
            <p role="alert" className="text-sm font-bold text-danger">
              {error}
            </p>
          )}
          <button type="button" onClick={deleteAccount} disabled={busy} className={dangerBtn}>
            退会する
          </button>
          <button type="button" onClick={close} className={cancelBtn}>
            やめる
          </button>
        </div>
      </Sheet>
    </>
  )
}
