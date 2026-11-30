import { ApiError, type Env } from '../domain/user'

export type AuthFetch = typeof fetch

export async function authenticate(
  request: Request,
  env: Env,
  authFetch: AuthFetch = fetch,
): Promise<string> {
  const authorization = request.headers.get('Authorization')
  if (
    !authorization ||
    !/^Bearer [^\s]+$/i.test(authorization) ||
    authorization.length > 16384
  ) {
    throw new ApiError(401, 'UNAUTHORIZED', '로그인이 필요합니다.')
  }
  let url: URL
  try {
    url = new URL(env.SUPABASE_URL)
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      !env.SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_')
    )
      throw new Error()
  } catch {
    throw new ApiError(503, 'AUTH_CONFIG', '인증 서버 설정을 확인해 주세요.')
  }
  let response: Response
  try {
    // Same authenticated endpoint used by supabase.auth.getUser(token).
    // Never decode-and-trust a client JWT or accept a client-supplied user ID.
    response = await authFetch(new URL('/auth/v1/user', url), {
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: authorization,
      },
      signal: AbortSignal.timeout(8000),
      // Workerd supports manual or follow. Keep credentials on this request only.
      redirect: 'manual',
    })
  } catch {
    throw new ApiError(
      503,
      'AUTH_UNAVAILABLE',
      '인증 서버에 연결하지 못했습니다. 다시 시도해 주세요.',
    )
  }
  if (response.status === 401 || response.status === 403)
    throw new ApiError(
      401,
      'UNAUTHORIZED',
      '세션이 만료되었거나 유효하지 않습니다.',
    )
  if (!response.ok)
    throw new ApiError(
      503,
      'AUTH_UNAVAILABLE',
      '인증 확인에 실패했습니다. 다시 시도해 주세요.',
    )
  let user: {
    id?: unknown
    is_anonymous?: unknown
    identities?: { provider?: string }[]
  }
  try {
    user = await response.json()
  } catch {
    throw new ApiError(
      503,
      'AUTH_UNAVAILABLE',
      '인증 응답을 확인할 수 없습니다.',
    )
  }
  if (
    !user ||
    typeof user.id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      user.id,
    )
  ) {
    throw new ApiError(
      401,
      'UNAUTHORIZED',
      '사용자 인증 정보가 유효하지 않습니다.',
    )
  }
  if (
    user.is_anonymous ||
    !Array.isArray(user.identities) ||
    !user.identities.some((identity) => identity?.provider === 'google')
  ) {
    throw new ApiError(
      403,
      'GOOGLE_REQUIRED',
      'Google 계정으로 로그인해 주세요.',
    )
  }
  return user.id
}
