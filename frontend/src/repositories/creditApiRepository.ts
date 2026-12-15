import { apiBaseUrl } from '../lib/supabaseClient'

export interface Credits {
  balance: number
  messageCost: number
  history: {
    id: number
    kind: 'initial' | 'message' | 'sent' | 'received'
    amount: number
    peer: string | null
    createdAt: string
  }[]
}

export interface Gift {
  recipientNumber: string
  amount: number
  requestId: string
}

export function parseCredits(data: Credits): Credits {
  if (!Number.isSafeInteger(data?.balance) || data.balance < 0 ||
    !Number.isSafeInteger(data.messageCost) || data.messageCost < 1 ||
    !Array.isArray(data.history) || !data.history.every(item => item &&
      ['initial', 'message', 'sent', 'received'].includes(item.kind) &&
      Number.isSafeInteger(item.amount) && item.amount > 0 &&
      (item.peer === null || typeof item.peer === 'string') && Number.isFinite(Date.parse(item.createdAt))))
    throw new Error('알 내역을 확인할 수 없습니다.')
  return data
}

export async function requestCredits(token: string, signal: AbortSignal, gift?: Gift) {
  const response = await fetch(apiBaseUrl + (gift ? '/api/credits/gifts' : '/api/credits'), {
    method: gift ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, ...(gift && { 'Content-Type': 'application/json' }) },
    body: gift && JSON.stringify(gift),
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  }).catch(() => {
    throw new Error(gift ? '선물 결과를 확인하지 못했습니다. 내역을 확인한 뒤 같은 내용으로 재시도해 주세요.'
      : '알 관리 서버에 연결하지 못했습니다.')
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(typeof data?.error?.message === 'string'
    ? data.error.message : '알 요청을 처리하지 못했습니다.')
  return parseCredits(data)
}
