import { useAuth as useClerkAuth, useClerk } from '@clerk/react'
import { useEffect, useState } from 'react'
import {
  AUTH_ERROR_TEXT,
  createPasskey,
  loginWithPasskey,
  prepare,
  type ClerkToken,
  type Prepared,
} from '../auth/passkey'
import { markMigrated } from '../auth/migration'
import { setSignedIn } from '../auth/session'
import { CodeCopy } from './CodeCopy'
import { LoginForm } from './LoginForm'
import { Phrase } from './Phrase'
import { Sheet } from './Sheet'

const primaryBtn =
  'min-h-12 w-full rounded-full bg-primary text-base font-bold text-on-primary transition hover:bg-primary-strong disabled:opacity-60'
const linkBtn =
  'min-h-11 self-center rounded-full px-4 text-sm font-bold text-primary-ink transition hover:bg-primary-soft'

type Step = 'intro' | 'email' | { code: string; userId: string }

/**
 * 前に Clerk（メールの6桁コード）でアカウントを作っていた人に、パスキーへの引き継ぎを一度だけ案内する。
 * パスキーを作ると、同じ ID のアカウントになり、プロフィール・フレンド・保存した課題がそのまま使える。
 * Clerk はこの人のときだけ読み込む（MigrationGate）。「あとで」なら、次に開いたときにまた聞く
 */
export function MigrateFromClerk({ onClose }: { onClose: () => void }) {
  const { isLoaded, isSignedIn, getToken } = useClerkAuth()
  const { signOut } = useClerk()
  const [step, setStep] = useState<Step>('intro')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState<Prepared | null>(null)
  // ほかの端末で引き継ぎ済み（パスキーはもうある）：作らずに、そのパスキーでログインしてもらう
  const [hasPasskey, setHasPasskey] = useState(false)
  const [loginReady, setLoginReady] = useState<Prepared | null>(null)
  const clerk: ClerkToken = () => getToken()

  // Clerk でログイン中なら、パスキーを作る challenge を先に受け取る（iPhone は押してすぐでないと断るため）
  useEffect(() => {
    if (!isSignedIn) return
    let alive = true
    void prepare('register', () => getToken()).then((r) => alive && setReady(r.ok ? r.value : null))
    return () => {
      alive = false
    }
  }, [isSignedIn, getToken])

  const create = async () => {
    setBusy(true)
    setError(null)
    const r = await createPasskey(ready, clerk)
    setBusy(false)
    setReady(null)
    if (!r.ok) {
      if (r.error === 'passkey_exists') {
        setHasPasskey(true)
        // iPhone は押してすぐでないとパスキーの画面を出さないので、ログインの challenge を先に受け取る
        void prepare('login').then((x) => setLoginReady(x.ok ? x.value : null))
      }
      return setError(AUTH_ERROR_TEXT[r.error])
    }
    markMigrated()
    if (r.value.recoveryCode) setStep({ code: r.value.recoveryCode, userId: r.value.userId })
    else finish(r.value.userId)
  }

  const login = async () => {
    setBusy(true)
    setError(null)
    const r = await loginWithPasskey(loginReady)
    setBusy(false)
    setLoginReady(null)
    if (!r.ok) return setError(AUTH_ERROR_TEXT[r.error])
    markMigrated()
    finish(r.value)
  }

  /** 引き継ぎ終わり：画面をパスキーのログインにして、Clerk からはログアウトする */
  const finish = (userId: string) => {
    setSignedIn(userId)
    void signOut().catch(() => {})
    onClose()
  }

  if (typeof step === 'object') {
    return (
      <Sheet open title="復元コード" onClose={() => finish(step.userId)}>
        <div className="ui-text flex flex-col gap-4">
          <p className="px-4 text-sm leading-6 text-ink">
            <Phrase text="パスキーをなくしたときに使うよ。スクショして取っておいてね。" />
          </p>
          <CodeCopy code={step.code} long />
          <button type="button" onClick={() => finish(step.userId)} className={primaryBtn}>
            取っておいた
          </button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet open title="ログインがパスキーに変わったよ" onClose={onClose}>
      {step === 'email' && !isSignedIn ? (
        // Clerk からログアウトしていた人：前のメールのコードでログインしてから引き継ぐ
        <LoginForm onDone={() => setStep('intro')} />
      ) : (
        <div className="ui-text flex flex-col gap-4">
          <p className="px-4 text-sm leading-6 text-ink">
            <Phrase text="Face ID や指紋でログインする、パスキーに変わったよ。パスキーを作ると、プロフィール・フレンド・保存した課題をそのまま使えるよ。" />
          </p>
          {error && (
            <p role="alert" className="px-4 text-sm font-bold text-danger">
              <Phrase text={error} />
            </p>
          )}
          {hasPasskey ? (
            <button type="button" onClick={login} disabled={busy} className={primaryBtn}>
              パスキーでログイン
            </button>
          ) : isSignedIn ? (
            <button type="button" onClick={create} disabled={busy} className={primaryBtn}>
              パスキーを作る
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep('email')}
              disabled={!isLoaded}
              className={primaryBtn}
            >
              {isLoaded ? '前のメールアドレスでログインする' : 'つないでいるよ'}
            </button>
          )}
          <button type="button" onClick={onClose} className={linkBtn}>
            あとで
          </button>
        </div>
      )}
    </Sheet>
  )
}
