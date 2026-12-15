import { apiBaseUrl } from '../lib/supabaseClient'
import { parseCredits } from './creditApiRepository'

export type Mailbox = 'inbox' | 'outbox'

export interface Message {
  id: number
  senderNumber: string
  recipientNumber: string
  content: string
  sentAt: string
}

async function request(
  token: string,
  mailboxOrDraft: Mailbox | { recipientNumber: string; content: string; requestId: string },
  signal: AbortSignal,
) {
  const listing = typeof mailboxOrDraft === 'string'
  let response: Response
  try {
    response = await fetch(
      `${apiBaseUrl}/api/messages${listing ? `/${mailboxOrDraft}` : ''}`,
      {
        method: listing ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(!listing && { 'Content-Type': 'application/json' }),
        },
        body: listing ? undefined : JSON.stringify(mailboxOrDraft),
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        cache: 'no-store',
        credentials: 'omit',
      },
    )
  } catch {
    throw new Error(listing
      ? '문자함에 연결하지 못했습니다. 다시 시도해 주세요.'
      : '전송 결과를 확인할 수 없습니다. 다시 보내기 전에 보낸 문자를 확인해 주세요.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const detail: unknown = data?.error?.message
    throw new Error(typeof detail === 'string' && detail.trim()
      ? detail.slice(0, 300)
      : '문자 요청을 처리하지 못했습니다. 다시 시도해 주세요.')
  }
  return data
}

function isMessage(value: unknown): value is Message {
  if (!value || typeof value !== 'object') return false
  const message = value as Partial<Message>
  return typeof message.id === 'number' && Number.isSafeInteger(message.id) &&
    typeof message.senderNumber === 'string' && /^[1-9][0-9]{7}$/.test(message.senderNumber) &&
    typeof message.recipientNumber === 'string' && /^[1-9][0-9]{7}$/.test(message.recipientNumber) &&
    typeof message.content === 'string' &&
    typeof message.sentAt === 'string' && Number.isFinite(Date.parse(message.sentAt))
}

export async function requestMailbox(token: string, mailbox: Mailbox, signal: AbortSignal) {
  const data = await request(token, mailbox, signal)
  const messages: unknown = data?.messages
  if (!Array.isArray(messages) || !messages.every(isMessage))
    throw new Error('문자 목록 응답을 확인할 수 없습니다.')
  return messages
}

export async function postMessage(
  token: string,
  draft: { recipientNumber: string; content: string; requestId: string },
  signal: AbortSignal,
) {
  const data = await request(token, draft, signal)
  if (data?.sent !== true)
    throw new Error('전송 결과를 확인할 수 없습니다. 다시 보내기 전에 보낸 문자를 확인해 주세요.')
  return parseCredits(data.credits)
}
