import { ApiError, type Env } from './domain/user'
import { authenticate, type AuthFetch } from './middleware/auth'
import { UserRepository } from './repositories/userRepository'
import { bootstrapUser } from './services/userService'

export async function handleRequest(
  request: Request,
  env: Env,
  authFetch: AuthFetch = fetch,
): Promise<Response> {
  const origin = request.headers.get('Origin')
  const allowed = env.ALLOWED_ORIGINS.split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  })
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers })
  if (origin && !allowed.includes(origin))
    return json(
      {
        error: {
          code: 'ORIGIN_DENIED',
          message: '허용되지 않은 요청 출처입니다.',
        },
      },
      403,
    )
  if (origin) headers.set('Access-Control-Allow-Origin', origin)
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers })
  try {
    const path = new URL(request.url).pathname
    if (path !== '/api/users/me' && path !== '/api/users/me/bootstrap')
      throw new ApiError(404, 'NOT_FOUND', '요청한 API가 없습니다.')
    const expected = path.endsWith('/bootstrap') ? 'POST' : 'GET'
    if (request.method !== expected) {
      headers.set('Allow', `${expected}, OPTIONS`)
      throw new ApiError(
        405,
        'METHOD_NOT_ALLOWED',
        '허용되지 않은 요청 방식입니다.',
      )
    }
    const authId = await authenticate(request, env, authFetch)
    const repository = new UserRepository(env.DB)
    const user =
      expected === 'POST'
        ? await bootstrapUser(repository, authId)
        : await repository.findByAuthId(authId)
    if (!user)
      throw new ApiError(404, 'USER_NOT_FOUND', '사용자 등록이 필요합니다.')
    return json({ user })
  } catch (error) {
    const safe =
      error instanceof ApiError
        ? error
        : new ApiError(
            503,
            'DATA_UNAVAILABLE',
            '사용자 정보를 처리하지 못했습니다. 다시 시도해 주세요.',
          )
    return json(
      { error: { code: safe.code, message: safe.message } },
      safe.status,
    )
  }
}

export default {
  fetch: (request: Request, env: Env) => handleRequest(request, env),
}
