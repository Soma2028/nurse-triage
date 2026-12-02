import { KeyRound } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  AUTH_ERROR_TEXT,
  createPasskey,
  loginWithPasskey,
  prepare,
  recoverWithCode,
  revokeOthers,
  type AuthError,
  type Prepared,
} from '../auth/passkey'
import { setSignedIn } from '../auth/session'
import { CodeCopy } from './CodeCopy'
import { Group } from './Group'
import { Phrase } from './Phrase'

const primaryBtn =
  'min-h-12 w-full rounded-full bg-primary text-base font-bold text-on-primary transition hover:bg-primary-strong disabled:opacity-60'
const plainBtn =
  'min-h-12 w-full rounded-full border border-line bg-surface text-base font-bold text-ink transition hover:bg-paper disabled:opacity-60'
const linkBtn =
  'min-h-11 self-center rounded-full px-4 text-sm font-bold text-primary-ink transition hover:bg-primary-soft'

type Step =
  | { kind: 'choose' }
  | { kind: 'recover' }
  /** 復元コードで入った：新しいパスキーを作ってもらう */
  | { kind: 'recover-new' }
  /** 復元のあと：ほかの端末のログインを切るか（なくしたパスキーは、新しいパスキーと置きかわって使えなくなった） */
  | { kind: 'revoke'; passkeyId: string; code: string | undefined }
  /** 復元コードを見せる（一度だけ） */
  | { kind: 'code'; code: string }

/**
 * パスキーでのログイン（はじめの画面・せっていのログインで共通。シートの中に置く）。
 * アカウントを作る・ログイン・復元コード。終わったら onDone
 */
