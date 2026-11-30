import type { PhoneDecoration } from '../domain/phone'
import { requestAccountPhone } from '../repositories/phoneApiRepository'
import { authService } from './authService'

export function loadAccountPhone(accountId: string, signal: AbortSignal) {
  return requestAccountPhone(authService.getAccountAccessToken(accountId), signal)
}

export function saveAccountPhone(
  accountId: string, revision: number, decoration: PhoneDecoration, signal: AbortSignal,
) {
  return requestAccountPhone(authService.getAccountAccessToken(accountId), signal, { revision, decoration })
}
