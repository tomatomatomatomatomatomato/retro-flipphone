import { ApiError } from '../domain/user'
import type { MessageRepository } from '../repositories/messageRepository'

const messageLimit = 100

export async function sendMessage(
  repository: MessageRepository,
  authId: string,
  request: Request,
) {
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new ApiError(400, 'INVALID_MESSAGE', '문자 입력을 확인해 주세요.')

  const { recipientNumber, content } = body as Record<string, unknown>
  if (typeof recipientNumber !== 'string' || !/^[1-9][0-9]{7}$/.test(recipientNumber))
    throw new ApiError(400, 'INVALID_RECIPIENT', '받는 번호는 8자리로 입력해 주세요.')
  if (
    typeof content !== 'string' || !content.trim() || content.includes('\0') ||
    Array.from(content).length > messageLimit
  )
    throw new ApiError(400, 'INVALID_MESSAGE', `문자 내용을 1~${messageLimit}자로 입력해 주세요.`)

  if (!(await repository.send(authId, recipientNumber, content)))
    throw new ApiError(404, 'RECIPIENT_NOT_FOUND', '등록되지 않은 사용자 번호입니다.')
}