export function PasskeyLogin({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'choose' })
  /** ログインできた人。画面を「ログイン中」にするのは、復元コードを見せ終わってから */
  const [userId, setUserId] = useState<string | null>(null)
  const finish = (id: string | null = userId) => {
    pending.current = null
    if (id) setSignedIn(id)
    onDone()
  }
  // 復元コードを見ている途中でシートを ✕ で閉じても、サーバーではもうログインしているので、画面もそろえる
  const pending = useRef<string | null>(null)
  useEffect(() => {
    pending.current = userId
  }, [userId])
  useEffect(
    () => () => {
      if (pending.current) setSignedIn(pending.current)
    },
    [],
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [code, setCode] = useState('')
  // iPhone は「押してすぐ」でないとパスキーの画面を出さないので、challenge を先に受け取っておく
  const [ready, setReady] = useState<{ register: Prepared | null; login: Prepared | null }>({
    register: null,
    login: null,
  })

  useEffect(() => {
    let alive = true
    if (step.kind === 'choose') {
      void Promise.all([prepare('register'), prepare('login')]).then(([r, l]) => {
        if (alive) setReady({ register: r.ok ? r.value : null, login: l.ok ? l.value : null })
      })
    } else if (step.kind === 'recover-new') {
      // 復元コードで入ったので、この人のパスキーを作る challenge
      void prepare('register').then((r) => {
        if (alive) setReady((x) => ({ ...x, register: r.ok ? r.value : null }))
      })
    }
    return () => {
      alive = false
    }
  }, [step.kind])

  const show = (e: AuthError) => setError(AUTH_ERROR_TEXT[e])

  const create = async () => {
    setBusy(true)
    setError(null)
    const r = await createPasskey(ready.register)
    setBusy(false)
    setReady((x) => ({ ...x, register: null }))
    if (!r.ok) return show(r.error)
    setUserId(r.value.userId)
    if (step.kind === 'recover-new') {
      setStep({ kind: 'revoke', passkeyId: r.value.passkeyId, code: r.value.recoveryCode })
    } else if (r.value.recoveryCode) {
      setStep({ kind: 'code', code: r.value.recoveryCode })
    } else {
      finish(r.value.userId)
    }
  }

  const login = async () => {
    setBusy(true)
    setError(null)
    const r = await loginWithPasskey(ready.login)
    setBusy(false)
    setReady((x) => ({ ...x, login: null }))
    if (!r.ok) return show(r.error)
    finish(r.value)
  }

  const recover = async (e: FormEvent) => {
    e.preventDefault()
    if (!code.trim()) return
    setBusy(true)
    setError(null)
    const r = await recoverWithCode(code)
    setBusy(false)
    if (!r.ok) return show(r.error)
    setUserId(r.value)
    setCode('')
    setStep({ kind: 'recover-new' })
  }

  const afterRevoke = async (revoke: boolean) => {
    if (step.kind !== 'revoke') return
    if (revoke) {
      setBusy(true)
      const ok = await revokeOthers(step.passkeyId)
      setBusy(false)
      if (!ok) return setError(AUTH_ERROR_TEXT.failed)
    }
    if (step.code) setStep({ kind: 'code', code: step.code })
    else finish()
  }

  const errorLine = error && (
    <p role="alert" className="px-4 text-sm font-bold text-danger">
      <Phrase text={error} />
    </p>
  )

  if (step.kind === 'code') {
    return (
      <div className="ui-text flex flex-col gap-4">
        <p className="px-4 text-sm leading-6 text-ink">
          <b className="block text-base">復元コード</b>
          <Phrase text="パスキーをなくしたときに使うよ。スクショして取っておいてね。" />
        </p>
        <CodeCopy code={step.code} long />
        <p className="px-4 text-xs leading-5 text-ink-muted">
          <Phrase text="このコードは、いまだけ見られるよ。ほかの人には見せないでね。" />
        </p>
        <button type="button" onClick={() => finish()} className={primaryBtn}>
          取っておいた
        </button>
      </div>
    )
  }

  if (step.kind === 'revoke') {
    return (
      <div className="ui-text flex flex-col gap-4">
        <p className="px-4 text-sm leading-6 text-ink">
          <b className="block text-base">ほかの端末のログインを切る？</b>
          <Phrase text="前のパスキーは、もう使えなくなったよ。iPhone をなくしたときは、ログインも切ってね。" />
        </p>
        {errorLine}
        <button
          type="button"
          onClick={() => afterRevoke(true)}
          disabled={busy}
          className={primaryBtn}
        >
          切る
        </button>
        <button
          type="button"
          onClick={() => afterRevoke(false)}
          disabled={busy}
          className={plainBtn}
        >
          そのままにする
        </button>
      </div>
    )
  }

  if (step.kind === 'recover-new') {
    return (
      <div className="ui-text flex flex-col gap-4">
        <p className="px-4 text-sm leading-6 text-ink">
          <b className="block text-base">復元コードで入ったよ</b>
          <Phrase text="この端末で使う、新しいパスキーを作ってね。前のパスキーと置きかわるよ。" />
        </p>
        {errorLine}
        <button type="button" onClick={create} disabled={busy} className={primaryBtn}>
          新しいパスキーを作る
        </button>
      </div>
    )
  }

  if (step.kind === 'recover') {
    return (
      <form className="ui-text flex flex-col gap-4" onSubmit={recover}>
        <Group>
          <input
            aria-label="復元コード"
            className="min-h-12 w-full min-w-0 bg-transparent px-4 text-base tracking-wide text-ink uppercase placeholder:text-ink-muted placeholder:normal-case focus:outline-none"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="復元コード　例：ABCD-EFGH-JKLM"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </Group>
        {errorLine}
        <button type="submit" disabled={busy || !code.trim()} className={primaryBtn}>
          入る
        </button>
        <button type="button" onClick={() => setStep({ kind: 'choose' })} className={linkBtn}>
          もどる
        </button>
      </form>
    )
  }

  return (
    <div className="ui-text flex flex-col gap-4">
      <div className="flex items-start gap-3 px-4">
        <KeyRound aria-hidden className="mt-1 size-5 shrink-0 text-ink" />
        <p className="text-sm leading-6 text-ink">
          <Phrase text="パスキーは、Face ID や指紋でログインするしくみだよ。パスワードもメールアドレスもいらないよ。" />
        </p>
      </div>
      {errorLine}
      <button type="button" onClick={create} disabled={busy} className={primaryBtn}>
        パスキーでアカウントを作る
      </button>
      <button type="button" onClick={login} disabled={busy} className={plainBtn}>
        パスキーでログイン
      </button>
      <button
        type="button"
        onClick={() => {
          setError(null)
          setStep({ kind: 'recover' })
        }}
        className={linkBtn}
      >
        復元コードでログイン
      </button>
    </div>
  )
}
