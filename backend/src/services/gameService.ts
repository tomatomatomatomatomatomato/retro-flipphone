import { ApiError } from '../domain/user'
import type { GameRepository } from '../repositories/gameRepository'

export async function gameRecord(repo: GameRepository, owner: string, request: Request) {
  if (request.method === 'GET') return repo.best(owner)
  const body = await request.json<{ score?: unknown }>().catch(() => null)
  const score = body?.score
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 2147483647)
    throw new ApiError(400, 'INVALID_SCORE', '게임 점수는 0 이상의 정수로 입력해 주세요.')
  return repo.submit(owner, score)
}
