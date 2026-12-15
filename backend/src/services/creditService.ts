import { ApiError, type User } from '../domain/user'
import type { CreditRepository } from '../repositories/creditRepository'

export function requestKey(value: unknown) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(value))
    throw new ApiError(400, 'INVALID_REQUEST_ID', '요청 번호를 확인해 주세요.')
  return value
}

export async function giftCredits(repository: CreditRepository, owner: string, user: User, request: Request) {
  const body = await request.json<Record<string, unknown>>().catch(() => null)
  const { recipientNumber, amount, requestId } = body ?? {}
  if (typeof recipientNumber !== 'string' || !/^[1-9][0-9]{7}$/.test(recipientNumber))
    throw new ApiError(400, 'INVALID_RECIPIENT', '받는 번호는 8자리로 입력해 주세요.')
  if (recipientNumber === user.userNumber)
    throw new ApiError(400, 'SELF_GIFT', '자신에게 알을 선물할 수 없습니다.')
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1)
    throw new ApiError(400, 'INVALID_AMOUNT', '선물할 알은 1 이상의 정수로 입력해 주세요.')
  await repository.gift(owner, recipientNumber, amount, requestKey(requestId))
}
