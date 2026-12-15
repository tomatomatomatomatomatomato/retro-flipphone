import { apiBaseUrl } from '../lib/supabaseClient'

export async function requestBest(token: string, score?: number): Promise<number> {
  const write = score !== undefined
  const response = await fetch(apiBaseUrl + '/api/games/egg-bird/best', {
    method: write ? 'PUT' : 'GET',
    headers: { Authorization: 'Bearer ' + token, ...(write && { 'Content-Type': 'application/json' }) },
    body: write ? JSON.stringify({ score }) : undefined,
    signal: AbortSignal.timeout(12000),
    cache: 'no-store',
  })
  const data = await response.json()
  if (!response.ok || !Number.isSafeInteger(data?.best) || data.best < 0)
    throw new Error('게임 기록을 확인할 수 없습니다.')
  return data.best
}
