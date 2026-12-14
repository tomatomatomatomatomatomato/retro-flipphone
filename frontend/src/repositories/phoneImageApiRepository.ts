import { apiBaseUrl } from '../lib/supabaseClient'
import { authService } from '../services/authService'
import { imageLimits, imageTypes, isImageId } from '../domain/phoneImages'
import { isRecord } from '../domain/phoneValidation'

export interface PhoneImage {
  id: string
  contentType: string
  byteSize: number
  state: 'ready' | 'deleting'
}

function isPhoneImage(value: unknown): value is PhoneImage {
  return isRecord(value) && isImageId(value.id) &&
    (value.state === 'ready' || value.state === 'deleting') &&
    imageTypes.some((type) => type === value.contentType) &&
    typeof value.byteSize === 'number' && Number.isSafeInteger(value.byteSize) &&
    value.byteSize > 0 && value.byteSize <= imageLimits.fileBytes
}

const invalidResponse = () => new Error('이미지 응답 형식을 확인할 수 없습니다.')

async function request(owner: string, path: string, signal: AbortSignal, method = 'GET', file?: File) {
  const response = await fetch(`${apiBaseUrl}/api/phone-images${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${authService.getAccountAccessToken(owner)}`,
      ...(file && { 'Content-Type': file.type }),
    },
    body: file,
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(data?.error?.message ?? '이미지 요청에 실패했습니다.')
  }
  return response
}

export const phoneImageApi = {
  async list(owner: string, signal: AbortSignal) {
    const response = await request(owner, '', signal)
    const payload: unknown = await response.json()
    if (!isRecord(payload) || !Array.isArray(payload.images) || !payload.images.every(isPhoneImage))
      throw invalidResponse()
    return payload.images
  },
  async read(owner: string, id: string, signal: AbortSignal) {
    return (await request(owner, `/${id}`, signal)).blob()
  },
  async upload(owner: string, file: File, signal: AbortSignal) {
    const response = await request(owner, '', signal, 'POST', file)
    const payload: unknown = await response.json()
    if (!isRecord(payload) || !isPhoneImage(payload.image)) throw invalidResponse()
    return payload.image
  },
  async remove(owner: string, id: string, signal: AbortSignal) {
    await request(owner, `/${id}`, signal, 'DELETE')
  },
}
