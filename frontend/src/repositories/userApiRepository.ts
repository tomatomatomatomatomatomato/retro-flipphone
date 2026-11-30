import type { ServiceUser } from '../domain/user'
import { apiBaseUrl } from '../lib/supabaseClient'

export class UserApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function requestUser(
  token: string,
  bootstrap: boolean,
  signal: AbortSignal,
): Promise<ServiceUser> {
  let response: Response
  try {
    response = await fetch(
      `${apiBaseUrl}/api/users/me${bootstrap ? '/bootstrap' : ''}`,
      {
        method: bootstrap ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        cache: 'no-store',
        credentials: 'omit',
      },
    )
  } catch {
    throw new UserApiError(
      0,
      'API에 연결하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.',
    )
  }
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: '세션이 만료되었습니다. 다시 로그인해 주세요.',
      403: 'Google 로그인 또는 API의 허용 주소 설정을 확인해 주세요.',
      404: '사용자 정보가 없습니다. 다시 시도해 주세요.',
      503: '서버에서 사용자 정보를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',
    }
    const payload = await response.json().catch(() => null)
    const detail: unknown = payload?.error?.message
    if (typeof detail === 'string' && detail.trim()) {
      throw new UserApiError(response.status, detail.slice(0, 300))
    }
    throw new UserApiError(
      response.status,
      messages[response.status] ?? '사용자 정보를 불러오지 못했습니다.',
    )
  }
  let data: { user?: ServiceUser }
  try {
    data = await response.json()
  } catch {
    throw new UserApiError(502, '사용자 응답 형식이 올바르지 않습니다.')
  }
  const user = data?.user
  if (
    !user ||
    typeof user.userNumber !== 'string' ||
    !/^[1-9]\d{7}$/.test(user.userNumber) ||
    !Number.isSafeInteger(user.creditBalance) ||
    user.creditBalance < 0
  ) {
    throw new UserApiError(502, '사용자 응답 형식이 올바르지 않습니다.')
  }
  return { userNumber: user.userNumber, creditBalance: user.creditBalance }
}
