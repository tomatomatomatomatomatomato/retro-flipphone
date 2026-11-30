import type { useAuth } from '../auth/useAuth'
import type { ServiceUser } from '../domain/user'

interface Props {
  auth: ReturnType<typeof useAuth>
  dirty: boolean
  beforeLogin: () => boolean
}

export function AuthControls({ auth, dirty, beforeLogin }: Props) {
  const showMessage = auth.status === 'error' || auth.status === 'unconfigured' ||
    auth.status === 'loading' || auth.busy
  return (
    <>
      <div className="auth-actions">
        {auth.signedIn ? (
          <button disabled={auth.busy} onClick={() => void auth.signOut()}>
            로그아웃
          </button>
        ) : (
          <button
            className="primary"
            disabled={auth.busy || auth.status === 'loading' || auth.status === 'unconfigured'}
            title={dirty ? "로그인 전에 꾸미기를 임시 저장합니다." : undefined}
            onClick={() => {
              if (beforeLogin()) void auth.signIn()
            }}
          >
            Google 로그인
          </button>
        )}
        {auth.status === 'error' && auth.signedIn && (
          <button disabled={auth.busy} onClick={() => void auth.retry()}>
            다시 불러오기
          </button>
        )}
      </div>
      {showMessage && <p className="auth-status" role="status">{auth.message}</p>}
    </>
  )
}

export function UserInfoPanel({ user }: { user: ServiceUser | null }) {
  const number = user?.userNumber
  return (
    <section className="panel" aria-label="내 사용자 정보">
      <div className="panel-heading">
        <h3>내 정보</h3>
      </div>
      <dl className="info-list">
        <div>
          <dt>사용자 번호</dt>
          <dd data-testid="user-number">
            {number ? `${number.slice(0, 4)}-${number.slice(4)}` : '—'}
          </dd>
        </div>
        <div>
          <dt>보유 알</dt>
          <dd data-testid="credit-balance">
            {user ? `${user.creditBalance}알` : '—'}
          </dd>
        </div>
      </dl>
    </section>
  )
}
