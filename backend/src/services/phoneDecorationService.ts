import { isPhoneDecoration, isRecord } from '../../../frontend/src/domain/phoneValidation'
import { ApiError } from '../domain/user'
import type { PhoneDecorationRepository } from '../repositories/phoneDecorationRepository'

const byteLimit = 32 * 1024

async function readPayload(request: Request): Promise<unknown> {
  if (!request.body) return null
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
  let size = 0
  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > byteLimit) {
        void reader.cancel().catch(() => {})
        throw new ApiError(413, 'PHONE_TOO_LARGE', '꾸미기 데이터가 너무 큽니다.')
      }
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode()) as unknown
  } catch (error) {
    if (error instanceof ApiError) throw error
    return null
  } finally {
    reader.releaseLock()
  }
}

export async function saveDecoration(
  repository: PhoneDecorationRepository,
  authId: string,
  request: Request,
) {
  const payload = await readPayload(request)
  if (!isRecord(payload) || typeof payload.revision !== 'number' ||
    !Number.isSafeInteger(payload.revision) || payload.revision < 0 ||
    !isPhoneDecoration(payload.decoration)) {
    throw new ApiError(400, 'INVALID_PHONE', '꾸미기 데이터의 형식이 올바르지 않습니다.')
  }
  const { designId, colorId, wallpaperId, stickers } = payload.decoration
  const decoration = {
    designId, colorId, wallpaperId,
    stickers: stickers.map(({ id, catalogId, surface, x, y, rotation, size }) => ({
      id, catalogId, surface, x, y, rotation, size,
    })),
  }
  const saved = await repository.save(authId, JSON.stringify(decoration), payload.revision)
  if (!saved)
    throw new ApiError(409, 'PHONE_CONFLICT', '다른 창에서 저장된 꾸미기가 있습니다.')
  return { ...saved, decoration }
}
