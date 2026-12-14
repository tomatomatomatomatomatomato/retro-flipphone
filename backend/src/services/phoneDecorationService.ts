import { isPhoneDecoration, isRecord } from '../../../frontend/src/domain/phoneValidation'
import type { ModelDecoration } from '../../../frontend/src/domain/phone'
import { ApiError } from '../domain/user'
import type { PhoneDecorationRepository } from '../repositories/phoneDecorationRepository'

const byteLimit = 256 * 1024

function cleanModel({ designId, colorId, wallpaperId, customWallpaper, stickers }: ModelDecoration) {
  return {
    designId, colorId, wallpaperId,
    customWallpaper: customWallpaper && {
      assetId: customWallpaper.assetId, fit: customWallpaper.fit, zoom: customWallpaper.zoom,
      x: customWallpaper.x, y: customWallpaper.y,
    },
    stickers: stickers.map(({ id, catalogId, surface, x, y, rotation, size }) => ({
      id, catalogId, surface, x, y, rotation, size,
    })),
  }
}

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
  const { otherModels } = payload.decoration
  const decoration = {
    ...cleanModel(payload.decoration),
    otherModels: otherModels && Object.fromEntries(
      Object.entries(otherModels).map(([id, model]) => [id, cleanModel(model)]),
    ),
  }
  const saved = await repository.save(authId, JSON.stringify(decoration), payload.revision).catch((error: unknown) => {
    if (error instanceof Error && error.message.includes('INVALID_PHONE_IMAGE'))
      throw new ApiError(400, 'INVALID_PHONE_IMAGE', '사용할 수 없는 이미지가 꾸미기에 포함되어 있습니다.')
    throw error
  })
  if (!saved)
    throw new ApiError(409, 'PHONE_CONFLICT', '다른 창에서 저장된 꾸미기가 있습니다.')
  return { ...saved, decoration }
}
