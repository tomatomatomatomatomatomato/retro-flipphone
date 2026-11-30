import type { Session } from '@supabase/supabase-js'
import type { AuthState } from '../domain/user'
import { checkGoogleProvider, supabase } from '../lib/supabaseClient'
import { UserApiError } from '../repositories/userApiRepository'
import { loadServiceUser } from './userService'

let state: AuthState = {
  status: supabase ? 'loading' : 'unconfigured',
  user: null,
  signedIn: false,
  busy: false,
  message: supabase
    ? '로그인 상태를 확인하고 있습니다.'
    : 'Supabase 또는 API 주소 설정을 확인해 주세요. 꾸미기는 계속 사용할 수 있습니다.',
}
const listeners = new Set<() => void>()
let initialized = false
let session: Session | null = null
let sequence = 0
let request: AbortController | null = null
let refreshing = false
let signingOut = false
let activeToken: string | null = null

function publish(next: AuthState) {
  state = next
  listeners.forEach((listener) => listener())
}
function invalidate() {
  sequence++
  request?.abort()
  request = null
  activeToken = null
  return sequence
}
function clearCallbackUrl() {
  const url = new URL(window.location.href)
  for (const name of ['code', 'error', 'error_code', 'error_description'])
    url.searchParams.delete(name)
  if (url.hash.includes('error=') || url.hash.includes('access_token='))
    url.hash = ''
  window.history.replaceState(
    window.history.state,
    '',
    url.pathname + url.search + url.hash,
  )
}

async function acceptSession(next: Session | null, force = false) {
  if (signingOut) return
  if (!force && next?.access_token && next.access_token === activeToken) return
  const keepReady = !force && state.status === 'ready' && next?.user.id === state.accountId
  session = next
  const run = invalidate()
  if (!next) {
    publish({
      status: 'signedOut',
      user: null,
      signedIn: false,
      busy: false,
      message: 'Google 계정으로 로그인하면 내 번호를 발급받을 수 있습니다.',
    })
    return
  }
  activeToken = next.access_token
  request = new AbortController()
  const signal = request.signal
  if (!keepReady) publish({
    status: 'loading',
    user: null,
    signedIn: true,
    busy: false,
    message: '사용자 정보를 불러오고 있습니다.',
  })
  try {
    let user
    try {
      user = await loadServiceUser(next.access_token, signal)
    } catch (error) {
      if (
        !(error instanceof UserApiError) ||
        error.status !== 401 ||
        !supabase ||
        signal.aborted
      )
        throw error
      refreshing = true
      let refreshed
      try {
        refreshed = await supabase.auth.refreshSession()
      } finally {
        refreshing = false
      }
      if (sequence !== run) return
      if (
        refreshed.error ||
        !refreshed.data.session ||
        refreshed.data.session.user.id !== next.user.id
      )
        throw new UserApiError(
          401,
          '세션이 만료되었습니다. 다시 로그인해 주세요.',
        )
      session = refreshed.data.session
      activeToken = session.access_token
      // Only one refresh/retry per load; a repeated 401 is shown to the user.
      user = await loadServiceUser(session.access_token, signal)
    }
    if (sequence === run)
      publish({
        status: 'ready',
        accountId: next.user.id,
        user,
        signedIn: true,
        busy: false,
        message: '사용자 정보를 불러왔습니다.',
      })
  } catch (error) {
    if (sequence === run)
      publish({
        status: 'error',
        user: null,
        signedIn: !!session,
        busy: false,
        message:
          error instanceof Error
            ? error.message
            : '인증 확인에 실패했습니다. 다시 시도해 주세요.',
      })
  }
}

export const authService = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  getSnapshot: () => state,
  getAccountAccessToken(accountId: string) {
    if (state.status !== 'ready' || state.accountId !== accountId || session?.user.id !== accountId)
      throw new Error('계정에 다시 로그인해 주세요.')
    return session.access_token
  },
  getAccessToken(userNumber: string) {
    if (state.status !== 'ready' || state.user?.userNumber !== userNumber || !session)
      throw new Error('문자함을 사용하려면 다시 로그인해 주세요.')
    return session.access_token
  },
  initialize() {
    if (initialized || !supabase) return
    initialized = true
    // The SDK owns PKCE exchange. Events are synchronous; do not await Auth calls inside them.
    supabase.auth.onAuthStateChange((event, next) => {
      if (signingOut || (refreshing && event === 'TOKEN_REFRESHED')) return
      if (event === 'INITIAL_SESSION') return // getSession below handles initialization errors too.
      if (!next || (session && next.user.id !== session.user.id)) {
        invalidate()
        publish({
          status: 'loading',
          user: null,
          signedIn: !!next,
          busy: false,
          message: '로그인 상태를 확인하고 있습니다.',
        })
      }
      void acceptSession(next)
    })
    const start = sequence
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (sequence !== start) return
        const query = new URLSearchParams(window.location.search)
        const fragment = new URLSearchParams(window.location.hash.slice(1))
        const callbackError = query.has('error') ? query : fragment
        const callbackFailed = callbackError.has('error')
        const detail = error?.message ?? callbackError.get('error_description') ??
          callbackError.get('error')
        clearCallbackUrl()
        if (error || callbackFailed) {
          publish({
            status: 'error',
            user: null,
            signedIn: false,
            busy: false,
            message:
              detail ? `로그인이 취소되었거나 실패했습니다. ${detail.slice(0, 300)}` : '로그인에 실패했습니다.',
          })
        } else {
          void acceptSession(data.session)
        }
      })
      .catch((error: unknown) => {
        if (sequence === start)
          publish({
            status: 'error',
            user: null,
            signedIn: false,
            busy: false,
            message:
              error instanceof Error ? `세션을 복원하지 못했습니다. ${error.message}` : '세션을 복원하지 못했습니다.',
          })
      })
  },
  async signIn() {
    if (!supabase || state.busy) return
    invalidate()
    publish({
      ...state,
      user: null,
      busy: true,
      message: 'Google 로그인으로 이동합니다.',
    })
    try {
      await checkGoogleProvider()
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`,
          queryParams: { prompt: 'select_account' },
        },
      })
      if (error) throw error
    } catch (error) {
      publish({
        status: 'error',
        user: null,
        signedIn: !!session,
        busy: false,
        message: error instanceof Error ? `Google 로그인을 시작하지 못했습니다. ${error.message}` : 'Google 로그인을 시작하지 못했습니다.',
      })
    }
  },
  async signOut() {
    if (!supabase || state.busy) return
    const run = invalidate()
    signingOut = true
    publish({
      ...state,
      user: null,
      busy: true,
      message: '로그아웃하고 있습니다.',
    })
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
      session = null
      if (sequence === run)
        publish({
          status: 'signedOut',
          user: null,
          signedIn: false,
          busy: false,
          message: '로그아웃했습니다.',
        })
    } catch (error) {
      if (sequence === run)
        publish({
          status: 'error',
          user: null,
          signedIn: !!session,
          busy: false,
          message:
            error instanceof Error ? `로그아웃에 실패했습니다. ${error.message}` : '로그아웃에 실패했습니다.',
        })
    } finally {
      signingOut = false
    }
  },
  retry() {
    return acceptSession(session, true)
  },
}
