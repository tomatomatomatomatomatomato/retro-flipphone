import { imageLimits, imageTypes, type PhoneImageType } from '../../../frontend/src/domain/phoneImages'
import { ApiError } from '../domain/user'
import type { PhoneImageRepository } from '../repositories/phoneImageRepository'
import { inspectImage } from './phoneImageFormat'

async function readImage(request: Request) {
  const type = request.headers.get('Content-Type') as PhoneImageType
  if (!imageTypes.includes(type) || !request.body)
    throw new ApiError(415, 'IMAGE_TYPE', 'PNG, JPG, WebP 이미지를 선택하세요.')
  const tooLarge = () => new ApiError(413, 'IMAGE_SIZE', '파일당 2 MiB까지 업로드할 수 있습니다.')
  if (Number(request.headers.get('Content-Length')) > imageLimits.fileBytes) throw tooLarge()
  const buffer = new Uint8Array(imageLimits.fileBytes)
  const reader = request.body.getReader()
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.byteLength > buffer.length) {
        void reader.cancel().catch(() => {})
        throw tooLarge()
      }
      buffer.set(value, size)
      size += value.byteLength
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = buffer.subarray(0, size)
  if (!inspectImage(bytes, type))
    throw new ApiError(400, 'INVALID_IMAGE', '이미지 형식이나 크기를 확인하세요. 최대 2048 × 2048px의 정지 이미지를 사용할 수 있습니다.')
  return { bytes, type }
}

const objectKey = (owner: string, id: string) => `phones/${encodeURIComponent(owner)}/${id}`
const notFound = () => new ApiError(404, 'IMAGE_NOT_FOUND', '이미지를 찾을 수 없습니다.')

export async function uploadImage(repository: PhoneImageRepository, bucket: R2Bucket, owner: string, request: Request) {
  const { bytes, type } = await readImage(request)
  const id = crypto.randomUUID()
  if (!await repository.reserve(owner, id, type, bytes.byteLength))
    throw new ApiError(409, 'IMAGE_QUOTA', '계정당 이미지 24개, 총 20 MiB까지 저장할 수 있습니다.')
  const key = objectKey(owner, id)
  try {
    await bucket.put(key, bytes)
    await repository.ready(owner, id)
  } catch (error) {
    const row = await repository.find(owner, id)
    if (row?.state === 'uploading') {
      await bucket.delete(key)
      await repository.remove(owner, id, 'uploading')
    }
    throw error
  }
  return { id, contentType: type, byteSize: bytes.byteLength, state: 'ready' }
}

export async function getImage(repository: PhoneImageRepository, bucket: R2Bucket, owner: string, id: string, headers: Headers) {
  const row = await repository.find(owner, id)
  if (row?.state !== 'ready') throw notFound()
  const object = await bucket.get(objectKey(owner, id))
  if (!object) throw notFound()
  const imageHeaders = new Headers(headers)
  imageHeaders.set('Content-Type', row.contentType)
  imageHeaders.set('Content-Security-Policy', "default-src 'none'; sandbox")
  imageHeaders.set('X-Content-Type-Options', 'nosniff')
  return new Response(object.body, { headers: imageHeaders })
}

export async function deleteImage(repository: PhoneImageRepository, bucket: R2Bucket, owner: string, id: string) {
  const row = await repository.find(owner, id)
  if (!row || row.state === 'uploading') throw notFound()
  if (!await repository.markDeleting(owner, id)) {
    if (!await repository.find(owner, id)) return
    throw new ApiError(409, 'IMAGE_IN_USE', '계정에 저장된 꾸미기에서 사용 중입니다. 해당 모델에서 이미지를 빼고 저장한 뒤 삭제하세요.')
  }
  await bucket.delete(objectKey(owner, id))
  await repository.remove(owner, id, 'deleting')
}
