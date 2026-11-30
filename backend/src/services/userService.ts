import { ApiError, type User } from '../domain/user'
import { UserRepository } from '../repositories/userRepository'

export function generateUserNumber(): string {
  const range = 90_000_000
  const limit = Math.floor(2 ** 32 / range) * range
  const values = new Uint32Array(1)
  do {
    crypto.getRandomValues(values)
  } while (values[0] >= limit)
  return String(10_000_000 + (values[0] % range))
}

export async function bootstrapUser(
  repository: UserRepository,
  authId: string,
  generate = generateUserNumber,
): Promise<User> {
  const existing = await repository.findByAuthId(authId)
  if (existing) return existing
  for (let attempt = 0; attempt < 10; attempt++) {
    await repository.insertIfAvailable(authId, generate())
    // Re-read by auth ID, including when another request created this user's row.
    const user = await repository.findByAuthId(authId)
    if (user) return user
  }
  throw new ApiError(
    503,
    'NUMBER_RETRY_EXHAUSTED',
    '사용자 번호를 발급하지 못했습니다. 다시 시도해 주세요.',
  )
}
