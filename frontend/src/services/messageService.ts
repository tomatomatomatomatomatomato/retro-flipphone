import { postMessage, requestMailbox, type Mailbox } from '../repositories/messageApiRepository'
import { authService } from './authService'

// Keep in sync with the Worker validation and the D1 messages constraint.
export const messageLimit = 100

export function loadMessages(userNumber: string, mailbox: Mailbox, signal: AbortSignal) {
  return requestMailbox(authService.getAccessToken(userNumber), mailbox, signal)
}

export function sendMessage(
  userNumber: string,
  recipientNumber: string,
  content: string,
  requestId: string,
  signal: AbortSignal,
) {
  return postMessage(
    authService.getAccessToken(userNumber),
    { recipientNumber, content, requestId },
    signal,
  )
}
