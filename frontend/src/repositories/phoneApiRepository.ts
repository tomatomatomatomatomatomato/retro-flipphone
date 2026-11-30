import type { PhoneDecoration } from '../domain/phone'
import { isPhoneDecoration, isRecord } from '../domain/phoneValidation'
import { apiBaseUrl } from '../lib/supabaseClient'

export class PhoneConflictError extends Error {}

export async function requestAccountPhone(
  token: string,
  signal: AbortSignal,
  update?: { revision: number; decoration: PhoneDecoration },
) {
  const response = await fetch(`${apiBaseUrl}/api/phone-decoration`, {
    method: update ? 'PUT' : 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(update && { 'Content-Type': 'application/json' }),
    },
    body: update && JSON.stringify(update),
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  })
  if (response.status === 409) throw new PhoneConflictError()
  if (!response.ok) throw new Error('계정 꾸미기 요청에 실패했습니다.')
  const payload: unknown = await response.json()
  if (isRecord(payload) && payload.phone === null && !update) return null

  const phone = isRecord(payload) ? payload.phone : null
  if (!isRecord(phone) || typeof phone.revision !== 'number' ||
    !Number.isSafeInteger(phone.revision) || phone.revision <= 0 ||
    typeof phone.savedAt !== 'string' || !Number.isFinite(Date.parse(phone.savedAt)) ||
    !isPhoneDecoration(phone.decoration))
    throw new Error('계정 꾸미기 응답 형식이 올바르지 않습니다.')

  return { revision: phone.revision, savedAt: phone.savedAt, decoration: phone.decoration }
}
