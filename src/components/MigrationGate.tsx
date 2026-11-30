import { lazy, Suspense, useState, type ComponentType, type ReactNode } from 'react'
import { needsMigration } from '../auth/migration'
import { useAuth } from '../auth/session'
import { loadClerkKey } from '../social/config'

/** Clerk と引き継ぎのシートは大きいので、引き継ぎが要る人のときだけ読み込む */
const Migration = lazy(async () => {
  const key = await loadClerkKey()
  if (!key) return { default: (() => null) as ComponentType<{ onClose: () => void }> }
  const [{ SocialRoot }, { MigrateFromClerk }] = await Promise.all([
    import('../social/SocialRoot'),
    import('./MigrateFromClerk'),
  ])
  return {
    default: ({ onClose }: { onClose: () => void }): ReactNode => (
      <SocialRoot clerkKey={key}>
        <MigrateFromClerk onClose={onClose} />
      </SocialRoot>
    ),
  }
})

/**
 * 前に Clerk のアカウントを使っていた人に、パスキーへの引き継ぎを案内する（起動したときに一度）。
 * そうでない人には何もしない（Clerk を読み込まない）
 */
export function MigrationGate() {
  const { isLoaded, isSignedIn } = useAuth()
  const [closed, setClosed] = useState(false)
  if (closed || !isLoaded || !needsMigration(isSignedIn)) return null
  return (
    <Suspense fallback={null}>
      <Migration onClose={() => setClosed(true)} />
    </Suspense>
  )
}
